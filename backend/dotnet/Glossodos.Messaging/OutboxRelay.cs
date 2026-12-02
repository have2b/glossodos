using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenTelemetry;

namespace Glossodos.Messaging;

public sealed class MessagingOptions
{
    /// <summary>The producing service's name, e.g. <c>learner</c> (stream <c>GLOSSODOS_LEARNER</c>).</summary>
    public string Service { get; set; } = "";

    public TimeSpan PollInterval { get; set; } = TimeSpan.FromSeconds(1);

    public int BatchSize { get; set; } = 100;
}

/// <summary>
/// Publishes unsent outbox rows and marks them sent. If the process dies between publishing and saving,
/// the row is published again: JetStream drops the duplicate (Nats-Msg-Id) and consumers' inboxes ignore it.
/// One relay per service for now; use <c>FOR UPDATE SKIP LOCKED</c> before running several instances.
/// </summary>
public sealed partial class OutboxRelay<TDbContext>(
    IServiceScopeFactory scopes,
    IEventPublisher publisher,
    IOptions<MessagingOptions> options,
    TimeProvider time,
    ILogger<OutboxRelay<TDbContext>> logger) : BackgroundService
    where TDbContext : DbContext
{
    public static readonly ActivitySource ActivitySource = new("Glossodos.Messaging");

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var settings = options.Value;
        await EnsureStreamAsync(settings.Service, stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            var published = 0;
            try
            {
                published = await RelayBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogRelayFailed(ex);
            }

            if (published == 0)
            {
                await Task.Delay(settings.PollInterval, time, stoppingToken);
            }
        }
    }

    private async Task EnsureStreamAsync(string service, CancellationToken ct)
    {
        while (true)
        {
            try
            {
                await publisher.EnsureStreamAsync(service, ct);
                return;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogStreamSetupFailed(ex, service);
                await Task.Delay(TimeSpan.FromSeconds(2), time, ct);
            }
        }
    }

    /// <summary>Publishes one batch; returns how many messages were sent.</summary>
    public async Task<int> RelayBatchAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TDbContext>();

        List<OutboxMessage> batch;
        // The poll runs every second; don't let it flood the dashboard with one trace per query.
        using (SuppressInstrumentationScope.Begin())
        {
            batch = await db.Set<OutboxMessage>()
                .Where(m => m.SentAt == null)
                .OrderBy(m => m.CreatedAt)
                .Take(options.Value.BatchSize)
                .ToListAsync(ct);
        }

        var sent = 0;
        foreach (var message in batch)
        {
            ActivityContext.TryParse(message.Traceparent, null, out var parent);
            using var activity = ActivitySource.StartActivity($"{message.Subject} publish", ActivityKind.Producer, parent);
            activity?.SetTag("messaging.system", "nats");
            activity?.SetTag("messaging.operation.type", "publish");
            activity?.SetTag("messaging.destination.name", message.Subject);
            activity?.SetTag("messaging.message.id", message.Id.ToString());

            try
            {
                // The consumer's span becomes a child of this publish span.
                await publisher.PublishAsync(message.Subject, message.Id, message.Payload, activity?.Id ?? message.Traceparent, ct);
                message.SentAt = time.GetUtcNow();
                message.LastError = null;
                sent++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                message.Attempts++;
                message.LastError = ex.Message;
                activity?.SetStatus(ActivityStatusCode.Error, ex.Message);
                LogPublishFailed(ex, message.Id, message.Subject);
            }
        }

        if (batch.Count > 0)
        {
            await db.SaveChangesAsync(ct);
        }

        return sent;
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Outbox relay iteration failed")]
    private partial void LogRelayFailed(Exception ex);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not set up the JetStream stream for {Service}; retrying")]
    private partial void LogStreamSetupFailed(Exception ex, string service);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Publishing outbox message {MessageId} to {Subject} failed")]
    private partial void LogPublishFailed(Exception ex, Guid messageId, string subject);
}

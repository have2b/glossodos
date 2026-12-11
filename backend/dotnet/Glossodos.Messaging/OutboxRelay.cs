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
/// While publishing fails it waits longer between rounds (<see cref="RetryPolicy.RelayBackoff"/>), and once
/// an hour it deletes rows sent more than <see cref="RetryPolicy.OutboxKeep"/> ago.
/// </summary>
public sealed partial class OutboxRelay<TDbContext>(
    IServiceScopeFactory scopes,
    IEventPublisher publisher,
    IOptions<MessagingOptions> options,
    TimeProvider time,
    ILogger<OutboxRelay<TDbContext>> logger) : BackgroundService
    where TDbContext : DbContext
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var settings = options.Value;
        await EnsureStreamAsync(settings.Service, stoppingToken);

        var failures = 0;
        var nextPrune = time.GetUtcNow();
        var nextSample = time.GetUtcNow();
        while (!stoppingToken.IsCancellationRequested)
        {
            var result = new RelayResult(0, 0);
            try
            {
                result = await RelayBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogRelayFailed(ex);
                result = new RelayResult(0, 1);
            }

            if (time.GetUtcNow() >= nextSample)
            {
                nextSample = time.GetUtcNow() + MessagingTelemetry.SampleEvery;
                try
                {
                    MessagingTelemetry.RecordOutbox(await SampleAsync(stoppingToken));
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    LogSampleFailed(ex);
                }
            }

            if (time.GetUtcNow() >= nextPrune)
            {
                nextPrune = time.GetUtcNow() + PruneEvery;
                try
                {
                    var pruned = await PruneAsync(stoppingToken);
                    if (pruned > 0)
                    {
                        LogPruned(pruned);
                    }
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    LogPruneFailed(ex);
                }
            }

            if (result.Failed > 0)
            {
                failures++;
                await Task.Delay(RetryPolicy.RelayBackoff(settings.PollInterval, failures), time, stoppingToken);
            }
            else
            {
                failures = 0;
                if (result.Sent == 0)
                {
                    await Task.Delay(settings.PollInterval, time, stoppingToken);
                }
            }
        }
    }

    private static readonly TimeSpan PruneEvery = TimeSpan.FromHours(1);

    /// <summary>Deletes rows sent more than <see cref="RetryPolicy.OutboxKeep"/> ago; returns how many.</summary>
    public async Task<int> PruneAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TDbContext>();
        var cutoff = time.GetUtcNow() - RetryPolicy.OutboxKeep;
        using (SuppressInstrumentationScope.Begin())
        {
            return await db.Set<OutboxMessage>()
                .Where(m => m.SentAt != null && m.SentAt < cutoff)
                .ExecuteDeleteAsync(ct);
        }
    }

    /// <summary>Counts unsent rows and how long the oldest has waited (for the outbox gauges).</summary>
    public async Task<OutboxSample> SampleAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TDbContext>();
        using (SuppressInstrumentationScope.Begin())
        {
            var unsent = db.Set<OutboxMessage>().Where(m => m.SentAt == null);
            var pending = await unsent.CountAsync(ct);
            var oldest = pending == 0 ? null : await unsent.MinAsync(m => (DateTimeOffset?)m.CreatedAt, ct);
            var age = oldest is { } at ? time.GetUtcNow() - at : TimeSpan.Zero;
            return new OutboxSample(options.Value.Service, pending, age < TimeSpan.Zero ? TimeSpan.Zero : age);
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

    /// <summary>Publishes one batch; returns how many messages were sent and how many failed.</summary>
    public async Task<RelayResult> RelayBatchAsync(CancellationToken ct)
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
        var failed = 0;
        foreach (var message in batch)
        {
            ActivityContext.TryParse(message.Traceparent, null, out var parent);
            using var activity = MessagingTelemetry.ActivitySource.StartActivity($"{message.Subject} publish", ActivityKind.Producer, parent);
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
                MessagingTelemetry.Published.Add(1, MessagingTelemetry.Tag("subject", message.Subject));
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                failed++;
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

        return new RelayResult(sent, failed);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Outbox relay iteration failed")]
    private partial void LogRelayFailed(Exception ex);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Counting unsent outbox rows failed")]
    private partial void LogSampleFailed(Exception ex);

    [LoggerMessage(Level = LogLevel.Information, Message = "Pruned {Count} sent outbox rows")]
    private partial void LogPruned(int count);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Pruning the outbox failed")]
    private partial void LogPruneFailed(Exception ex);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not set up the JetStream stream for {Service}; retrying")]
    private partial void LogStreamSetupFailed(Exception ex, string service);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Publishing outbox message {MessageId} to {Subject} failed")]
    private partial void LogPublishFailed(Exception ex, Guid messageId, string subject);
}

/// <summary>One relay round: messages published, and messages that failed and stay unsent.</summary>
public readonly record struct RelayResult(int Sent, int Failed);

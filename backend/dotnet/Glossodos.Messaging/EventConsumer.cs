using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using NATS.Client.JetStream;
using NATS.Client.JetStream.Models;

namespace Glossodos.Messaging;

/// <summary>
/// Consumes one producer's stream with a durable consumer and dispatches each event (same behavior as
/// Rust <c>common::events::consume</c>): waits for the stream, acks on success, asks for redelivery after
/// 5 s on failure, and drops messages that aren't valid envelopes. The span continues the producer's trace.
/// </summary>
public sealed partial class EventConsumer<TDbContext>(
    EventSubscription subscription,
    INatsJSContext js,
    EventDispatcher<TDbContext> dispatcher,
    TimeProvider time,
    ILogger<EventConsumer<TDbContext>> logger) : BackgroundService
    where TDbContext : DbContext
{
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan RedeliveryDelay = TimeSpan.FromSeconds(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var stream = Subjects.StreamFor(subscription.Producer);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // The producer creates its stream; until then this fails and we wait.
                var consumer = await js.CreateOrUpdateConsumerAsync(
                    stream,
                    new ConsumerConfig(subscription.Durable) { AckPolicy = ConsumerConfigAckPolicy.Explicit },
                    stoppingToken);
                LogConsuming(stream, subscription.Durable);

                await foreach (var message in consumer.ConsumeAsync<byte[]>(cancellationToken: stoppingToken))
                {
                    await ProcessAsync(message, stoppingToken);
                }
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                LogConsumerFailed(ex, stream);
                await Task.Delay(RetryDelay, time, stoppingToken);
            }
        }
    }

    private async Task ProcessAsync(INatsJSMsg<byte[]> message, CancellationToken ct)
    {
        string? traceparent = null;
        if (message.Headers?.TryGetValue("traceparent", out var values) == true)
        {
            traceparent = values.ToString();
        }

        ActivityContext.TryParse(traceparent, null, out var parent);
        using var activity = MessagingTelemetry.ActivitySource.StartActivity($"{message.Subject} process", ActivityKind.Consumer, parent);
        activity?.SetTag("messaging.system", "nats");
        activity?.SetTag("messaging.operation.type", "process");
        activity?.SetTag("messaging.destination.name", message.Subject);
        activity?.SetTag("messaging.consumer.group.name", subscription.Durable);

        try
        {
            var envelope = EventEnvelope.FromJson(Encoding.UTF8.GetString(message.Data ?? []));
            activity?.SetTag("messaging.message.id", envelope.Id.ToString());

            var result = await dispatcher.DispatchAsync(subscription, envelope, ct);
            activity?.SetTag("glossodos.dispatch", result.ToString());
            await message.AckAsync(cancellationToken: ct);
        }
        catch (JsonException ex)
        {
            // Redelivering a malformed message can never succeed.
            activity?.SetStatus(ActivityStatusCode.Error, ex.Message);
            LogMalformed(ex, message.Subject);
            await message.AckTerminateAsync(cancellationToken: ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            activity?.SetStatus(ActivityStatusCode.Error, ex.Message);
            LogHandlingFailed(ex, message.Subject);
            await message.NakAsync(new AckOpts { NakDelay = RedeliveryDelay }, ct);
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Consuming {Stream} as {Durable}")]
    private partial void LogConsuming(string stream, string durable);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Consumer on {Stream} stopped; retrying")]
    private partial void LogConsumerFailed(Exception ex, string stream);

    [LoggerMessage(Level = LogLevel.Error, Message = "Dropping malformed event on {Subject}")]
    private partial void LogMalformed(Exception ex, string subject);

    [LoggerMessage(Level = LogLevel.Error, Message = "Handling event on {Subject} failed; will retry")]
    private partial void LogHandlingFailed(Exception ex, string subject);
}

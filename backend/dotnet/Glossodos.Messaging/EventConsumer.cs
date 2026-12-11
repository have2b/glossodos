using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using NATS.Client.Core;
using NATS.Client.JetStream;
using NATS.Client.JetStream.Models;

namespace Glossodos.Messaging;

/// <summary>
/// Consumes one producer's stream with a durable consumer and dispatches each event (same behavior as
/// Rust <c>common::events::consume</c>): waits for the stream, acks on success, asks for redelivery after
/// a growing delay on failure (<see cref="RetryPolicy"/>), and after <see cref="RetryPolicy.MaxDeliveries"/>
/// (or at once for a message that isn't an envelope) moves it to the dead-letter stream. The span continues
/// the producer's trace.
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

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var stream = Subjects.StreamFor(subscription.Producer);
        _ = SamplePendingAsync(stream, stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                // The producer creates its stream; until then this fails and we wait.
                var consumer = await js.CreateOrUpdateConsumerAsync(
                    stream,
                    new ConsumerConfig(subscription.Durable) { AckPolicy = ConsumerConfigAckPolicy.Explicit },
                    stoppingToken);
                await EnsureDeadLetterStreamAsync(stoppingToken);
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

        var delivered = (long)(message.Metadata?.NumDelivered ?? 1);
        var subject = MessagingTelemetry.Tag("subject", message.Subject);
        var started = time.GetTimestamp();
        TimeSpan? retryAfter;
        string error;
        try
        {
            var envelope = EventEnvelope.FromJson(Encoding.UTF8.GetString(message.Data ?? []));
            activity?.SetTag("messaging.message.id", envelope.Id.ToString());

            var result = await dispatcher.DispatchAsync(subscription, envelope, ct);
            activity?.SetTag("glossodos.dispatch", result.ToString());
            Measure(subject, started, result == DispatchResult.Duplicate ? "duplicate" : "ok");
            await message.AckAsync(cancellationToken: ct);
            return;
        }
        catch (JsonException ex)
        {
            // Redelivering a message that isn't an envelope can never succeed.
            activity?.SetStatus(ActivityStatusCode.Error, ex.Message);
            LogMalformed(ex, message.Subject);
            retryAfter = null;
            error = $"malformed envelope: {ex.Message}";
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            activity?.SetStatus(ActivityStatusCode.Error, ex.Message);
            retryAfter = RetryPolicy.AfterFailure(delivered);
            LogHandlingFailed(ex, message.Subject, delivered);
            error = ex.Message;
        }

        Measure(subject, started, "error");
        if (retryAfter is { } delay)
        {
            await message.NakAsync(new AckOpts { NakDelay = delay }, ct);
            return;
        }

        try
        {
            await DeadLetterAsync(message, delivered, error, ct);
            MessagingTelemetry.DeadLettered.Add(1, subject, MessagingTelemetry.Tag("consumer", subscription.Durable));
            LogDeadLettered(message.Subject, delivered);
            await message.AckTerminateAsync(cancellationToken: ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Keep it rather than lose it; try again later.
            LogDeadLetterFailed(ex, message.Subject);
            await message.NakAsync(new AckOpts { NakDelay = RetryPolicy.LongestDelay }, ct);
        }
    }

    private void Measure(KeyValuePair<string, object?> subject, long started, string result)
    {
        MessagingTelemetry.ConsumeDuration.Record(time.GetElapsedTime(started).TotalSeconds, subject);
        MessagingTelemetry.Consumed.Add(1, subject, MessagingTelemetry.Tag("result", result));
    }

    /// <summary>Every 30 s, asks JetStream how many messages wait for this consumer (its lag).</summary>
    private async Task SamplePendingAsync(string stream, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            try
            {
                var consumer = await js.GetConsumerAsync(stream, subscription.Durable, ct);
                MessagingTelemetry.RecordConsumerPending(subscription.Durable, (long)consumer.Info.NumPending);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Not created yet, or NATS is away: the consume loop logs that already.
            }

            try
            {
                await Task.Delay(MessagingTelemetry.SampleEvery, time, ct);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task EnsureDeadLetterStreamAsync(CancellationToken ct)
    {
        try
        {
            await js.GetStreamAsync(Subjects.DeadLetterStream, cancellationToken: ct);
        }
        catch (NatsJSApiException e) when (e.Error.Code == 404)
        {
            await js.CreateStreamAsync(
                new StreamConfig(Subjects.DeadLetterStream, [Subjects.AllDeadLetters])
                {
                    MaxBytes = Subjects.DeadLetterMaxBytes,
                    MaxAge = Subjects.DeadLetterMaxAge,
                },
                ct);
        }
    }

    /// <summary>Copies the message to the dead-letter stream with why it failed; the id makes a repeat a no-op.</summary>
    private async Task DeadLetterAsync(INatsJSMsg<byte[]> message, long delivered, string error, CancellationToken ct)
    {
        var headers = new NatsHeaders();
        if (message.Headers is not null)
        {
            foreach (var (key, value) in message.Headers)
            {
                headers[key] = value;
            }
        }

        headers["Glossodos-Original-Subject"] = message.Subject;
        headers["Glossodos-Deliveries"] = delivered.ToString(System.Globalization.CultureInfo.InvariantCulture);
        headers["Glossodos-Error"] = new string([.. error.Take(500).Select(c => c is '\r' or '\n' ? ' ' : c)]);
        var id = message.Metadata is { } meta
            ? $"{subscription.Durable}:{meta.Stream}:{meta.Sequence.Stream}"
            : $"{subscription.Durable}:{Guid.CreateVersion7()}";

        var ack = await js.PublishAsync(
            Subjects.DeadLetterFor(subscription.Durable),
            message.Data ?? [],
            opts: new NatsJSPubOpts { MsgId = id },
            headers: headers,
            cancellationToken: ct);
        ack.EnsureSuccess();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Consuming {Stream} as {Durable}")]
    private partial void LogConsuming(string stream, string durable);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Consumer on {Stream} stopped; retrying")]
    private partial void LogConsumerFailed(Exception ex, string stream);

    [LoggerMessage(Level = LogLevel.Error, Message = "Malformed event on {Subject}")]
    private partial void LogMalformed(Exception ex, string subject);

    [LoggerMessage(Level = LogLevel.Error, Message = "Handling event on {Subject} failed (delivery {Delivered})")]
    private partial void LogHandlingFailed(Exception ex, string subject, long delivered);

    [LoggerMessage(Level = LogLevel.Error, Message = "Gave up on event on {Subject} after {Delivered} deliveries; moved it to the dead-letter stream")]
    private partial void LogDeadLettered(string subject, long delivered);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Dead-lettering an event on {Subject} failed; will retry")]
    private partial void LogDeadLetterFailed(Exception ex, string subject);
}

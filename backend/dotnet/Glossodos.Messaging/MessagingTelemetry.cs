using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace Glossodos.Messaging;

/// <summary>
/// Spans and metrics for publishing and consuming events (collected by ServiceDefaults via the
/// <c>Glossodos.*</c> prefix). The metric names, units and attributes match Rust's
/// <c>common::events</c>, so one dashboard query covers both languages.
/// </summary>
public static class MessagingTelemetry
{
    public const string Name = "Glossodos.Messaging";

    public static readonly ActivitySource ActivitySource = new(Name);

    public static readonly Meter Meter = new(Name);

    internal static readonly Counter<long> Published = Meter.CreateCounter<long>(
        "glossodos.events.published", "{event}", "Events published from the outbox, by subject.");

    internal static readonly Counter<long> Consumed = Meter.CreateCounter<long>(
        "glossodos.events.consumed", "{event}",
        "Events consumed, by subject and result: ok, error, or duplicate (a redelivery the inbox absorbed).");

    internal static readonly Histogram<double> ConsumeDuration = Meter.CreateHistogram(
        "glossodos.events.consume.duration", "s", "How long handling one event took, by subject.",
        advice: new InstrumentAdvice<double>
        {
            HistogramBucketBoundaries = [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10],
        });

    internal static readonly Counter<long> DeadLettered = Meter.CreateCounter<long>(
        "glossodos.events.dead_lettered", "{event}", "Events a consumer gave up on, by subject and consumer.");

    private static OutboxSample? outbox;
    private static readonly ConcurrentDictionary<string, long> ConsumerPending = new();

    // The gauges report the latest sample; the relay and the consumers take one every 30 s, so an
    // export never waits on Postgres or NATS.
    static MessagingTelemetry()
    {
        Meter.CreateObservableGauge(
            "glossodos.outbox.pending",
            () => outbox is { } o ? [new Measurement<long>(o.Pending, Tag("service", o.Service))] : Array.Empty<Measurement<long>>(),
            "{message}", "Outbox rows not yet published.");
        Meter.CreateObservableGauge(
            "glossodos.outbox.oldest_age",
            () => outbox is { } o ? [new Measurement<double>(o.OldestAge.TotalSeconds, Tag("service", o.Service))] : Array.Empty<Measurement<double>>(),
            "s", "Age of the oldest unpublished outbox row (0 when none).");
        Meter.CreateObservableGauge(
            "glossodos.consumer.pending",
            () => ConsumerPending.Select(p => new Measurement<long>(p.Value, Tag("consumer", p.Key))),
            "{message}", "Messages waiting for a durable consumer (JetStream num_pending).");
    }

    /// <summary>How often the relay counts unsent rows and consumers ask JetStream for their backlog.</summary>
    public static readonly TimeSpan SampleEvery = TimeSpan.FromSeconds(30);

    internal static void RecordOutbox(OutboxSample sample) => outbox = sample;

    internal static void RecordConsumerPending(string consumer, long pending) => ConsumerPending[consumer] = pending;

    internal static KeyValuePair<string, object?> Tag(string key, object? value) => new(key, value);
}

/// <summary>The outbox at one moment: unsent rows and how long the oldest has waited.</summary>
public readonly record struct OutboxSample(string Service, long Pending, TimeSpan OldestAge);

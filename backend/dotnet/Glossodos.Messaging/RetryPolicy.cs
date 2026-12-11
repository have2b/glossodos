namespace Glossodos.Messaging;

/// <summary>
/// What a consumer does when handling an event fails, and how the outbox relay waits while publishing
/// fails. Same numbers as Rust <c>common::events</c> (<c>after_failure</c>, <c>relay_backoff</c>).
/// </summary>
public static class RetryPolicy
{
    /// <summary>Deliveries of one message before it goes to the dead-letter stream.</summary>
    public const int MaxDeliveries = 8;

    /// <summary>Waits before redelivery 2, 3, …, 8 (the first delivery is immediate).</summary>
    private static readonly TimeSpan[] Delays =
    [
        TimeSpan.FromSeconds(2),
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(15),
        TimeSpan.FromSeconds(30),
        TimeSpan.FromMinutes(1),
        TimeSpan.FromMinutes(2),
        TimeSpan.FromMinutes(5),
    ];

    /// <summary>The longest wait, also used when dead-lettering itself fails.</summary>
    public static TimeSpan LongestDelay => Delays[^1];

    /// <summary>After delivery <paramref name="delivered"/> (1 for the first) failed: a delay to retry after, or null to dead-letter.</summary>
    public static TimeSpan? AfterFailure(long delivered) =>
        delivered >= MaxDeliveries ? null : Delays[Math.Min((int)Math.Max(delivered, 1) - 1, Delays.Length - 1)];

    /// <summary>The relay's longest wait between attempts while publishing fails.</summary>
    public static readonly TimeSpan RelayMaxBackoff = TimeSpan.FromSeconds(30);

    /// <summary>The wait after <paramref name="failures"/> failed rounds in a row: the poll doubled each time, at most 30 s.</summary>
    public static TimeSpan RelayBackoff(TimeSpan poll, int failures)
    {
        var factor = Math.Pow(2, Math.Min(failures, 16));
        var ticks = Math.Min(poll.Ticks * factor, RelayMaxBackoff.Ticks);
        return TimeSpan.FromTicks((long)ticks);
    }

    /// <summary>Sent outbox rows are kept this long, then deleted: their payloads can name users.</summary>
    public static readonly TimeSpan OutboxKeep = TimeSpan.FromDays(7);
}

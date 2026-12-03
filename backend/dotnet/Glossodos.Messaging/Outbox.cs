using System.Diagnostics;
using Microsoft.EntityFrameworkCore;

namespace Glossodos.Messaging;

/// <summary>Adds events to the outbox of the caller's <see cref="DbContext"/>; they're saved with its next SaveChanges.</summary>
public sealed class Outbox(TimeProvider time)
{
    public EventEnvelope Add<T>(DbContext db, T data, Guid? userId = null)
        where T : IIntegrationEvent
    {
        ArgumentNullException.ThrowIfNull(db);

        // W3C traceparent of the current request, so the publish and consume spans join its trace.
        var traceparent = Activity.Current?.Id;
        var envelope = EventEnvelope.Create(data, time.GetUtcNow(), userId, traceparent);

        db.Set<OutboxMessage>().Add(new OutboxMessage
        {
            Id = envelope.Id,
            Subject = envelope.Subject,
            Type = envelope.Type,
            Version = envelope.Version,
            Payload = envelope.ToJson(),
            Traceparent = traceparent,
            CreatedAt = envelope.OccurredAt,
        });

        return envelope;
    }
}

public static class Inbox
{
    /// <summary>
    /// Records that <paramref name="eventId"/> was handled. Returns false if it already was, in which case
    /// the caller should skip it. Call inside the transaction that applies the event's effects.
    /// </summary>
    public static async Task<bool> TryMarkProcessedAsync(DbContext db, Guid eventId, string type, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(db);
        var inserted = await db.Database.ExecuteSqlAsync(
            $"INSERT INTO inbox_messages (event_id, type, processed_at) VALUES ({eventId}, {type}, {DateTimeOffset.UtcNow}) ON CONFLICT DO NOTHING",
            ct);
        return inserted == 1;
    }
}

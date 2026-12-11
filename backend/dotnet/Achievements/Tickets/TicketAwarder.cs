using System.Globalization;
using Achievements.Data;
using Achievements.Events;
using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Achievements.Tickets;

/// <summary>
/// Runs the rules for one fact inside the event's transaction: updates the counters, awards tickets
/// the learner hasn't got yet and publishes <c>achievements.ticket-earned</c> for each. The inbox
/// skips redelivered events and (user, code) is unique, so a ticket is awarded exactly once.
/// </summary>
public sealed class TicketAwarder(AchievementsDbContext db, Outbox outbox, TimeProvider time, ILogger<TicketAwarder> logger)
{
    public async Task AwardAsync(Guid userId, Fact fact, EventEnvelope envelope, CancellationToken ct)
    {
        var rows = await db.Counters.Where(c => c.UserId == userId).ToDictionaryAsync(c => c.Key, ct);
        var counters = rows.ToDictionary(r => r.Key, r => r.Value.Value);
        var met = Rules.Apply(counters, fact);

        foreach (var (key, value) in counters)
        {
            if (rows.TryGetValue(key, out var row))
            {
                row.Value = value;
            }
            else
            {
                db.Counters.Add(new Counter { UserId = userId, Key = key, Value = value });
            }
        }

        if (met.Count == 0)
        {
            return;
        }

        var earned = await db.UserTickets.Where(t => t.UserId == userId).Select(t => t.Code).ToListAsync(ct);
        var now = time.GetUtcNow();
        foreach (var code in met.Except(earned).Distinct())
        {
            db.UserTickets.Add(new UserTicket { UserId = userId, Code = code, EarnedAt = now, SourceEventId = envelope.Id });
            outbox.Add(db, new TicketEarned(userId, code, now), userId);
            logger.LogInformation("Ticket {Code} earned", code);
        }
    }

    /// <summary>An event's <c>localTime</c> (RFC 3339 with the learner's offset).</summary>
    public static DateTimeOffset LocalTime(string value) =>
        DateTimeOffset.Parse(value, CultureInfo.InvariantCulture, DateTimeStyles.None);
}

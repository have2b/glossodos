using Glossodos.Messaging;

namespace Achievements.Events;

/// <summary>
/// Published once when a learner earns a ticket (the app's toast; reminders in phase 7).
/// Schema: contracts/events/achievements/ticket-earned.v1.json
/// </summary>
public sealed record TicketEarned(Guid UserId, string Code, DateTimeOffset EarnedAt) : IIntegrationEvent
{
    public static string EventType => "achievements.ticket-earned";

    public static int EventVersion => 1;
}

using Glossodos.Messaging;

namespace Notifications.Events;

// What notifications reads of other services' events (the fields it needs).

/// <summary>Schema: contracts/events/identity/user-registered.v1.json</summary>
public sealed record UserRegistered(Guid UserId, string UiLanguage) : IIntegrationEvent
{
    public static string EventType => "identity.user-registered";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/identity/account-deleted.v1.json</summary>
public sealed record AccountDeleted(Guid UserId) : IIntegrationEvent
{
    public static string EventType => "identity.account-deleted";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/learner/settings-changed.v1.json (only changed fields are set).</summary>
public sealed record SettingsChanged(Guid UserId, bool? ReminderEnabled, string? ReminderTime, string? Timezone, string? UiLanguage)
    : IIntegrationEvent
{
    public static string EventType => "learner.settings-changed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/progress/daily-xp-changed.v1.json</summary>
public sealed record DailyXpChanged(Guid UserId, DateOnly Date, int Xp) : IIntegrationEvent
{
    public static string EventType => "progress.daily-xp-changed";

    public static int EventVersion => 1;
}

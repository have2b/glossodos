using Glossodos.Messaging;

namespace Learner.Settings;

/// <summary>
/// Published when a learner changes settings; only the changed fields are set (the rest null).
/// Review, progress, practice and notifications keep their own copy of what they need.
/// Schema: contracts/events/learner/settings-changed.v1.json
/// </summary>
public sealed record SettingsChanged(
    Guid UserId,
    int? DailyGoalXp = null,
    bool? ReminderEnabled = null,
    string? ReminderTime = null,
    string? Timezone = null,
    int? NewCardsPerDay = null,
    string? UiLanguage = null,
    bool? SoundEffects = null,
    bool? ShowIpa = null,
    bool? ListeningExercises = null) : IIntegrationEvent
{
    public static string EventType => "learner.settings-changed";

    public static int EventVersion => 1;
}

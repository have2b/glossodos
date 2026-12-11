using System.Globalization;
using Learner.Data;

namespace Learner.Settings;

/// <summary>What <c>GET /me/settings</c> answers. <see cref="ReminderTime"/> is <c>HH:mm</c>.</summary>
public sealed record SettingsResponse(
    int DailyGoalXp,
    bool ReminderEnabled,
    string ReminderTime,
    string Timezone,
    int NewCardsPerDay,
    string UiLanguage,
    bool SoundEffects,
    bool ShowIpa,
    bool ListeningExercises)
{
    public static SettingsResponse From(LearnerSettings s, string uiLanguage) => new(
        s.DailyGoalXp, s.ReminderEnabled, SettingsRules.FormatTime(s.ReminderTime), s.Timezone, s.NewCardsPerDay,
        uiLanguage, s.SoundEffects, s.ShowIpa, s.ListeningExercises);
}

/// <summary><c>PATCH /me/settings</c>: the fields to change; null leaves a field as it is.</summary>
public sealed record SettingsPatch(
    int? DailyGoalXp = null,
    bool? ReminderEnabled = null,
    string? ReminderTime = null,
    string? Timezone = null,
    int? NewCardsPerDay = null,
    string? UiLanguage = null,
    bool? SoundEffects = null,
    bool? ShowIpa = null,
    bool? ListeningExercises = null);

/// <summary>Allowed values, and applying a patch (pure, so it is unit-tested without a database).</summary>
public static class SettingsRules
{
    /// <summary>Casual, Regular, Serious, Intense.</summary>
    public static readonly int[] DailyGoals = [10, 30, 50, 80];

    public static readonly int[] NewCardsPerDay = [5, 10, 20];

    public static readonly string[] Languages = ["vi", "en", "de"];

    public static string FormatTime(TimeOnly time) => time.ToString("HH:mm", CultureInfo.InvariantCulture);

    public static bool TryParseTime(string? value, out TimeOnly time) =>
        TimeOnly.TryParseExact(value, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out time);

    public static bool IsTimezone(string? value) =>
        !string.IsNullOrWhiteSpace(value) && value.Length <= 64 && TimeZoneInfo.TryFindSystemTimeZoneById(value, out _);

    /// <summary>Field → problems, empty when the patch is valid.</summary>
    public static Dictionary<string, string[]> Validate(SettingsPatch patch)
    {
        var errors = new Dictionary<string, string[]>();
        if (patch.DailyGoalXp is { } goal && !DailyGoals.Contains(goal))
        {
            errors["dailyGoalXp"] = [$"One of {string.Join(", ", DailyGoals)}."];
        }

        if (patch.NewCardsPerDay is { } cards && !NewCardsPerDay.Contains(cards))
        {
            errors["newCardsPerDay"] = [$"One of {string.Join(", ", NewCardsPerDay)}."];
        }

        if (patch.ReminderTime is not null && !TryParseTime(patch.ReminderTime, out _))
        {
            errors["reminderTime"] = ["A time as HH:mm."];
        }

        if (patch.Timezone is not null && !IsTimezone(patch.Timezone))
        {
            errors["timezone"] = ["An IANA time zone, e.g. Asia/Ho_Chi_Minh."];
        }

        if (patch.UiLanguage is not null && !Languages.Contains(patch.UiLanguage))
        {
            errors["uiLanguage"] = [$"One of {string.Join(", ", Languages)}."];
        }

        return errors;
    }

    /// <summary>
    /// Applies a valid patch. Returns the event with only the fields that really changed, or null when
    /// nothing did (so repeating a PATCH publishes nothing).
    /// </summary>
    public static SettingsChanged? Apply(LearnerSettings settings, LearnerProfile learner, SettingsPatch patch)
    {
        var changed = new SettingsChanged(settings.UserId);
        var any = false;

        T? Set<T>(T? value, T current, Action<T> assign) where T : struct
        {
            if (value is not { } v || EqualityComparer<T>.Default.Equals(v, current))
            {
                return null;
            }

            assign(v);
            any = true;
            return v;
        }

        string? SetText(string? value, string current, Action<string> assign)
        {
            if (value is null || value == current)
            {
                return null;
            }

            assign(value);
            any = true;
            return value;
        }

        TryParseTime(patch.ReminderTime, out var time);
        changed = changed with
        {
            DailyGoalXp = Set(patch.DailyGoalXp, settings.DailyGoalXp, v => settings.DailyGoalXp = v),
            ReminderEnabled = Set(patch.ReminderEnabled, settings.ReminderEnabled, v => settings.ReminderEnabled = v),
            ReminderTime = Set(patch.ReminderTime is null ? null : time, settings.ReminderTime, v => settings.ReminderTime = v) is { } t
                ? FormatTime(t)
                : null,
            Timezone = SetText(patch.Timezone, settings.Timezone, v => settings.Timezone = v),
            NewCardsPerDay = Set(patch.NewCardsPerDay, settings.NewCardsPerDay, v => settings.NewCardsPerDay = v),
            UiLanguage = SetText(patch.UiLanguage, learner.UiLanguage, v => learner.UiLanguage = v),
            SoundEffects = Set(patch.SoundEffects, settings.SoundEffects, v => settings.SoundEffects = v),
            ShowIpa = Set(patch.ShowIpa, settings.ShowIpa, v => settings.ShowIpa = v),
            ListeningExercises = Set(patch.ListeningExercises, settings.ListeningExercises, v => settings.ListeningExercises = v),
        };
        return any ? changed : null;
    }
}

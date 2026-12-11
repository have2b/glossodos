using Gateway.Lines;

namespace Gateway.Aggregates;

// What the services answer, as far as the aggregates read it.

/// <summary>Learner's <c>GET /me</c>.</summary>
public sealed record LearnerMe(Guid UserId, string PassNumber, string DisplayName, string NativeLanguage, string UiLanguage, DateTimeOffset Since);

/// <summary>Learner's <c>GET /me/enrollments</c>, most recently active first.</summary>
public sealed record LearnerEnrollment(string CourseId, string CurrentStationId, string Status, DateTimeOffset EnrolledAt, DateTimeOffset LastActiveAt);

/// <summary>Catalog's <c>GET /courses</c>.</summary>
public sealed record CatalogCourseInfo(
    string Id, string Name, string Level, string? NextLevel, string Tag, string Color, string TargetLanguage, int Zones, int Stations);

public sealed record CatalogWordForm(string Kind, string Value);

public sealed record CatalogWordExample(string Text, string? Translation);

public sealed record CatalogWord(
    string Id,
    string Language,
    string Lemma,
    string? Article,
    string PartOfSpeech,
    string? Ipa,
    string? AudioUrl,
    IReadOnlyList<CatalogWordForm> Forms,
    string? Translation,
    CatalogWordExample? Example);

/// <summary>Catalog's <c>GET /word-of-the-day</c>.</summary>
public sealed record CatalogWordOfTheDay(DateOnly Date, CatalogWord Word);

public sealed record ProgressWeekDay(DateOnly Date, string State);

/// <summary>Progress's <c>GET /me/summary</c>.</summary>
public sealed record ProgressSummary(
    int Streak,
    int BestStreak,
    int TodayXp,
    int Goal,
    bool GoalReached,
    IReadOnlyList<ProgressWeekDay> Week,
    long TotalXp,
    long TotalSeconds,
    DateOnly? Since,
    DateOnly Today);

public sealed record ProgressXpDay(DateOnly Date, int Xp, int Previous);

/// <summary>Progress's <c>GET /me/xp</c>.</summary>
public sealed record ProgressXp(int Goal, IReadOnlyList<ProgressXpDay> Days);

/// <summary>Progress's <c>GET /me/heatmap</c>.</summary>
public sealed record ProgressHeatmap(int Weeks, IReadOnlyList<int> Levels, int ActiveDays);

/// <summary>Progress's <c>GET /me/accuracy</c>.</summary>
public sealed record ProgressAccuracy(double? Accuracy, double? Previous, long Answers);

/// <summary>Progress's <c>GET /me/skills</c>: listening, reading, speaking, writing (null before any answer).</summary>
public sealed record ProgressSkills(string CourseId, IReadOnlyDictionary<string, int?> Scores);

/// <summary>Progress's <c>GET /me/courses/{id}/time</c>.</summary>
public sealed record ProgressCourseTime(string CourseId, long Seconds);

/// <summary>Review's <c>GET /summary</c>.</summary>
public sealed record ReviewSummary(int DueReview, int DueNew, int Learned, int LearnedThisWeek, int EstimatedMinutes, DateTimeOffset? NextDueAt);

/// <summary>Review's <c>GET /cards/word/{id}</c>.</summary>
public sealed record ReviewCardRef(Guid Id, string WordId);

/// <summary>Learner's <c>GET /me/settings</c>. <see cref="ReminderTime"/> is <c>HH:mm</c>.</summary>
public sealed record LearnerSettings(
    int DailyGoalXp,
    bool ReminderEnabled,
    string ReminderTime,
    string Timezone,
    int NewCardsPerDay,
    string UiLanguage,
    bool SoundEffects,
    bool ShowIpa,
    bool ListeningExercises);

/// <summary>One of achievements' <c>GET /me/tickets</c> (and <c>/me/tickets/new</c>).</summary>
public sealed record AchievementsTicket(string Code, string Icon, int Threshold, bool Earned, DateTimeOffset? EarnedAt);

/// <summary>Achievements' <c>GET /me/tickets</c>: all of them, earned or not.</summary>
public sealed record AchievementsTickets(IReadOnlyList<AchievementsTicket> Tickets, int Earned, int Total);

/// <summary>Notifications' <c>GET /me/reminders</c>: the reminder emails scheduled ahead, soonest first.</summary>
public sealed record NotificationsReminders(bool Enabled, IReadOnlyList<NotificationsReminder> Next);

public sealed record NotificationsReminder(DateOnly Date, DateTimeOffset SendAt);

/// <summary>Identity's <c>GET /me</c>.</summary>
public sealed record IdentityMe(Guid Id, string Name, string Email, string UiLanguage, string NativeLanguage);

public sealed record IdentityPasskey(string Id, string? Name, DateTimeOffset CreatedAt);

/// <summary>Identity's <c>GET /methods</c>.</summary>
public sealed record IdentityMethods(bool Password, IReadOnlyList<IdentityPasskey> Passkeys);

/// <summary>One enrolled course with its line, as far as it could be loaded.</summary>
public sealed record EnrolledLine(LearnerEnrollment Enrollment, CatalogCourseInfo? Course, CatalogMap? Map, LearnerStates? States);

// Shared parts of the views.

/// <summary>A course as tabs, tags and pills show it.</summary>
public sealed record CourseRef(string Id, string Name, string Level, string Color)
{
    public static CourseRef From(CatalogCourseInfo c) => new(c.Id, c.Name, c.Level, c.Color);
}

public sealed record TrackStop(string Id, string Name, bool Exam);

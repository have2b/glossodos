using Glossodos.Messaging;

namespace Achievements.Events;

// What achievements reads of other services' events (the fields it needs).

/// <summary>Schema: contracts/events/practice/lesson-completed.v1.json</summary>
public sealed record LessonCompleted(
    Guid UserId, string CourseId, int Correct, int Total, IReadOnlyList<string> NewWordIds, string LocalTime) : IIntegrationEvent
{
    public static string EventType => "practice.lesson-completed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/practice/exam-finished.v1.json</summary>
public sealed record ExamFinished(Guid UserId, string CourseId, bool Passed, string LocalTime) : IIntegrationEvent
{
    public static string EventType => "practice.exam-finished";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/review/card-reviewed.v1.json</summary>
public sealed record CardReviewed(Guid UserId, string LocalTime) : IIntegrationEvent
{
    public static string EventType => "review.card-reviewed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/progress/daily-xp-changed.v1.json</summary>
public sealed record DailyXpChanged(Guid UserId, DateOnly Date, int Xp) : IIntegrationEvent
{
    public static string EventType => "progress.daily-xp-changed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/progress/daily-goal-reached.v1.json</summary>
public sealed record DailyGoalReached(Guid UserId, DateOnly Date) : IIntegrationEvent
{
    public static string EventType => "progress.daily-goal-reached";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/progress/streak-changed.v1.json</summary>
public sealed record StreakChanged(Guid UserId, int Current) : IIntegrationEvent
{
    public static string EventType => "progress.streak-changed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/learner/course-completed.v1.json</summary>
public sealed record CourseCompleted(Guid UserId, string CourseId) : IIntegrationEvent
{
    public static string EventType => "learner.course-completed";

    public static int EventVersion => 1;
}

/// <summary>Schema: contracts/events/identity/account-deleted.v1.json</summary>
public sealed record AccountDeleted(Guid UserId) : IIntegrationEvent
{
    public static string EventType => "identity.account-deleted";

    public static int EventVersion => 1;
}

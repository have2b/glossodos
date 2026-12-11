using Glossodos.Messaging;

namespace Learner.Events.Practice;

/// <summary>Consumed from practice: a lesson was finished. Schema: contracts/events/practice/lesson-completed.v1.json</summary>
public sealed record LessonCompleted(
    Guid UserId,
    Guid SessionId,
    string CourseId,
    string StationId,
    string ZoneId,
    int Correct,
    int Total,
    long DurationSec,
    int Xp,
    IReadOnlyList<string> NewWordIds,
    IReadOnlyDictionary<string, double> SkillScores,
    string LocalTime) : IIntegrationEvent
{
    public static string EventType => "practice.lesson-completed";

    public static int EventVersion => 1;
}

/// <summary>Consumed from practice: an interchange exam was taken. Schema: contracts/events/practice/exam-finished.v1.json</summary>
public sealed record ExamFinished(
    Guid UserId,
    Guid SessionId,
    string CourseId,
    string StationId,
    string ZoneId,
    int Correct,
    int Total,
    double Score,
    double PassMark,
    bool Passed,
    long DurationSec,
    int Xp,
    string LocalTime) : IIntegrationEvent
{
    public static string EventType => "practice.exam-finished";

    public static int EventVersion => 1;
}

/// <summary>Consumed from practice: a placement test was finished. Schema: contracts/events/practice/placement-finished.v1.json</summary>
public sealed record PlacementFinished(
    Guid UserId,
    Guid SessionId,
    string CourseId,
    string StartZoneId,
    int StartZoneNumber,
    int ZonesPassed,
    IReadOnlyDictionary<string, double> ZoneScores,
    int Correct,
    int Total) : IIntegrationEvent
{
    public static string EventType => "practice.placement-finished";

    public static int EventVersion => 1;
}

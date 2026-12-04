using Glossodos.Messaging;

namespace Learner.Events;

/// <summary>
/// Published when a learner finishes the last station of a line (the "Terminus" ticket in phase 6).
/// Schema: contracts/events/learner/course-completed.v1.json
/// </summary>
public sealed record CourseCompleted(Guid UserId, string CourseId, DateTimeOffset CompletedAt) : IIntegrationEvent
{
    public static string EventType => "learner.course-completed";

    public static int EventVersion => 1;
}

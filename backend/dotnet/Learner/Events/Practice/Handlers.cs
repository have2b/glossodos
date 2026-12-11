using Glossodos.Messaging;
using Learner.Data;
using Learner.Lines;
using Microsoft.EntityFrameworkCore;

namespace Learner.Events.Practice;

/// <summary>A finished lesson: records the result and, if it was the "now" station, moves the learner on.</summary>
public sealed class LessonCompletedHandler(LineProgress line) : IEventHandler<LessonCompleted>
{
    public Task HandleAsync(LessonCompleted data, EventEnvelope envelope, CancellationToken ct) =>
        line.FinishedAsync(
            new FinishedStation(data.UserId, data.CourseId, data.StationId, data.Correct, data.Total, Passed: true),
            envelope.OccurredAt,
            ct);
}

/// <summary>An interchange exam: records the attempt; a pass moves the learner past the interchange.</summary>
public sealed class ExamFinishedHandler(LineProgress line) : IEventHandler<ExamFinished>
{
    public Task HandleAsync(ExamFinished data, EventEnvelope envelope, CancellationToken ct) =>
        line.FinishedAsync(
            new FinishedStation(data.UserId, data.CourseId, data.StationId, data.Correct, data.Total, data.Passed),
            envelope.OccurredAt,
            ct);
}

/// <summary>A placement test: moves the learner to the first station of the zone it picked, never backwards.</summary>
public sealed class PlacementFinishedHandler(LineProgress line) : IEventHandler<PlacementFinished>
{
    public Task HandleAsync(PlacementFinished data, EventEnvelope envelope, CancellationToken ct) =>
        line.PlacedAsync(data.UserId, data.CourseId, data.StartZoneId, envelope.OccurredAt, ct);
}

public sealed record FinishedStation(Guid UserId, string CourseId, string StationId, int Correct, int Total, bool Passed);

/// <summary>
/// Station results and the learner's position on a line. Only changes the DbContext: the event dispatcher owns
/// the transaction, the inbox (each event once) and SaveChanges.
/// </summary>
public sealed class LineProgress(LearnerDbContext db, CatalogClient catalog, Outbox outbox)
{
    public async Task FinishedAsync(FinishedStation finished, DateTimeOffset at, CancellationToken ct)
    {
        await RecordAsync(finished, at, ct);

        var enrollment = await db.Enrollments.FirstOrDefaultAsync(
            e => e.UserId == finished.UserId && e.CourseId == finished.CourseId, ct);
        if (enrollment is null)
        {
            return; // practised a line they left since; the result is kept, there is no position to move
        }

        enrollment.LastActiveAt = at > enrollment.LastActiveAt ? at : enrollment.LastActiveAt;
        var completed = enrollment.Status == EnrollmentStatus.Completed;
        if (completed || enrollment.CurrentStationId != finished.StationId || !finished.Passed)
        {
            return;
        }

        // Throws if catalog is down: the dispatcher retries the event later.
        var outline = await catalog.OutlineAsync(finished.CourseId, ct)
            ?? throw new InvalidOperationException($"Catalog doesn't know course {finished.CourseId}.");
        var move = StationStates.AfterFinishing(outline, enrollment.CurrentStationId, completed, finished.StationId, finished.Passed);
        if (move.NextStationId is { } next)
        {
            enrollment.CurrentStationId = next;
        }
        else if (move.CompletesLine)
        {
            enrollment.Status = EnrollmentStatus.Completed;
            outbox.Add(db, new CourseCompleted(finished.UserId, finished.CourseId, at), finished.UserId);
        }
    }

    /// <summary>After a placement test: "you are here" jumps to the first station of <paramref name="zoneId"/> if that is ahead.</summary>
    public async Task PlacedAsync(Guid userId, string courseId, string zoneId, DateTimeOffset at, CancellationToken ct)
    {
        var enrollment = await db.Enrollments.FirstOrDefaultAsync(e => e.UserId == userId && e.CourseId == courseId, ct);
        if (enrollment is null || enrollment.Status == EnrollmentStatus.Completed)
        {
            return;
        }

        // Throws if catalog is down: the dispatcher retries the event later.
        var outline = await catalog.OutlineAsync(courseId, ct)
            ?? throw new InvalidOperationException($"Catalog doesn't know course {courseId}.");
        if (StationStates.AfterPlacement(outline, enrollment.CurrentStationId, zoneId) is { } start)
        {
            enrollment.CurrentStationId = start;
            enrollment.LastActiveAt = at > enrollment.LastActiveAt ? at : enrollment.LastActiveAt;
        }
    }

    /// <summary>Attempts, best score, and when the station was first completed (a failed exam isn't).</summary>
    private async Task RecordAsync(FinishedStation finished, DateTimeOffset at, CancellationToken ct)
    {
        var progress = await db.StationProgress.FirstOrDefaultAsync(
            p => p.UserId == finished.UserId && p.StationId == finished.StationId, ct);
        if (progress is null)
        {
            progress = new StationProgress { UserId = finished.UserId, StationId = finished.StationId };
            db.StationProgress.Add(progress);
        }

        var score = finished.Total > 0 ? Math.Round((decimal)finished.Correct / finished.Total, 3) : 0m;
        progress.Attempts++;
        progress.BestScore = progress.BestScore is { } best ? Math.Max(best, score) : score;
        if (finished.Passed)
        {
            progress.CompletedAt ??= at;
        }
    }
}

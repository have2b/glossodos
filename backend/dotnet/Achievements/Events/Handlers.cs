using Achievements.Data;
using Achievements.Tickets;
using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;

namespace Achievements.Events;

public sealed class LessonCompletedHandler(TicketAwarder awarder) : IEventHandler<LessonCompleted>
{
    public Task HandleAsync(LessonCompleted data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(
            data.UserId,
            new LessonDone(data.CourseId, data.Correct, data.Total, data.NewWordIds.Count, TicketAwarder.LocalTime(data.LocalTime)),
            envelope,
            ct);
}

public sealed class ExamFinishedHandler(TicketAwarder awarder) : IEventHandler<ExamFinished>
{
    public Task HandleAsync(ExamFinished data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new ExamDone(data.CourseId, data.Passed, TicketAwarder.LocalTime(data.LocalTime)), envelope, ct);
}

public sealed class CardReviewedHandler(TicketAwarder awarder) : IEventHandler<CardReviewed>
{
    public Task HandleAsync(CardReviewed data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new ReviewDone(TicketAwarder.LocalTime(data.LocalTime)), envelope, ct);
}

public sealed class DailyXpChangedHandler(TicketAwarder awarder) : IEventHandler<DailyXpChanged>
{
    public Task HandleAsync(DailyXpChanged data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new DailyXp(data.Date, data.Xp), envelope, ct);
}

public sealed class DailyGoalReachedHandler(TicketAwarder awarder) : IEventHandler<DailyGoalReached>
{
    public Task HandleAsync(DailyGoalReached data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new GoalReached(data.Date), envelope, ct);
}

public sealed class StreakChangedHandler(TicketAwarder awarder) : IEventHandler<StreakChanged>
{
    public Task HandleAsync(StreakChanged data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new StreakNow(data.Current), envelope, ct);
}

public sealed class CourseCompletedHandler(TicketAwarder awarder) : IEventHandler<CourseCompleted>
{
    public Task HandleAsync(CourseCompleted data, EventEnvelope envelope, CancellationToken ct) =>
        awarder.AwardAsync(data.UserId, new LineFinished(data.CourseId), envelope, ct);
}

/// <summary>Removes everything achievements keeps about the user: tickets and counters.</summary>
public sealed class AccountDeletedHandler(AchievementsDbContext db) : IEventHandler<AccountDeleted>
{
    public async Task HandleAsync(AccountDeleted data, EventEnvelope envelope, CancellationToken ct)
    {
        await db.UserTickets.Where(t => t.UserId == data.UserId).ExecuteDeleteAsync(ct);
        await db.Counters.Where(c => c.UserId == data.UserId).ExecuteDeleteAsync(ct);
    }
}

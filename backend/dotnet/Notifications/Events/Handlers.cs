using Glossodos.Messaging;
using Notifications.Data;
using Notifications.Reminders;

namespace Notifications.Events;

// Handlers only change the learner's schedule and mark it dirty; ReconcilerService then talks to the email
// provider outside the event's transaction.

internal static class Schedules
{
    public static async Task<Schedule> GetOrAddAsync(NotificationsDbContext db, Guid userId, CancellationToken ct)
    {
        var schedule = await db.Schedules.FindAsync([userId], ct);
        if (schedule is null)
        {
            schedule = new Schedule { UserId = userId };
            db.Schedules.Add(schedule);
        }

        return schedule;
    }
}

/// <summary>A new account: remember the language its emails are in.</summary>
public sealed class UserRegisteredHandler(NotificationsDbContext db) : IEventHandler<UserRegistered>
{
    public async Task HandleAsync(UserRegistered data, EventEnvelope envelope, CancellationToken ct)
    {
        var schedule = await Schedules.GetOrAddAsync(db, data.UserId, ct);
        schedule.Language = data.UiLanguage;
    }
}

/// <summary>Reminder settings changed: plan the reminders again.</summary>
public sealed class SettingsChangedHandler(NotificationsDbContext db, TimeProvider time) : IEventHandler<SettingsChanged>
{
    public async Task HandleAsync(SettingsChanged data, EventEnvelope envelope, CancellationToken ct)
    {
        if (data.ReminderEnabled is null && data.ReminderTime is null && data.Timezone is null && data.UiLanguage is null)
        {
            return;
        }

        var schedule = await Schedules.GetOrAddAsync(db, data.UserId, ct);
        schedule.Enabled = data.ReminderEnabled ?? schedule.Enabled;
        if (TimeOnly.TryParseExact(data.ReminderTime, "HH:mm", out var reminderTime))
        {
            schedule.Time = reminderTime;
        }

        if (data.Timezone is { } zone && ReminderPlanner.Zone(zone) is not null)
        {
            schedule.Timezone = zone;
        }

        schedule.Language = data.UiLanguage ?? schedule.Language;
        schedule.DirtyAt = time.GetUtcNow();
    }
}

/// <summary>XP on a day: the learner practised, so that day's reminder goes.</summary>
public sealed class DailyXpChangedHandler(NotificationsDbContext db, TimeProvider time) : IEventHandler<DailyXpChanged>
{
    public async Task HandleAsync(DailyXpChanged data, EventEnvelope envelope, CancellationToken ct)
    {
        if (data.Xp <= 0 || await db.Schedules.FindAsync([data.UserId], ct) is not { } schedule)
        {
            return;
        }

        if (schedule.LastActive is null || data.Date > schedule.LastActive)
        {
            schedule.LastActive = data.Date;
            if (schedule.Enabled)
            {
                schedule.DirtyAt = time.GetUtcNow();
            }
        }
    }
}

/// <summary>A deleted account: the reconciler cancels its reminders, then forgets it.</summary>
public sealed class AccountDeletedHandler(NotificationsDbContext db, TimeProvider time) : IEventHandler<AccountDeleted>
{
    public async Task HandleAsync(AccountDeleted data, EventEnvelope envelope, CancellationToken ct)
    {
        if (await db.Schedules.FindAsync([data.UserId], ct) is { } schedule)
        {
            schedule.Enabled = false;
            schedule.Deleted = true;
            schedule.DirtyAt = time.GetUtcNow();
        }
    }
}

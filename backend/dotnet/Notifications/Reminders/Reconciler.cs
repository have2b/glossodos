using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Notifications.Data;

namespace Notifications.Reminders;

public sealed class ReminderOptions
{
    /// <summary>The web app's origin, for the link in the email (<c>https://glossodos.onrender.com</c>).</summary>
    public string AppOrigin { get; set; } = "http://localhost:4200";
}

/// <summary>
/// Brings one learner's reminders with the email provider in line with their settings: cancels the ones no
/// longer wanted (reminders off, time changed, already practised today), schedules the missing ones. A
/// delivery row is written as pending before the provider is asked, so a crash in between is cleaned up
/// the next time (the provider is asked to cancel that id before it is scheduled again).
/// </summary>
public sealed class Reconciler(
    NotificationsDbContext db,
    IReminderSender sender,
    IdentityClient identity,
    IOptions<ReminderOptions> options,
    TimeProvider time)
{
    public async Task ReconcileAsync(Guid userId, CancellationToken ct)
    {
        var schedule = await db.Schedules.FirstOrDefaultAsync(s => s.UserId == userId, ct);
        if (schedule is null)
        {
            return;
        }

        var dirtyAt = schedule.DirtyAt;
        var now = time.GetUtcNow();
        var plan = schedule.Deleted
            ? []
            : ReminderPlanner.Plan(new ReminderPrefs(schedule.Enabled, schedule.Time, schedule.Timezone), schedule.LastActive, now);
        var upcoming = await db.Deliveries
            .Where(d => d.UserId == userId && d.SendAt > now
                && (d.Status == DeliveryStatus.Pending || d.Status == DeliveryStatus.Scheduled))
            .ToListAsync(ct);

        foreach (var delivery in upcoming)
        {
            var wanted = plan.Any(p => p.Date == delivery.Date && p.SendAt == delivery.SendAt);
            if (wanted && delivery.Status == DeliveryStatus.Scheduled)
            {
                continue;
            }

            // Not wanted, or a pending one whose scheduling may or may not have reached the provider.
            await sender.CancelAsync(delivery.Id, ct);
            delivery.Status = DeliveryStatus.Cancelled;
            await db.SaveChangesAsync(ct);
        }

        var scheduled = upcoming.Where(d => d.Status == DeliveryStatus.Scheduled).ToList();
        var missing = plan.Where(p => !scheduled.Any(d => d.Date == p.Date && d.SendAt == p.SendAt)).ToList();
        if (missing.Count > 0 && await identity.ContactAsync(userId, ct) is { } contact)
        {
            var text = ReminderMail.Compose(schedule.Language, contact.Name, options.Value.AppOrigin);
            foreach (var reminder in missing)
            {
                var delivery = new Delivery { Id = Guid.NewGuid(), UserId = userId, Date = reminder.Date, SendAt = reminder.SendAt };
                db.Deliveries.Add(delivery);
                await db.SaveChangesAsync(ct);
                await sender.ScheduleAsync(delivery.Id, contact, text, reminder.SendAt, ct);
                delivery.Status = DeliveryStatus.Scheduled;
                await db.SaveChangesAsync(ct);
            }
        }

        if (schedule.Deleted)
        {
            db.Deliveries.RemoveRange(await db.Deliveries.Where(d => d.UserId == userId).ToListAsync(ct));
            db.Schedules.Remove(schedule);
            await db.SaveChangesAsync(ct);
            return;
        }

        // Done, unless an event changed the settings again meanwhile (then the next round picks it up).
        await db.Entry(schedule).ReloadAsync(ct);
        if (schedule.DirtyAt == dirtyAt)
        {
            schedule.DirtyAt = null;
            await db.SaveChangesAsync(ct);
        }
    }
}

/// <summary>
/// Runs <see cref="Reconciler"/> for learners whose settings changed (every few seconds), and once an hour
/// for every learner with reminders on, so the coming days are always with the provider while the service
/// is awake. A failure (identity or the provider down) is retried a minute later.
/// </summary>
public sealed partial class ReconcilerService(IServiceScopeFactory scopes, TimeProvider time, ILogger<ReconcilerService> logger) : BackgroundService
{
    private static readonly TimeSpan Poll = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan TopUpEvery = TimeSpan.FromHours(1);
    private static readonly TimeSpan RetryAfter = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan KeepPast = TimeSpan.FromDays(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var nextTopUp = time.GetUtcNow();
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (time.GetUtcNow() >= nextTopUp)
                {
                    nextTopUp = time.GetUtcNow() + TopUpEvery;
                    await TopUpAsync(stoppingToken);
                }

                await ReconcileDirtyAsync(stoppingToken);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogRoundFailed(e);
            }

            await Task.Delay(Poll, time, stoppingToken);
        }
    }

    /// <summary>Marks every learner with reminders on, and forgets deliveries long past.</summary>
    private async Task TopUpAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<NotificationsDbContext>();
        var now = time.GetUtcNow();
        await db.Schedules.Where(s => s.Enabled && s.DirtyAt == null).ExecuteUpdateAsync(u => u.SetProperty(s => s.DirtyAt, now), ct);
        await db.Deliveries.Where(d => d.SendAt < now - KeepPast).ExecuteDeleteAsync(ct);
    }

    private async Task ReconcileDirtyAsync(CancellationToken ct)
    {
        List<Guid> users;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<NotificationsDbContext>();
            var now = time.GetUtcNow();
            users = await db.Schedules.Where(s => s.DirtyAt != null && s.DirtyAt <= now)
                .OrderBy(s => s.DirtyAt).Select(s => s.UserId).Take(20).ToListAsync(ct);
        }

        foreach (var user in users)
        {
            await using var scope = scopes.CreateAsyncScope();
            try
            {
                await scope.ServiceProvider.GetRequiredService<Reconciler>().ReconcileAsync(user, ct);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                LogReconcileFailed(e, user);
                var db = scope.ServiceProvider.GetRequiredService<NotificationsDbContext>();
                var retryAt = time.GetUtcNow() + RetryAfter;
                await db.Schedules.Where(s => s.UserId == user).ExecuteUpdateAsync(u => u.SetProperty(s => s.DirtyAt, retryAt), ct);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Reminder round failed")]
    private partial void LogRoundFailed(Exception e);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Planning the reminders of {UserId} failed; retrying in a minute")]
    private partial void LogReconcileFailed(Exception e, Guid userId);
}

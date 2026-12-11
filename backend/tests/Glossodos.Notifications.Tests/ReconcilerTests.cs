using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Notifications.Data;
using Notifications.Reminders;

namespace Glossodos.Notifications.Tests;

public sealed class ReconcilerTests : IDisposable
{
    private static readonly Guid User = Guid.CreateVersion7();
    private readonly NotificationsDbContext _db = new(new DbContextOptionsBuilder<NotificationsDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
    private readonly FakeSender _sender = new();
    private readonly FakeIdentity _identity = new();
    private readonly ManualTime _time = new() { Now = new DateTimeOffset(2026, 12, 11, 3, 0, 0, TimeSpan.Zero) };
    private readonly Reconciler _reconciler;

    public ReconcilerTests()
    {
        _reconciler = new Reconciler(_db, _sender, _identity, Options.Create(new ReminderOptions { AppOrigin = "https://app.example" }), _time);
        _db.Schedules.Add(new Schedule
        {
            UserId = User,
            Enabled = true,
            Time = new TimeOnly(19, 0),
            Timezone = "Asia/Ho_Chi_Minh",
            Language = "vi",
            DirtyAt = _time.Now,
        });
        _db.SaveChanges();
    }

    public void Dispose() => _db.Dispose();

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<Schedule> ScheduleAsync() => await _db.Schedules.SingleAsync(Ct);

    [Fact]
    public async Task SchedulesTheComingDaysOnceAndClearsTheFlag()
    {
        await _reconciler.ReconcileAsync(User, Ct);
        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Equal(ReminderPlanner.DaysAhead, _sender.Scheduled.Count);
        Assert.All(_sender.Scheduled.Values, s => Assert.Equal("linh@example.com", s.To.Email));
        Assert.All(await _db.Deliveries.ToListAsync(Ct), d => Assert.Equal(DeliveryStatus.Scheduled, d.Status));
        Assert.Null((await ScheduleAsync()).DirtyAt);
    }

    [Fact]
    public async Task PractisingTodayCancelsTodaysReminder()
    {
        await _reconciler.ReconcileAsync(User, Ct);
        var today = await _db.Deliveries.SingleAsync(d => d.Date == new DateOnly(2026, 12, 11), Ct);

        (await ScheduleAsync()).LastActive = new DateOnly(2026, 12, 11);
        await _db.SaveChangesAsync(Ct);
        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Contains(today.Id, _sender.Cancelled);
        Assert.Equal(ReminderPlanner.DaysAhead - 1, _sender.Scheduled.Count);
    }

    [Fact]
    public async Task ANewTimeReplacesEveryReminder()
    {
        await _reconciler.ReconcileAsync(User, Ct);
        (await ScheduleAsync()).Time = new TimeOnly(7, 30);
        await _db.SaveChangesAsync(Ct);

        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Equal(ReminderPlanner.DaysAhead, _sender.Cancelled.Count);
        // 07:30 local today has passed (it is 10:00 there): tomorrow and the day after.
        Assert.Equal(ReminderPlanner.DaysAhead - 1, _sender.Scheduled.Count);
    }

    [Fact]
    public async Task APendingLeftoverIsCancelledBeforeItIsScheduledAgain()
    {
        var leftover = new Delivery
        {
            Id = Guid.NewGuid(),
            UserId = User,
            Date = new DateOnly(2026, 12, 11),
            SendAt = new DateTimeOffset(2026, 12, 11, 12, 0, 0, TimeSpan.Zero),
            Status = DeliveryStatus.Pending,
        };
        _db.Deliveries.Add(leftover);
        await _db.SaveChangesAsync(Ct);

        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Contains(leftover.Id, _sender.Cancelled);
        Assert.Equal(ReminderPlanner.DaysAhead, _sender.Scheduled.Count);
    }

    [Fact]
    public async Task ADeletedAccountLosesItsRemindersAndRows()
    {
        await _reconciler.ReconcileAsync(User, Ct);
        var schedule = await ScheduleAsync();
        schedule.Deleted = true;
        schedule.Enabled = false;
        await _db.SaveChangesAsync(Ct);

        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Empty(_sender.Scheduled);
        Assert.Empty(await _db.Deliveries.ToListAsync(Ct));
        Assert.Empty(await _db.Schedules.ToListAsync(Ct));
    }

    [Fact]
    public async Task NothingIsScheduledForAUserIdentityNoLongerKnows()
    {
        _identity.Known = false;

        await _reconciler.ReconcileAsync(User, Ct);

        Assert.Empty(_sender.Scheduled);
    }

    private sealed class FakeSender : IReminderSender
    {
        public Dictionary<Guid, (Recipient To, ReminderText Text, DateTimeOffset SendAt)> Scheduled { get; } = [];
        public List<Guid> Cancelled { get; } = [];

        public Task ScheduleAsync(Guid id, Recipient to, ReminderText text, DateTimeOffset sendAt, CancellationToken ct)
        {
            Scheduled[id] = (to, text, sendAt);
            return Task.CompletedTask;
        }

        public Task CancelAsync(Guid id, CancellationToken ct)
        {
            Cancelled.Add(id);
            Scheduled.Remove(id);
            return Task.CompletedTask;
        }
    }

    private sealed class FakeIdentity() : IdentityClient(new HttpClient())
    {
        public bool Known { get; set; } = true;

        public override Task<Recipient?> ContactAsync(Guid userId, CancellationToken ct) =>
            Task.FromResult(Known ? new Recipient("linh@example.com", "Linh") : null);
    }

    private sealed class ManualTime : TimeProvider
    {
        public DateTimeOffset Now { get; set; }

        public override DateTimeOffset GetUtcNow() => Now;
    }
}

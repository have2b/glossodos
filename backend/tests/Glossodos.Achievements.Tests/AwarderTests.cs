using Achievements.Data;
using Achievements.Events;
using Achievements.Tickets;
using Glossodos.Messaging;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace Glossodos.Achievements.Tests;

public sealed class AwarderTests : IDisposable
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly AchievementsDbContext _db;
    private readonly TicketAwarder _awarder;
    private static readonly Guid User = Guid.NewGuid();
    private static readonly DateTimeOffset Evening = new(2026, 12, 11, 19, 30, 0, TimeSpan.FromHours(7));

    public AwarderTests()
    {
        _connection.Open();
        _db = new AchievementsDbContext(new DbContextOptionsBuilder<AchievementsDbContext>().UseSqlite(_connection).Options);
        _db.Database.EnsureCreated();
        _awarder = new TicketAwarder(_db, new Outbox(TimeProvider.System), TimeProvider.System, NullLogger<TicketAwarder>.Instance);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private static EventEnvelope Envelope() =>
        EventEnvelope.Create(new LessonCompleted(User, "de-a1", 5, 5, ["de-hallo"], Evening.ToString("o")), Evening, User);

    private async Task AwardAsync(Fact fact)
    {
        await _awarder.AwardAsync(User, fact, Envelope(), TestContext.Current.CancellationToken);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task ATicketIsAwardedOnceAndAnnounced()
    {
        await AwardAsync(new LessonDone("de-a1", 5, 5, 1, Evening));
        await AwardAsync(new LessonDone("de-a1", 5, 5, 1, Evening));

        var tickets = await _db.UserTickets.Where(t => t.UserId == User).Select(t => t.Code).OrderBy(c => c).ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal([Tickets.FirstStation, Tickets.PerfectRun], tickets);
        var announced = await _db.Set<OutboxMessage>().Where(m => m.Type == TicketEarned.EventType).CountAsync(TestContext.Current.CancellationToken);
        Assert.Equal(2, announced);
        Assert.Equal(2, await _db.Counters.Where(c => c.UserId == User && c.Key == Rules.Lessons).Select(c => c.Value).SingleAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task CountersPersistBetweenEvents()
    {
        for (var i = 0; i < 3; i++)
        {
            await AwardAsync(new ExamDone("de-a1", true, Evening));
        }

        Assert.True(await _db.UserTickets.AnyAsync(t => t.UserId == User && t.Code == Tickets.Interchange3, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task TheDefinitionsAreSeeded()
    {
        var codes = await _db.TicketDefinitions.OrderBy(t => t.Ordinal).Select(t => t.Code).ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal(Tickets.All.Select(t => t.Code), codes);
    }
}

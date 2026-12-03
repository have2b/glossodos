using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Glossodos.Messaging.Tests;

/// <summary>Dispatch with the inbox, on SQLite (the inbox insert is raw SQL, which InMemory can't run).</summary>
public sealed class DispatcherTests : IAsyncDisposable
{
    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly ServiceProvider _services;
    private readonly EventSubscription _subscription;

    public DispatcherTests()
    {
        _connection.Open();
        var services = new ServiceCollection()
            .AddDbContext<TestDbContext>(o => o.UseSqlite(_connection));
        _subscription = services
            .AddEventConsumer<TestDbContext>("learner", "progress")
            .Handle<TestEvent, RecordingHandler>()
            .Subscription;
        _services = services.BuildServiceProvider();

        using var scope = _services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TestDbContext>().Database.EnsureCreated();
    }

    public async ValueTask DisposeAsync()
    {
        await _services.DisposeAsync();
        await _connection.DisposeAsync();
    }

    private Task<DispatchResult> DispatchAsync(EventEnvelope envelope) =>
        _services.GetRequiredService<EventDispatcher<TestDbContext>>()
            .DispatchAsync(_subscription, envelope, TestContext.Current.CancellationToken);

    private async Task<List<string>> ReceivedAsync()
    {
        await using var scope = _services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<TestDbContext>().Received
            .Select(r => r.Message).ToListAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task HandlesARegisteredEvent()
    {
        var result = await DispatchAsync(EventEnvelope.Create(new TestEvent("hi"), DateTimeOffset.UtcNow));

        Assert.Equal(DispatchResult.Handled, result);
        Assert.Equal(["hi"], await ReceivedAsync());
    }

    [Fact]
    public async Task SkipsARedelivery()
    {
        var envelope = EventEnvelope.Create(new TestEvent("once"), DateTimeOffset.UtcNow);

        await DispatchAsync(envelope);
        var second = await DispatchAsync(envelope);

        Assert.Equal(DispatchResult.Duplicate, second);
        Assert.Equal(["once"], await ReceivedAsync());
    }

    [Fact]
    public async Task IgnoresUnknownTypesAndVersions()
    {
        var unknown = EventEnvelope.Create(new TestEvent("x"), DateTimeOffset.UtcNow) with { Type = "learner.other" };
        var otherVersion = EventEnvelope.Create(new TestEvent("x"), DateTimeOffset.UtcNow) with { Version = 99 };

        Assert.Equal(DispatchResult.Ignored, await DispatchAsync(unknown));
        Assert.Equal(DispatchResult.Ignored, await DispatchAsync(otherVersion));
        Assert.Empty(await ReceivedAsync());
    }

    [Fact]
    public async Task AFailingHandlerLeavesNoTraceSoTheRetryRuns()
    {
        var envelope = EventEnvelope.Create(new TestEvent(RecordingHandler.Fail), DateTimeOffset.UtcNow);

        await Assert.ThrowsAsync<InvalidOperationException>(() => DispatchAsync(envelope));

        // Neither the inbox mark nor the handler's row was committed, so redelivery is handled again.
        Assert.Empty(await ReceivedAsync());
        await Assert.ThrowsAsync<InvalidOperationException>(() => DispatchAsync(envelope));
    }

    private sealed class RecordingHandler(TestDbContext db) : IEventHandler<TestEvent>
    {
        public const string Fail = "fail";

        public Task HandleAsync(TestEvent data, EventEnvelope envelope, CancellationToken ct)
        {
            db.Received.Add(new ReceivedTest { Id = envelope.Id, Message = data.Message });
            if (data.Message == Fail)
            {
                // Throw after adding, like a handler whose save would fail.
                throw new InvalidOperationException("boom");
            }

            return Task.CompletedTask;
        }
    }
}

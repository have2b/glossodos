using System.Diagnostics;
using System.Diagnostics.Metrics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Glossodos.Messaging.Tests;

public sealed class OutboxTests : IDisposable
{
    private readonly ServiceProvider _services;
    private readonly FakePublisher _publisher = new();
    private readonly OutboxRelay<TestDbContext> _relay;

    public OutboxTests()
    {
        var name = Guid.NewGuid().ToString();
        _services = new ServiceCollection()
            .AddDbContext<TestDbContext>(o => o.UseInMemoryDatabase(name))
            .BuildServiceProvider();
        _relay = new OutboxRelay<TestDbContext>(
            _services.GetRequiredService<IServiceScopeFactory>(),
            _publisher,
            Options.Create(new MessagingOptions { Service = "learner" }),
            TimeProvider.System,
            NullLogger<OutboxRelay<TestDbContext>>.Instance);
    }

    public void Dispose() => _services.Dispose();

    private async Task<EventEnvelope> AddAsync(string message)
    {
        await using var scope = _services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TestDbContext>();
        var envelope = new Outbox(TimeProvider.System).Add(db, new TestEvent(message));
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return envelope;
    }

    private async Task<List<OutboxMessage>> RowsAsync()
    {
        await using var scope = _services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<TestDbContext>()
            .Set<OutboxMessage>().OrderBy(m => m.CreatedAt).ToListAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task AddWritesAnUnsentRowWithTheEnvelope()
    {
        var envelope = await AddAsync("hi");

        var row = Assert.Single(await RowsAsync());
        Assert.Equal(envelope.Id, row.Id);
        Assert.Equal("glossodos.learner.test.v2", row.Subject);
        Assert.Null(row.SentAt);
        Assert.Equal(envelope.Id, EventEnvelope.FromJson(row.Payload).Id);
    }

    [Fact]
    public async Task AddCapturesTheCurrentTraceparent()
    {
        using var listener = new ActivityListener
        {
            ShouldListenTo = _ => true,
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
        };
        ActivitySource.AddActivityListener(listener);
        using var source = new ActivitySource("test");
        using var activity = source.StartActivity("request");

        var envelope = await AddAsync("traced");

        Assert.NotNull(activity);
        Assert.Equal(activity.Id, envelope.Traceparent);
    }

    [Fact]
    public async Task RelayPublishesUnsentRowsInOrderAndMarksThemSent()
    {
        var first = await AddAsync("one");
        var second = await AddAsync("two");

        var sent = await _relay.RelayBatchAsync(TestContext.Current.CancellationToken);

        Assert.Equal(new RelayResult(2, 0), sent);
        Assert.Equal([first.Id, second.Id], _publisher.Published.Select(p => p.Id));
        Assert.All(_publisher.Published, p => Assert.Equal("glossodos.learner.test.v2", p.Subject));
        Assert.All(await RowsAsync(), r => Assert.NotNull(r.SentAt));

        // Nothing left: a second pass publishes nothing.
        Assert.Equal(new RelayResult(0, 0), await _relay.RelayBatchAsync(TestContext.Current.CancellationToken));
        Assert.Equal(2, _publisher.Published.Count);
    }

    [Fact]
    public async Task FailedPublishesStayUnsentAndRecordTheError()
    {
        await AddAsync("one");
        _publisher.FailWith = new InvalidOperationException("nats down");

        Assert.Equal(new RelayResult(0, 1), await _relay.RelayBatchAsync(TestContext.Current.CancellationToken));

        var row = Assert.Single(await RowsAsync());
        Assert.Null(row.SentAt);
        Assert.Equal(1, row.Attempts);
        Assert.Equal("nats down", row.LastError);

        // Recovers on the next pass.
        _publisher.FailWith = null;
        Assert.Equal(new RelayResult(1, 0), await _relay.RelayBatchAsync(TestContext.Current.CancellationToken));
        row = Assert.Single(await RowsAsync());
        Assert.NotNull(row.SentAt);
        Assert.Null(row.LastError);
    }

    [Fact]
    public async Task PublishedEventsAreCountedBySubject()
    {
        var counted = new List<(long Value, string? Subject)>();
        using var listener = new MeterListener
        {
            InstrumentPublished = (instrument, l) =>
            {
                if (instrument.Meter.Name == MessagingTelemetry.Name && instrument.Name == "glossodos.events.published")
                {
                    l.EnableMeasurementEvents(instrument);
                }
            },
        };
        listener.SetMeasurementEventCallback<long>((_, value, tags, _) =>
        {
            foreach (var tag in tags)
            {
                if (tag.Key == "subject" && tag.Value is "glossodos.learner.test.v2")
                {
                    lock (counted)
                    {
                        counted.Add((value, (string)tag.Value));
                    }
                }
            }
        });
        listener.Start();
        await AddAsync("one");
        await AddAsync("two");
        await AddAsync("three");
        _publisher.FailWith = new InvalidOperationException("nats down");
        await _relay.RelayBatchAsync(TestContext.Current.CancellationToken);
        _publisher.FailWith = null;

        await _relay.RelayBatchAsync(TestContext.Current.CancellationToken);

        // Failed attempts are not counted, only what reached NATS.
        Assert.Equal(3, counted.Sum(c => c.Value));
    }

    [Fact]
    public async Task TheSampleCountsUnsentRowsAndTheOldestWait()
    {
        var empty = await _relay.SampleAsync(TestContext.Current.CancellationToken);
        Assert.Equal(new OutboxSample("learner", 0, TimeSpan.Zero), empty);

        await AddAsync("one");
        await AddAsync("two");
        var sample = await _relay.SampleAsync(TestContext.Current.CancellationToken);

        Assert.Equal("learner", sample.Service);
        Assert.Equal(2, sample.Pending);
        Assert.InRange(sample.OldestAge, TimeSpan.Zero, TimeSpan.FromMinutes(1));

        await _relay.RelayBatchAsync(TestContext.Current.CancellationToken);
        Assert.Equal(0, (await _relay.SampleAsync(TestContext.Current.CancellationToken)).Pending);
    }
}

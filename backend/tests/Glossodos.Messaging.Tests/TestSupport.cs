using Microsoft.EntityFrameworkCore;

namespace Glossodos.Messaging.Tests;

internal sealed record TestEvent(string Message) : IIntegrationEvent
{
    public static string EventType => "learner.test";

    public static int EventVersion => 2;
}

internal sealed class TestDbContext(DbContextOptions<TestDbContext> options) : DbContext(options)
{
    public DbSet<ReceivedTest> Received => Set<ReceivedTest>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) => modelBuilder.ApplyMessaging();
}

/// <summary>A row a test handler writes, to check it commits (or not) with the inbox mark.</summary>
internal sealed class ReceivedTest
{
    public Guid Id { get; set; }
    public required string Message { get; set; }
}

/// <summary>Records publishes; can be told to fail or to answer "duplicate".</summary>
internal sealed class FakePublisher : IEventPublisher
{
    public List<(string Subject, Guid Id, string Payload, string? Traceparent)> Published { get; } = [];

    public Exception? FailWith { get; set; }

    public Task EnsureStreamAsync(string service, CancellationToken ct) => Task.CompletedTask;

    public Task PublishAsync(string subject, Guid messageId, string payload, string? traceparent, CancellationToken ct)
    {
        if (FailWith is not null)
        {
            throw FailWith;
        }

        Published.Add((subject, messageId, payload, traceparent));
        return Task.CompletedTask;
    }
}

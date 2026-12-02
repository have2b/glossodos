using Microsoft.EntityFrameworkCore;

namespace Glossodos.Messaging.Tests;

internal sealed record TestEvent(string Message) : IIntegrationEvent
{
    public static string EventType => "learner.test";

    public static int EventVersion => 2;
}

internal sealed class TestDbContext(DbContextOptions<TestDbContext> options) : DbContext(options)
{
    protected override void OnModelCreating(ModelBuilder modelBuilder) => modelBuilder.ApplyMessaging();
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

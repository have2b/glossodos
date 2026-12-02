using Glossodos.Messaging;

namespace Learner.Events;

/// <summary>Test event proving the outbox → NATS → consumer path. Schema: contracts/events/learner/ping.v1.json</summary>
public sealed record Ping(string Message) : IIntegrationEvent
{
    public static string EventType => "learner.ping";

    public static int EventVersion => 1;
}

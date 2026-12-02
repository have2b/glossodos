namespace Glossodos.Messaging;

/// <summary>
/// An event published to other services. <see cref="EventType"/> is <c>&lt;service&gt;.&lt;event&gt;</c>
/// (e.g. <c>learner.ping</c>); with <see cref="EventVersion"/> it forms the NATS subject
/// <c>glossodos.learner.ping.v1</c>. Its JSON schema lives in <c>backend/contracts/events</c>.
/// </summary>
public interface IIntegrationEvent
{
    static abstract string EventType { get; }

    static abstract int EventVersion { get; }
}

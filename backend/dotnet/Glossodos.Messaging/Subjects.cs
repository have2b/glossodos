namespace Glossodos.Messaging;

/// <summary>NATS naming conventions shared with the Rust <c>common::events</c> module.</summary>
public static class Subjects
{
    /// <summary><c>glossodos.&lt;service&gt;.&lt;event&gt;.v&lt;version&gt;</c></summary>
    public static string For(string eventType, int version) => $"glossodos.{eventType}.v{version}";

    /// <summary>One JetStream stream per producing service: <c>GLOSSODOS_LEARNER</c>.</summary>
    public static string StreamFor(string service) => $"GLOSSODOS_{service.ToUpperInvariant()}";

    /// <summary>All subjects of a producing service: <c>glossodos.learner.&gt;</c>.</summary>
    public static string AllFor(string service) => $"glossodos.{service}.>";

    /// <summary>
    /// Size cap of each producer stream (64 MiB; the oldest events go first). Hosted NATS (Synadia
    /// Cloud) rejects streams without one, and events are small, so this holds a long backlog.
    /// Must match <c>STREAM_MAX_BYTES</c> in Rust: both sides create the same stream.
    /// </summary>
    public const long StreamMaxBytes = 64L * 1024 * 1024;
}

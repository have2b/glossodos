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
}

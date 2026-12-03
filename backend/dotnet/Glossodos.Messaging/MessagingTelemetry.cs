using System.Diagnostics;

namespace Glossodos.Messaging;

/// <summary>Spans for publishing and consuming events (collected by ServiceDefaults via the <c>Glossodos.*</c> prefix).</summary>
public static class MessagingTelemetry
{
    public static readonly ActivitySource ActivitySource = new("Glossodos.Messaging");
}

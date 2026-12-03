using NATS.Client.Core;

namespace Glossodos.Messaging;

/// <summary>
/// NATS credentials-file support for hosted NATS (Synadia Cloud authenticates with a <c>.creds</c>
/// file, not a URL user/password). Locally Aspire's credentials travel in the connection string, so
/// <c>NATS_CREDS_FILE</c> stays unset and the options pass through unchanged.
/// </summary>
public static class NatsCredentials
{
    public const string FileVariable = "NATS_CREDS_FILE";

    /// <summary>For <c>builder.AddNatsClient("nats", configureOptions: NatsCredentials.Apply)</c>.</summary>
    public static NatsOpts Apply(NatsOpts opts) =>
        Environment.GetEnvironmentVariable(FileVariable) is { Length: > 0 } path
            ? opts with { AuthOpts = opts.AuthOpts with { CredsFile = path } }
            : opts;
}

using NATS.Client.Core;
using NATS.Client.JetStream;
using NATS.Client.JetStream.Models;

namespace Glossodos.Messaging;

/// <summary>Publishes a serialized envelope (an abstraction over JetStream, so the relay is testable).</summary>
public interface IEventPublisher
{
    Task EnsureStreamAsync(string service, CancellationToken ct);

    Task PublishAsync(string subject, Guid messageId, string payload, string? traceparent, CancellationToken ct);
}

public sealed class JetStreamPublisher(INatsJSContext js) : IEventPublisher
{
    public async Task EnsureStreamAsync(string service, CancellationToken ct)
    {
        await js.CreateOrUpdateStreamAsync(
            new StreamConfig(Subjects.StreamFor(service), [Subjects.AllFor(service)])
            {
                MaxBytes = Subjects.StreamMaxBytes,
            },
            ct);
    }

    public async Task PublishAsync(string subject, Guid messageId, string payload, string? traceparent, CancellationToken ct)
    {
        var headers = new NatsHeaders();
        if (traceparent is not null)
        {
            headers["traceparent"] = traceparent;
        }

        var ack = await js.PublishAsync(
            subject,
            System.Text.Encoding.UTF8.GetBytes(payload),
            opts: new NatsJSPubOpts { MsgId = messageId.ToString() },
            headers: headers,
            cancellationToken: ct);

        // A duplicate means JetStream already stored this message (we re-published after a crash
        // before marking it sent); that's success for the outbox. EnsureSuccess would throw.
        if (!ack.Duplicate)
        {
            ack.EnsureSuccess();
        }
    }
}

using System.Text.Json;
using System.Text.Json.Serialization;

namespace Glossodos.Messaging;

/// <summary>
/// The JSON wire format of every event: <c>{ id, type, version, occurredAt, userId, traceparent, data }</c>.
/// </summary>
public sealed record EventEnvelope(
    Guid Id,
    string Type,
    int Version,
    DateTimeOffset OccurredAt,
    Guid? UserId,
    string? Traceparent,
    JsonElement Data)
{
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    [JsonIgnore]
    public string Subject => Subjects.For(Type, Version);

    public static EventEnvelope Create<T>(T data, DateTimeOffset occurredAt, Guid? userId = null, string? traceparent = null)
        where T : IIntegrationEvent =>
        new(
            Guid.CreateVersion7(occurredAt),
            T.EventType,
            T.EventVersion,
            occurredAt,
            userId,
            traceparent,
            JsonSerializer.SerializeToElement(data, JsonOptions));

    public T DataAs<T>() => Data.Deserialize<T>(JsonOptions)
        ?? throw new JsonException($"Event {Id} ({Type}) has no data.");

    public string ToJson() => JsonSerializer.Serialize(this, JsonOptions);

    public static EventEnvelope FromJson(string json) => JsonSerializer.Deserialize<EventEnvelope>(json, JsonOptions)
        ?? throw new JsonException("Empty event envelope.");
}

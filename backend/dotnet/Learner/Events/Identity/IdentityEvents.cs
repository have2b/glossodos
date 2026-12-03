using Glossodos.Messaging;

namespace Learner.Events.Identity;

/// <summary>Consumed from identity. Schema: contracts/events/identity/user-registered.v1.json</summary>
public sealed record UserRegistered(
    Guid UserId,
    string DisplayName,
    string NativeLanguage,
    string UiLanguage,
    DateTimeOffset CreatedAt) : IIntegrationEvent
{
    public static string EventType => "identity.user-registered";

    public static int EventVersion => 1;
}

/// <summary>Consumed from identity. Schema: contracts/events/identity/account-deleted.v1.json</summary>
public sealed record AccountDeleted(Guid UserId) : IIntegrationEvent
{
    public static string EventType => "identity.account-deleted";

    public static int EventVersion => 1;
}

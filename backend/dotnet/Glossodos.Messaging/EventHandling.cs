using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Glossodos.Messaging;

/// <summary>
/// Handles one event type from another service. Runs in a scope whose <c>DbContext</c> is inside a
/// transaction that also records the event in the inbox, so the handler's changes and the "processed"
/// mark commit together. Use the scoped DbContext; <see cref="EventDispatcher{TDbContext}"/> saves it.
/// </summary>
public interface IEventHandler<in TEvent> where TEvent : IIntegrationEvent
{
    Task HandleAsync(TEvent data, EventEnvelope envelope, CancellationToken ct);
}

/// <summary>A durable consumer on one producer's stream and the handlers it dispatches to.</summary>
public sealed class EventSubscription
{
    internal delegate Task Invoker(IServiceProvider services, EventEnvelope envelope, CancellationToken ct);

    internal EventSubscription(string producer, string durable)
    {
        Producer = producer;
        Durable = durable;
    }

    /// <summary>The producing service, e.g. <c>identity</c> (stream <c>GLOSSODOS_IDENTITY</c>).</summary>
    public string Producer { get; }

    /// <summary>The durable consumer name, normally the consuming service, e.g. <c>learner</c>.</summary>
    public string Durable { get; }

    internal Dictionary<(string Type, int Version), Invoker> Handlers { get; } = [];
}

public enum DispatchResult
{
    Handled,
    /// <summary>Already in the inbox: a redelivery, skipped.</summary>
    Duplicate,
    /// <summary>No handler for this type and version.</summary>
    Ignored,
}

/// <summary>Runs the handler for an envelope inside a transaction with the inbox check.</summary>
public sealed class EventDispatcher<TDbContext>(IServiceScopeFactory scopes) where TDbContext : DbContext
{
    public async Task<DispatchResult> DispatchAsync(EventSubscription subscription, EventEnvelope envelope, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(subscription);
        ArgumentNullException.ThrowIfNull(envelope);

        if (!subscription.Handlers.TryGetValue((envelope.Type, envelope.Version), out var invoke))
        {
            return DispatchResult.Ignored;
        }

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<TDbContext>();

        // Aspire's Npgsql DbContext retries transient failures; a user transaction must run inside the strategy.
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            if (!await Inbox.TryMarkProcessedAsync(db, envelope.Id, envelope.Type, ct))
            {
                return DispatchResult.Duplicate;
            }

            await invoke(scope.ServiceProvider, envelope, ct);
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return DispatchResult.Handled;
        });
    }
}

/// <summary>Adds handlers to a subscription (see <c>AddEventConsumer</c>).</summary>
public sealed class EventConsumerBuilder
{
    private readonly IServiceCollection _services;

    internal EventConsumerBuilder(IServiceCollection services, EventSubscription subscription)
    {
        _services = services;
        Subscription = subscription;
    }

    public EventSubscription Subscription { get; }

    public EventConsumerBuilder Handle<TEvent, THandler>()
        where TEvent : IIntegrationEvent
        where THandler : class, IEventHandler<TEvent>
    {
        _services.AddScoped<THandler>();
        Subscription.Handlers[(TEvent.EventType, TEvent.EventVersion)] = (services, envelope, ct) =>
            services.GetRequiredService<THandler>().HandleAsync(envelope.DataAs<TEvent>(), envelope, ct);
        return this;
    }
}

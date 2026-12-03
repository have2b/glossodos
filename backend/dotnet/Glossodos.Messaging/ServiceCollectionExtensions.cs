using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace Glossodos.Messaging;

public static class ServiceCollectionExtensions
{
    /// <summary>
    /// Registers the outbox for <typeparamref name="TDbContext"/> and its relay to JetStream. Needs an
    /// <c>INatsJSContext</c> (e.g. <c>builder.AddNatsClient("nats"); builder.AddNatsJetStream();</c>).
    /// </summary>
    public static IServiceCollection AddMessaging<TDbContext>(this IServiceCollection services, string service)
        where TDbContext : DbContext
    {
        services.Configure<MessagingOptions>(o => o.Service = service);
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<Outbox>();
        services.TryAddSingleton<IEventPublisher, JetStreamPublisher>();
        services.AddHostedService<OutboxRelay<TDbContext>>();
        return services;
    }

    /// <summary>
    /// Consumes the stream of <paramref name="producer"/> with the durable consumer <paramref name="durable"/>
    /// (normally this service's name); add handlers with <see cref="EventConsumerBuilder.Handle{TEvent, THandler}"/>.
    /// Uses the inbox tables of <typeparamref name="TDbContext"/> (<c>ApplyMessaging</c>). Needs an <c>INatsJSContext</c>.
    /// </summary>
    public static EventConsumerBuilder AddEventConsumer<TDbContext>(this IServiceCollection services, string producer, string durable)
        where TDbContext : DbContext
    {
        var subscription = new EventSubscription(producer, durable);
        services.TryAddSingleton(TimeProvider.System);
        services.TryAddSingleton<EventDispatcher<TDbContext>>();
        // Not AddHostedService: it de-duplicates by type, and a service may consume several streams.
        services.AddSingleton<IHostedService>(sp => ActivatorUtilities.CreateInstance<EventConsumer<TDbContext>>(sp, subscription));
        return new EventConsumerBuilder(services, subscription);
    }
}

using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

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
}

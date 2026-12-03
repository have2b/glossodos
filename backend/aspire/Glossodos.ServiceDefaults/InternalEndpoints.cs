using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Microsoft.Extensions.Hosting;

/// <summary>
/// Service-to-service endpoints under <c>/internal</c>. The gateway never routes them, but deployed services
/// are reachable on their own URLs, so every call must carry <see cref="Header"/> with the shared
/// <c>Internal:Secret</c>. Callers add it with <see cref="InternalSecretHandler"/>.
/// </summary>
public static class InternalEndpoints
{
    public const string Header = "X-Glossodos-Internal";
    public const string SecretKey = "Internal:Secret";

    /// <summary>The <c>/internal</c> route group, closed to callers without the shared secret.</summary>
    public static RouteGroupBuilder MapInternalGroup(this IEndpointRouteBuilder app)
    {
        var secret = RequireSecret(app.ServiceProvider.GetRequiredService<IConfiguration>());
        return app.MapGroup("/internal")
            .AddEndpointFilter(new InternalOnly(secret))
            .ExcludeFromDescription();
    }

    /// <summary>Adds the shared secret to every request of a typed client (calls to other services' internal endpoints).</summary>
    public static IHttpClientBuilder AddInternalSecret(this IHttpClientBuilder client)
    {
        client.Services.AddTransient<InternalSecretHandler>();
        return client.AddHttpMessageHandler<InternalSecretHandler>();
    }

    internal static string RequireSecret(IConfiguration configuration)
    {
        var secret = configuration[SecretKey];
        return string.IsNullOrEmpty(secret)
            ? throw new InvalidOperationException($"{SecretKey} (shared by services that call each other's /internal endpoints) is required.")
            : secret;
    }

    private sealed class InternalOnly(string secret) : IEndpointFilter
    {
        private readonly byte[] expected = Encoding.UTF8.GetBytes(secret);

        public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
        {
            var sent = Encoding.UTF8.GetBytes(context.HttpContext.Request.Headers[Header].ToString());
            return CryptographicOperations.FixedTimeEquals(sent, expected)
                ? next(context)
                : ValueTask.FromResult<object?>(Results.StatusCode(StatusCodes.Status403Forbidden));
        }
    }
}

/// <summary>Sends <see cref="InternalEndpoints.Header"/> with the configured shared secret.</summary>
public sealed class InternalSecretHandler(IConfiguration configuration) : DelegatingHandler
{
    private readonly string secret = InternalEndpoints.RequireSecret(configuration);

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        request.Headers.Remove(InternalEndpoints.Header);
        request.Headers.Add(InternalEndpoints.Header, secret);
        return base.SendAsync(request, cancellationToken);
    }
}

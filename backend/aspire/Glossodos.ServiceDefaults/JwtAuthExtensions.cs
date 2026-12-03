using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Microsoft.Extensions.Hosting;

public static class JwtAuthExtensions
{
    /// <summary>Audience of every access token identity issues.</summary>
    public const string DefaultAudience = "glossodos-api";

    /// <summary>
    /// Validates identity's access tokens (forwarded by the gateway as <c>Authorization: Bearer</c>).
    /// Reads <c>Auth:Issuer</c> (identity's base URL; its discovery document gives the JWKS and the exact
    /// issuer) and optionally <c>Auth:Audience</c>. Claims keep their JWT names: <c>sub</c>, <c>name</c>, <c>locale</c>.
    /// </summary>
    public static TBuilder AddJwtAuthentication<TBuilder>(this TBuilder builder) where TBuilder : IHostApplicationBuilder
    {
        var issuer = builder.Configuration["Auth:Issuer"]
            ?? throw new InvalidOperationException("Auth:Issuer (identity's base URL) is required.");
        var audience = builder.Configuration["Auth:Audience"] ?? DefaultAudience;

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(o =>
            {
                o.Authority = issuer;
                o.Audience = audience;
                // Locally identity is plain HTTP behind Aspire; deployed, it's HTTPS.
                o.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
                o.MapInboundClaims = false;
                o.TokenValidationParameters.NameClaimType = "name";
            });

        // Fetch the discovery document and keys through HttpClientFactory (telemetry, resilience).
        builder.Services.AddHttpClient(nameof(JwtAuthExtensions));
        builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<IHttpClientFactory>((o, factory) => o.Backchannel = factory.CreateClient(nameof(JwtAuthExtensions)));

        builder.Services.AddAuthorization();
        return builder;
    }
}

using System.Security.Cryptography;
using Glossodos.Identity.Data;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Glossodos.Identity.Auth;

public static class OpenIddictSetup
{
    public const string GatewayClientId = "gateway";

    public static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(30);

    /// <summary>
    /// Token server (token + revocation endpoints, JWKS) and validation of our own access tokens for the
    /// bearer endpoints (/me, passkey registration, ...).
    /// </summary>
    public static IServiceCollection AddTokenServer(this IServiceCollection services, IdentitySettings settings, IHostEnvironment environment)
    {
        services.AddOpenIddict()
            .AddCore(o => o.UseEntityFrameworkCore().UseDbContext<IdentityDb>())
            .AddServer(o =>
            {
                o.SetIssuer(new Uri(settings.Issuer));
                o.SetTokenEndpointUris("connect/token")
                    .SetRevocationEndpointUris("connect/revoke");

                o.AllowPasswordFlow()
                    .AllowRefreshTokenFlow()
                    .AllowCustomFlow(TokenEndpoint.PasskeyGrantType);
                o.RegisterScopes(Scopes.OfflineAccess);

                o.SetAccessTokenLifetime(settings.AccessTokenLifetime)
                    .SetRefreshTokenLifetime(RefreshTokenLifetime);
                // Short opaque handles instead of ~1.5 KB encrypted tokens: the gateway keeps them in a cookie.
                o.UseReferenceRefreshTokens();
                // Services (.NET and Rust) validate access tokens with the JWKS alone, so they're signed, not encrypted.
                o.DisableAccessTokenEncryption();

                AddKeys(o, settings, environment);

                o.UseAspNetCore()
                    .EnableTokenEndpointPassthrough()
                    // TLS ends at the platform's edge (Render) or isn't used locally; the issuer is set explicitly.
                    .DisableTransportSecurityRequirement();
            })
            .AddValidation(o =>
            {
                o.UseLocalServer();
                o.UseAspNetCore();
            });

        return services;
    }

    private static void AddKeys(OpenIddictServerBuilder o, IdentitySettings settings, IHostEnvironment environment)
    {
        if (settings.SigningKeyFile is { Length: > 0 } signing && settings.EncryptionKeyFile is { Length: > 0 } encryption)
        {
            o.AddSigningKey(LoadRsaKey(signing));
            o.AddEncryptionKey(LoadRsaKey(encryption));
        }
        else if (environment.IsDevelopment())
        {
            // Self-signed certificates kept in the user's certificate store, so tokens survive restarts.
            o.AddDevelopmentSigningCertificate().AddDevelopmentEncryptionCertificate();
        }
        else
        {
            throw new InvalidOperationException(
                "Identity:SigningKeyFile and Identity:EncryptionKeyFile (RSA private keys in PEM) are required outside Development.");
        }
    }

    /// <summary>An RSA private key from a PEM file, with a key id derived from the public key (stable across restarts).</summary>
    internal static RsaSecurityKey LoadRsaKey(string path)
    {
        var rsa = RSA.Create();
        rsa.ImportFromPem(File.ReadAllText(path));
        var thumbprint = SHA256.HashData(rsa.ExportSubjectPublicKeyInfo());
        return new RsaSecurityKey(rsa) { KeyId = Base64UrlEncoder.Encode(thumbprint[..12]) };
    }

    /// <summary>Creates or updates the gateway client (its secret may change between deploys).</summary>
    public static async Task SeedClientsAsync(IServiceProvider services, IdentitySettings settings, CancellationToken ct)
    {
        await using var scope = services.CreateAsyncScope();
        var manager = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();

        var descriptor = new OpenIddictApplicationDescriptor
        {
            ClientId = GatewayClientId,
            ClientSecret = settings.GatewayClientSecret,
            ClientType = ClientTypes.Confidential,
            DisplayName = "Glossodos gateway",
            Permissions =
            {
                Permissions.Endpoints.Token,
                Permissions.Endpoints.Revocation,
                Permissions.GrantTypes.Password,
                Permissions.GrantTypes.RefreshToken,
                Permissions.Prefixes.GrantType + TokenEndpoint.PasskeyGrantType,
                Permissions.Prefixes.Scope + Scopes.OfflineAccess,
            },
        };

        var existing = await manager.FindByClientIdAsync(GatewayClientId, ct);
        if (existing is null)
        {
            await manager.CreateAsync(descriptor, ct);
        }
        else
        {
            await manager.UpdateAsync(existing, descriptor, ct);
        }
    }
}

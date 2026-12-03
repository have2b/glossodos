namespace Glossodos.Identity;

/// <summary>The <c>Identity</c> configuration section.</summary>
public sealed class IdentitySettings
{
    public const string Section = "Identity";

    /// <summary>Issuer of the tokens (<c>iss</c>); this service's own base URL, where services find the JWKS.</summary>
    public required string Issuer { get; set; }

    /// <summary>
    /// The origin the browser shows (<c>http://localhost:3000</c>, <c>https://glossodos.onrender.com</c>):
    /// the passkey relying party and the base of links in emails.
    /// </summary>
    public required string PublicOrigin { get; set; }

    /// <summary>
    /// Secret of the <c>gateway</c> OpenIddict client. The gateway also sends it as
    /// <see cref="GatewayOnly.Header"/> on anonymous calls, so only it can reach them.
    /// </summary>
    public required string GatewayClientSecret { get; set; }

    /// <summary>Lifetime of access tokens (default 15 minutes). The gateway refreshes them before they expire.</summary>
    public TimeSpan AccessTokenLifetime { get; set; } = TimeSpan.FromMinutes(15);

    /// <summary>PEM files with the RSA keys that sign and encrypt tokens. Required outside Development.</summary>
    public string? SigningKeyFile { get; set; }

    public string? EncryptionKeyFile { get; set; }
}

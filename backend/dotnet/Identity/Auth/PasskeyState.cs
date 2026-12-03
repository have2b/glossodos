using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace Glossodos.Identity.Auth;

/// <summary>
/// Protects the passkey ceremony state between the options call and the completion call. ASP.NET's
/// SignInManager keeps it in a cookie, which can't work here (the gateway calls the token endpoint
/// server-to-server), so the browser carries it as an opaque, encrypted, 5-minute value instead.
/// </summary>
public sealed class PasskeyState(IDataProtectionProvider provider)
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(5);

    private readonly ITimeLimitedDataProtector _protector =
        provider.CreateProtector("Glossodos.Identity.PasskeyState").ToTimeLimitedDataProtector();

    public string Protect(string? state, string purpose) => _protector.Protect($"{purpose}:{state}", Lifetime);

    /// <summary>The state, or null if it was tampered with, expired, or made for another purpose.</summary>
    public string? Unprotect(string? protectedState, string purpose)
    {
        if (string.IsNullOrEmpty(protectedState))
        {
            return null;
        }

        try
        {
            var value = _protector.Unprotect(protectedState);
            var prefix = purpose + ":";
            return value.StartsWith(prefix, StringComparison.Ordinal) ? value[prefix.Length..] : null;
        }
        catch (CryptographicException)
        {
            return null;
        }
    }

    public const string Registration = "register";
    public const string Login = "login";
}

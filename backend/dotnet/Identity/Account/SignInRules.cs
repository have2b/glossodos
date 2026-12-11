using System.Globalization;
using System.Security.Claims;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Glossodos.Identity.Account;

/// <summary>Which sign-in method may go, and whether the user signed in recently enough for a sensitive change.</summary>
public static class SignInRules
{
    /// <summary>Deleting the account, or removing or adding a way in, needs a sign-in at most this old.</summary>
    public static readonly TimeSpan RecentSignIn = TimeSpan.FromMinutes(5);

    /// <summary>A method may go only if another one is left.</summary>
    public static bool CanRemovePassword(bool hasPassword, int passkeys) => hasPassword && passkeys > 0;

    /// <summary>A method may go only if another one is left.</summary>
    public static bool CanRemovePasskey(bool hasPassword, int passkeys) => passkeys > 0 && (hasPassword || passkeys > 1);

    /// <summary>
    /// The <c>auth_time</c> claim (Unix seconds) is when the user last proved who they are: a password or
    /// passkey grant. Refreshing the session keeps it, so a long session is not "recent".
    /// </summary>
    public static bool SignedInRecently(ClaimsPrincipal principal, DateTimeOffset now) =>
        AuthTime(principal) is { } at && now - at <= RecentSignIn && at - now <= TimeSpan.FromMinutes(1);

    public static DateTimeOffset? AuthTime(ClaimsPrincipal principal) =>
        long.TryParse(principal.GetClaim(Claims.AuthenticationTime), NumberStyles.Integer, CultureInfo.InvariantCulture, out var seconds)
            ? DateTimeOffset.FromUnixTimeSeconds(seconds)
            : null;
}

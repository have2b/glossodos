using System.Globalization;
using System.Security.Claims;
using Glossodos.Identity.Data;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Glossodos.Identity.Auth;

/// <summary>
/// <c>POST /connect/token</c> after OpenIddict has validated the request and authenticated the client
/// (only the gateway). Grants: password, refresh_token, and <see cref="PasskeyGrantType"/>.
/// Failures are <c>invalid_grant</c> with an <see cref="ErrorCodes"/> value as <c>error_description</c>
/// (<c>locked-out:&lt;seconds&gt;</c> when locked out), which the gateway turns into problem details.
/// </summary>
public static class TokenEndpoint
{
    public const string PasskeyGrantType = "urn:glossodos:grant-type:passkey";

    /// <summary>The audience of every access token; services validate it.</summary>
    public const string ApiResource = "glossodos-api";

    public static async Task<IResult> HandleAsync(
        HttpContext http,
        UserManager<AppUser> users,
        SignInManager<AppUser> signIn,
        IPasskeyHandler<AppUser> passkeys,
        PasskeyState passkeyState,
        TimeProvider time)
    {
        var request = http.GetOpenIddictServerRequest()
            ?? throw new InvalidOperationException("The OpenID Connect request can't be retrieved.");

        AppUser? user;
        IEnumerable<string> scopes = request.GetScopes();
        // When the user proved who they are: now for a password or passkey, kept on refresh.
        var authTime = time.GetUtcNow();

        if (request.IsPasswordGrantType())
        {
            user = await users.FindByEmailAsync(request.Username ?? "");
            if (user is null)
            {
                return Reject(ErrorCodes.InvalidCredentials);
            }

            var result = await signIn.CheckPasswordSignInAsync(user, request.Password ?? "", lockoutOnFailure: true);
            if (result.IsLockedOut)
            {
                return RejectLockedOut(user, time);
            }

            if (result.IsNotAllowed)
            {
                return Reject(ErrorCodes.NotAllowed);
            }

            if (!result.Succeeded)
            {
                return Reject(ErrorCodes.InvalidCredentials);
            }
        }
        else if (request.IsRefreshTokenGrantType())
        {
            // OpenIddict already checked the refresh token; make sure the account still may sign in.
            var stored = await http.AuthenticateAsync(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
            var subject = stored.Principal?.GetClaim(Claims.Subject);
            user = subject is null ? null : await users.FindByIdAsync(subject);
            if (user is null || !await signIn.CanSignInAsync(user) || await users.IsLockedOutAsync(user))
            {
                return Reject(ErrorCodes.SessionEnded);
            }

            scopes = stored.Principal!.GetScopes();
            // Sessions from before auth_time existed count as old.
            authTime = Account.SignInRules.AuthTime(stored.Principal!) ?? DateTimeOffset.UnixEpoch;
        }
        else if (request.GrantType == PasskeyGrantType)
        {
            var state = passkeyState.Unprotect((string?)request["state"], PasskeyState.Login);
            var credential = (string?)request["credential"];
            if (state is null || string.IsNullOrEmpty(credential))
            {
                return Reject(ErrorCodes.PasskeyStateExpired);
            }

            var result = await passkeys.PerformAssertionAsync(new PasskeyAssertionContext
            {
                CredentialJson = credential,
                AssertionState = state,
                HttpContext = http,
            });
            if (!result.Succeeded)
            {
                return Reject(ErrorCodes.InvalidPasskey);
            }

            user = result.User;
            if (await users.IsLockedOutAsync(user))
            {
                return RejectLockedOut(user, time);
            }

            if (!await signIn.CanSignInAsync(user))
            {
                return Reject(ErrorCodes.NotAllowed);
            }

            // Stores the new signature counter and last-used time.
            await users.AddOrUpdatePasskeyAsync(user, result.Passkey);
        }
        else
        {
            return Results.Forbid(
                Properties(Errors.UnsupportedGrantType, "The grant type is not supported."),
                [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);
        }

        return Results.SignIn(CreatePrincipal(user, scopes, authTime), authenticationScheme: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
    }

    /// <summary>The claims of the access token: id, name, email, UI locale and when the user signed in.</summary>
    internal static ClaimsPrincipal CreatePrincipal(AppUser user, IEnumerable<string> scopes, DateTimeOffset authTime)
    {
        var identity = new ClaimsIdentity(TokenValidationParameters.DefaultAuthenticationType, Claims.Name, Claims.Role);
        identity.SetClaim(Claims.Subject, user.Id.ToString())
            .SetClaim(Claims.Name, user.DisplayName)
            .SetClaim(Claims.Email, user.Email)
            .SetClaim(Claims.Locale, user.UiLanguage);
        // A JSON number, as OpenID Connect defines auth_time.
        identity.AddClaim(new Claim(
            Claims.AuthenticationTime, authTime.ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture), ClaimValueTypes.Integer64));
        identity.SetScopes(scopes);
        identity.SetResources(ApiResource);
        identity.SetDestinations(_ => [Destinations.AccessToken]);
        return new ClaimsPrincipal(identity);
    }

    private static IResult RejectLockedOut(AppUser user, TimeProvider time)
    {
        var seconds = user.LockoutEnd is { } end ? Math.Max(0, (int)Math.Ceiling((end - time.GetUtcNow()).TotalSeconds)) : 0;
        return Reject($"{ErrorCodes.LockedOut}:{seconds.ToString(CultureInfo.InvariantCulture)}");
    }

    private static IResult Reject(string code) =>
        Results.Forbid(Properties(Errors.InvalidGrant, code), [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]);

    private static AuthenticationProperties Properties(string error, string description) =>
        new(new Dictionary<string, string?>
        {
            [OpenIddictServerAspNetCoreConstants.Properties.Error] = error,
            [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = description,
        });
}

using System.Security.Claims;
using System.Text.Json;
using Glossodos.Identity.Account;
using Glossodos.Identity.Data;
using Microsoft.AspNetCore.Identity;

namespace Glossodos.Identity.Auth;

/// <summary>WebAuthn options plus the protected ceremony state the browser sends back.</summary>
public sealed record PasskeyOptionsResponse(JsonElement Options, string State);

public sealed record PasskeyRegisterRequest(JsonElement Credential, string State, string? Name);

public static class PasskeyEndpoints
{
    public static IEndpointRouteBuilder MapPasskeyEndpoints(this IEndpointRouteBuilder app)
    {
        var signedIn = app.MapGroup("/passkey/register").RequireAuthorization();
        signedIn.MapPost("/options", RegisterOptionsAsync);
        signedIn.MapPost("", RegisterAsync);

        // Completing a passkey sign-in is the token endpoint's custom grant (see TokenEndpoint).
        app.MapPost("/passkey/login/options", LoginOptionsAsync).AddEndpointFilter<GatewayOnly>();
        return app;
    }

    private static async Task<IResult> RegisterOptionsAsync(
        ClaimsPrincipal principal, HttpContext http, UserManager<AppUser> users, IPasskeyHandler<AppUser> passkeys, PasskeyState state)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        var options = await passkeys.MakeCreationOptionsAsync(
            new PasskeyUserEntity { Id = user.Id.ToString(), Name = user.Email ?? user.Id.ToString(), DisplayName = user.DisplayName },
            http);
        return Results.Ok(new PasskeyOptionsResponse(
            JsonDocument.Parse(options.CreationOptionsJson).RootElement,
            state.Protect(options.AttestationState, PasskeyState.Registration)));
    }

    private static async Task<IResult> RegisterAsync(
        PasskeyRegisterRequest request, ClaimsPrincipal principal, HttpContext http, UserManager<AppUser> users,
        IPasskeyHandler<AppUser> passkeys, PasskeyState state)
    {
        if (await AccountEndpoints.CurrentUserAsync(principal, users) is not { } user)
        {
            return Results.Unauthorized();
        }

        var attestationState = state.Unprotect(request.State, PasskeyState.Registration);
        if (attestationState is null)
        {
            return Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.PasskeyStateExpired);
        }

        var result = await passkeys.PerformAttestationAsync(new PasskeyAttestationContext
        {
            CredentialJson = request.Credential.GetRawText(),
            AttestationState = attestationState,
            HttpContext = http,
        });
        if (!result.Succeeded || result.UserEntity.Id != user.Id.ToString())
        {
            return Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidPasskey, result.Failure?.Message);
        }

        var passkey = result.Passkey;
        if (!string.IsNullOrWhiteSpace(request.Name))
        {
            passkey.Name = request.Name.Trim();
        }

        var saved = await users.AddOrUpdatePasskeyAsync(user, passkey);
        return saved.Succeeded
            ? Results.NoContent()
            : Problems.Status(StatusCodes.Status400BadRequest, ErrorCodes.InvalidPasskey);
    }

    private static async Task<IResult> LoginOptionsAsync(HttpContext http, IPasskeyHandler<AppUser> passkeys, PasskeyState state)
    {
        // No user: discoverable credentials, the authenticator offers the passkeys it has for this site.
        var options = await passkeys.MakeRequestOptionsAsync(null, http);
        return Results.Ok(new PasskeyOptionsResponse(
            JsonDocument.Parse(options.RequestOptionsJson).RootElement,
            state.Protect(options.AssertionState, PasskeyState.Login)));
    }
}

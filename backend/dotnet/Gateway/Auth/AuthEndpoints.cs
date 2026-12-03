using System.Globalization;
using System.Text.Json;

namespace Gateway.Auth;

public sealed record LoginRequest(string Email, string Password, bool Remember = true);

public sealed record RegisterRequest(string Email, string Password, string DisplayName, string? UiLanguage, string? NativeLanguage);

public sealed record PasskeyLoginRequest(JsonElement Credential, string State, bool Remember = true);

/// <summary>
/// The BFF part of <c>/api/auth</c>: the endpoints that create or end the session cookie. The rest of
/// <c>/api/auth/**</c> (me, methods, passkey registration, password reset) is proxied to identity.
/// </summary>
public static class AuthEndpoints
{
    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var auth = app.MapGroup("/api/auth").WithTags("Auth");
        auth.MapPost("/login", LoginAsync).RequireRateLimiting(RateLimits.Auth);
        auth.MapPost("/register", RegisterAsync).RequireRateLimiting(RateLimits.Auth);
        auth.MapPost("/passkey/login", PasskeyLoginAsync).RequireRateLimiting(RateLimits.Auth);
        auth.MapPost("/logout", LogoutAsync);
        auth.MapDelete("/account", DeleteAccountAsync).RequireAuthorization();
        return app;
    }

    private static async Task<IResult> LoginAsync(LoginRequest request, HttpContext http, IdentityClient identity, CancellationToken ct)
    {
        var result = await identity.PasswordAsync(request.Email, request.Password, ct);
        return await CompleteSignInAsync(http, identity, result, request.Remember, StatusCodes.Status200OK, ct);
    }

    private static async Task<IResult> RegisterAsync(RegisterRequest request, HttpContext http, IdentityClient identity, CancellationToken ct)
    {
        using (var created = await identity.RegisterAsync(request, ct))
        {
            if (!created.IsSuccessStatusCode)
            {
                return await PassThroughAsync(created, ct);
            }
        }

        var result = await identity.PasswordAsync(request.Email, request.Password, ct);
        return await CompleteSignInAsync(http, identity, result, remember: true, StatusCodes.Status201Created, ct);
    }

    private static async Task<IResult> PasskeyLoginAsync(PasskeyLoginRequest request, HttpContext http, IdentityClient identity, CancellationToken ct)
    {
        var result = await identity.PasskeyAsync(request.Credential.GetRawText(), request.State, ct);
        return await CompleteSignInAsync(http, identity, result, request.Remember, StatusCodes.Status200OK, ct);
    }

    private static async Task<IResult> LogoutAsync(HttpContext http, IdentityClient identity, CancellationToken ct)
    {
        if (await Session.RefreshTokenAsync(http) is { } refreshToken)
        {
            await identity.RevokeAsync(refreshToken, ct);
        }

        await Session.SignOutAsync(http);
        return Results.NoContent();
    }

    private static async Task<IResult> DeleteAccountAsync(HttpContext http, IdentityClient identity, CancellationToken ct)
    {
        var accessToken = await Session.AccessTokenAsync(http);
        if (accessToken is null)
        {
            return Results.Unauthorized();
        }

        using var response = await identity.DeleteAccountAsync(accessToken, ct);
        if (!response.IsSuccessStatusCode)
        {
            return await PassThroughAsync(response, ct);
        }

        await Session.SignOutAsync(http);
        return Results.NoContent();
    }

    /// <summary>Sets the cookie and answers with the user, or maps the grant error to problem details.</summary>
    private static async Task<IResult> CompleteSignInAsync(
        HttpContext http, IdentityClient identity, IdentityClient.OneOf result, bool remember, int status, CancellationToken ct)
    {
        if (result.Error is { } error)
        {
            return TokenFailed(http, error);
        }

        var tokens = result.Tokens!;
        var user = await identity.MeAsync(tokens.AccessToken, ct)
            ?? throw new InvalidOperationException("Identity issued tokens but /me failed.");
        await Session.SignInAsync(http, user, tokens, remember);
        return Results.Json(user, statusCode: status);
    }

    internal static IResult TokenFailed(HttpContext http, TokenError error)
    {
        var extensions = new Dictionary<string, object?> { ["code"] = error.Code };
        switch (error.Code)
        {
            case "locked-out":
                var seconds = error.RetryAfterSeconds ?? 0;
                http.Response.Headers.RetryAfter = seconds.ToString(CultureInfo.InvariantCulture);
                extensions["retryAfter"] = seconds;
                return Results.Problem(statusCode: StatusCodes.Status403Forbidden, extensions: extensions);
            case "not-allowed":
                return Results.Problem(statusCode: StatusCodes.Status403Forbidden, extensions: extensions);
            case "session-ended":
                return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, extensions: extensions);
            default:
                // invalid-credentials, invalid-passkey, passkey-state-expired: a 400, not a 401, so the
                // frontend doesn't take a wrong password for an expired session.
                return Results.Problem(statusCode: StatusCodes.Status400BadRequest, extensions: extensions);
        }
    }

    /// <summary>Identity's status and body, unchanged (problem details for validation errors, 409 email-taken).</summary>
    private static async Task<IResult> PassThroughAsync(HttpResponseMessage response, CancellationToken ct)
    {
        var body = await response.Content.ReadAsStringAsync(ct);
        var contentType = response.Content.Headers.ContentType?.ToString() ?? "application/problem+json";
        return Results.Content(body, contentType, statusCode: (int)response.StatusCode);
    }
}

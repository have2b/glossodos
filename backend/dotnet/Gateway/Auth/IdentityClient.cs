using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace Gateway.Auth;

/// <summary>The <c>Auth</c> configuration section.</summary>
public sealed class AuthSettings
{
    public const string Section = "Auth";

    /// <summary>Secret of the OpenIddict <c>gateway</c> client; also sent as identity's gateway-only header.</summary>
    public required string GatewayClientSecret { get; set; }
}

/// <summary>Tokens from identity's token endpoint.</summary>
public sealed record TokenSet(string AccessToken, string RefreshToken, DateTimeOffset ExpiresAt);

/// <summary>
/// A failed grant. <see cref="Code"/> is identity's error code (<c>invalid-credentials</c>, <c>locked-out</c>, ...);
/// <see cref="RetryAfterSeconds"/> is set for <c>locked-out</c>.
/// </summary>
public sealed record TokenError(string Code, int? RetryAfterSeconds);

/// <summary>Identity's <c>GET /me</c>.</summary>
public sealed record MeResponse(Guid Id, string Name, string Email, string UiLanguage, string NativeLanguage);

/// <summary>
/// Server-to-server calls to the identity service: OpenIddict's token and revocation endpoints as the
/// confidential <c>gateway</c> client, plus the endpoints the BFF wraps.
/// </summary>
public sealed class IdentityClient(HttpClient http, IOptions<AuthSettings> settings, TimeProvider time)
{
    public const string GatewayHeader = "X-Glossodos-Gateway";
    private const string ClientId = "gateway";
    private const string PasskeyGrantType = "urn:glossodos:grant-type:passkey";

    public Task<OneOf> PasswordAsync(string email, string password, CancellationToken ct) =>
        TokenAsync(new()
        {
            ["grant_type"] = "password",
            ["username"] = email,
            ["password"] = password,
            ["scope"] = "offline_access",
        }, ct);

    public Task<OneOf> PasskeyAsync(string credentialJson, string state, CancellationToken ct) =>
        TokenAsync(new()
        {
            ["grant_type"] = PasskeyGrantType,
            ["credential"] = credentialJson,
            ["state"] = state,
            ["scope"] = "offline_access",
        }, ct);

    public Task<OneOf> RefreshAsync(string refreshToken, CancellationToken ct) =>
        TokenAsync(new()
        {
            ["grant_type"] = "refresh_token",
            ["refresh_token"] = refreshToken,
        }, ct);

    /// <summary>Best effort: a failed revocation only means the refresh token lives until it expires.</summary>
    public async Task RevokeAsync(string refreshToken, CancellationToken ct)
    {
        using var content = new FormUrlEncodedContent(WithClient(new()
        {
            ["token"] = refreshToken,
            ["token_type_hint"] = "refresh_token",
        }));
        using var response = await http.PostAsync("connect/revoke", content, ct);
    }

    /// <summary>Forwards a registration; the response (201 with the user, or problem details) goes back as is.</summary>
    public Task<HttpResponseMessage> RegisterAsync(object body, CancellationToken ct)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "register") { Content = JsonContent.Create(body) };
        request.Headers.Add(GatewayHeader, settings.Value.GatewayClientSecret);
        return http.SendAsync(request, ct);
    }

    public async Task<MeResponse?> MeAsync(string accessToken, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await http.SendAsync(request, ct);
        return response.IsSuccessStatusCode ? await response.Content.ReadFromJsonAsync<MeResponse>(ct) : null;
    }

    public Task<HttpResponseMessage> DeleteAccountAsync(string accessToken, CancellationToken ct)
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, "account");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return http.SendAsync(request, ct);
    }

    private async Task<OneOf> TokenAsync(Dictionary<string, string> form, CancellationToken ct)
    {
        using var content = new FormUrlEncodedContent(WithClient(form));
        using var response = await http.PostAsync("connect/token", content, ct);
        var body = await response.Content.ReadFromJsonAsync<TokenResponse>(ct)
            ?? throw new HttpRequestException("Empty token response from identity.");

        if (response.IsSuccessStatusCode && body.AccessToken is { } access && body.RefreshToken is { } refresh)
        {
            return new OneOf(new TokenSet(access, refresh, time.GetUtcNow().AddSeconds(body.ExpiresIn ?? 0)), null);
        }

        if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Forbidden && body.Error is not null)
        {
            return new OneOf(null, ParseError(body.ErrorDescription));
        }

        throw new HttpRequestException($"Identity's token endpoint answered {(int)response.StatusCode} ({body.Error}).");
    }

    /// <summary><c>code</c> or <c>code:seconds</c> (see identity's TokenEndpoint).</summary>
    internal static TokenError ParseError(string? description)
    {
        if (string.IsNullOrEmpty(description))
        {
            return new TokenError("invalid-grant", null);
        }

        var parts = description.Split(':', 2);
        int? seconds = parts.Length == 2 && int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var s) ? s : null;
        return new TokenError(parts[0], seconds);
    }

    private Dictionary<string, string> WithClient(Dictionary<string, string> form)
    {
        form["client_id"] = ClientId;
        form["client_secret"] = settings.Value.GatewayClientSecret;
        return form;
    }

    /// <summary>Either tokens or an error.</summary>
    public sealed record OneOf(TokenSet? Tokens, TokenError? Error);

    private sealed record TokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken,
        [property: JsonPropertyName("refresh_token")] string? RefreshToken,
        [property: JsonPropertyName("expires_in")] int? ExpiresIn,
        [property: JsonPropertyName("error")] string? Error,
        [property: JsonPropertyName("error_description")] string? ErrorDescription);
}

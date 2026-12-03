using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Gateway.Auth;

/// <summary>
/// The browser session: an encrypted HttpOnly cookie holding identity's tokens. The browser never sees a
/// token; the gateway refreshes the access token when it is about to expire and forwards it to services.
/// </summary>
public static class Session
{
    public const string CookieName = "__Host-glossodos";

    private const string AccessToken = "access_token";
    private const string RefreshToken = "refresh_token";
    private const string ExpiresAt = "expires_at";

    /// <summary>Refresh when the access token has less than this left.</summary>
    internal static readonly TimeSpan RefreshMargin = TimeSpan.FromMinutes(1);

    /// <summary>How long a "keep me signed in" session lasts without use (the refresh token's lifetime).</summary>
    private static readonly TimeSpan Lifetime = TimeSpan.FromDays(30);

    public static AuthenticationBuilder AddSessionCookie(this IServiceCollection services) =>
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(o =>
            {
                o.Cookie.Name = CookieName;
                o.Cookie.HttpOnly = true;
                // __Host- requires Secure and Path=/ without Domain. Browsers treat http://localhost as secure.
                o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                o.Cookie.SameSite = SameSiteMode.Lax;
                o.Cookie.Path = "/";
                o.ExpireTimeSpan = Lifetime;
                o.SlidingExpiration = true;
                // An API: answer with status codes, never redirect to a login page.
                o.Events.OnRedirectToLogin = ctx => SetStatus(ctx.Response, StatusCodes.Status401Unauthorized);
                o.Events.OnRedirectToAccessDenied = ctx => SetStatus(ctx.Response, StatusCodes.Status403Forbidden);
                o.Events.OnValidatePrincipal = RefreshIfNeededAsync;
            });

    private static Task SetStatus(HttpResponse response, int status)
    {
        response.StatusCode = status;
        return Task.CompletedTask;
    }

    public static async Task SignInAsync(HttpContext http, MeResponse user, TokenSet tokens, bool remember)
    {
        var identity = new ClaimsIdentity(
            [new Claim("sub", user.Id.ToString()), new Claim("name", user.Name)],
            CookieAuthenticationDefaults.AuthenticationScheme,
            "name",
            "role");
        var properties = new AuthenticationProperties { IsPersistent = remember };
        Store(properties, tokens);
        await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity), properties);
    }

    public static Task SignOutAsync(HttpContext http) =>
        http.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

    /// <summary>The current access token (already refreshed by <see cref="RefreshIfNeededAsync"/>), or null.</summary>
    public static async Task<string?> AccessTokenAsync(HttpContext http)
    {
        var result = await http.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return result.Succeeded ? result.Properties?.GetTokenValue(AccessToken) : null;
    }

    public static async Task<string?> RefreshTokenAsync(HttpContext http)
    {
        var result = await http.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return result.Succeeded ? result.Properties?.GetTokenValue(RefreshToken) : null;
    }

    private static void Store(AuthenticationProperties properties, TokenSet tokens) =>
        properties.StoreTokens(
        [
            new AuthenticationToken { Name = AccessToken, Value = tokens.AccessToken },
            new AuthenticationToken { Name = RefreshToken, Value = tokens.RefreshToken },
            new AuthenticationToken { Name = ExpiresAt, Value = tokens.ExpiresAt.ToString("o", CultureInfo.InvariantCulture) },
        ]);

    /// <summary>
    /// Runs whenever the cookie is read. Refreshes the tokens when the access token is about to expire
    /// and re-issues the cookie; if the refresh token no longer works, the session ends (401).
    /// Concurrent requests may refresh at the same time; OpenIddict's reuse leeway lets that succeed.
    /// </summary>
    internal static async Task RefreshIfNeededAsync(CookieValidatePrincipalContext ctx)
    {
        var services = ctx.HttpContext.RequestServices;
        var time = services.GetRequiredService<TimeProvider>();
        var expiresAt = ctx.Properties.GetTokenValue(ExpiresAt);
        if (DateTimeOffset.TryParse(expiresAt, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var expiry)
            && expiry - time.GetUtcNow() > RefreshMargin)
        {
            return;
        }

        var refreshToken = ctx.Properties.GetTokenValue(RefreshToken);
        IdentityClient.OneOf? result = null;
        if (refreshToken is not null)
        {
            try
            {
                result = await services.GetRequiredService<IdentityClient>().RefreshAsync(refreshToken, ctx.HttpContext.RequestAborted);
            }
            catch (HttpRequestException ex)
            {
                // Identity unreachable: keep the session, the service will reject the stale token for now.
                services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(Session))
                    .LogWarning(ex, "Refreshing the session failed; identity is unreachable");
                return;
            }
        }

        if (result?.Tokens is not { } tokens)
        {
            ctx.RejectPrincipal();
            await SignOutAsync(ctx.HttpContext);
            return;
        }

        Store(ctx.Properties, tokens);
        ctx.ShouldRenew = true;
    }
}

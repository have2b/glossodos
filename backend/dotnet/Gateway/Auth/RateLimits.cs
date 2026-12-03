using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Gateway.Auth;

/// <summary>
/// Limits on the anonymous auth endpoints (sign-in, sign-up, password reset), per client IP. Accounts are
/// also locked after 5 wrong passwords by identity, which protects them even if an attacker rotates IPs.
/// </summary>
public static class RateLimits
{
    public const string Auth = "auth";

    public static IServiceCollection AddAuthRateLimits(this IServiceCollection services) =>
        services.AddRateLimiter(o =>
        {
            o.AddPolicy(Auth, http => RateLimitPartition.GetFixedWindowLimiter(
                ClientIp(http),
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));

            o.OnRejected = async (ctx, ct) =>
            {
                var retryAfter = ctx.Lease.TryGetMetadata(MetadataName.RetryAfter, out var wait) ? (int)Math.Ceiling(wait.TotalSeconds) : 60;
                ctx.HttpContext.Response.Headers.RetryAfter = retryAfter.ToString(CultureInfo.InvariantCulture);
                await Results.Problem(
                    statusCode: StatusCodes.Status429TooManyRequests,
                    extensions: new Dictionary<string, object?> { ["code"] = "rate-limited" }).ExecuteAsync(ctx.HttpContext);
            };
        });

    /// <summary>
    /// The browser's IP: the first X-Forwarded-For entry (Render's edge and the web server's /api proxy
    /// forward it), else the connection's address. The header can be spoofed, so this is a speed bump,
    /// not a guarantee; the per-account lockout is the real protection.
    /// </summary>
    internal static string ClientIp(HttpContext http)
    {
        var forwarded = http.Request.Headers["X-Forwarded-For"].ToString();
        var first = forwarded.Split(',', 2)[0].Trim();
        return IPAddress.TryParse(first, out var ip)
            ? ip.ToString()
            : http.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }
}

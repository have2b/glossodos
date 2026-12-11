using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Gateway.Auth;

/// <summary>
/// Request limits. Every <c>/api</c> request goes through a token bucket per signed-in user (generous: a
/// person practising never gets near it) or, when anonymous, per client IP. The auth endpoints (sign-in,
/// sign-up, password reset, sign-in method changes) also have a tight per-IP window. Accounts are locked
/// after 5 wrong passwords by identity, which protects them even if an attacker rotates IPs.
/// </summary>
public static class RateLimits
{
    public const string Auth = "auth";

    /// <summary>Signed in: bursts of 120, then 4 requests a second.</summary>
    internal static readonly TokenBucketRateLimiterOptions PerUser = new()
    {
        TokenLimit = 120,
        TokensPerPeriod = 4,
        ReplenishmentPeriod = TimeSpan.FromSeconds(1),
        QueueLimit = 0,
    };

    /// <summary>Anonymous: bursts of 60, then 1 request a second.</summary>
    internal static readonly TokenBucketRateLimiterOptions PerIp = new()
    {
        TokenLimit = 60,
        TokensPerPeriod = 1,
        ReplenishmentPeriod = TimeSpan.FromSeconds(1),
        QueueLimit = 0,
    };

    public static IServiceCollection AddRateLimits(this IServiceCollection services) =>
        services.AddRateLimiter(o =>
        {
            o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http => Partition(http) switch
            {
                null => RateLimitPartition.GetNoLimiter(""),
                var key when key.StartsWith("user:", StringComparison.Ordinal) => RateLimitPartition.GetTokenBucketLimiter(key, _ => PerUser),
                var key => RateLimitPartition.GetTokenBucketLimiter(key, _ => PerIp),
            });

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
    /// Which bucket a request uses: <c>user:&lt;id&gt;</c> when signed in, <c>ip:&lt;address&gt;</c> otherwise,
    /// and none outside <c>/api</c> (health checks).
    /// </summary>
    internal static string? Partition(HttpContext http)
    {
        if (!http.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return http.User.FindFirst("sub")?.Value is { Length: > 0 } sub ? $"user:{sub}" : $"ip:{ClientIp(http)}";
    }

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

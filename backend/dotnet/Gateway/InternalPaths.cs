namespace Gateway;

/// <summary>
/// Services keep their service-to-service endpoints under <c>/internal</c> (practice answers, access checks).
/// The catch-all routes (<c>/api/learner/{**rest}</c>, …) would forward them, so refuse
/// <c>/api/&lt;service&gt;/internal/**</c> before routing. The services also require a shared secret.
/// </summary>
public static class InternalPaths
{
    public static IApplicationBuilder UseInternalPathBlock(this IApplicationBuilder app) =>
        app.Use(async (http, next) =>
        {
            if (IsInternal(http.Request.Path))
            {
                await Results.NotFound().ExecuteAsync(http);
                return;
            }

            await next(http);
        });

    /// <summary><c>/api/&lt;service&gt;/internal</c> or anything below it (segments compared case-insensitively).</summary>
    public static bool IsInternal(PathString path)
    {
        var segments = (path.Value ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries);
        return segments.Length >= 3
            && segments[0].Equals("api", StringComparison.OrdinalIgnoreCase)
            && segments[2].Equals("internal", StringComparison.OrdinalIgnoreCase);
    }
}

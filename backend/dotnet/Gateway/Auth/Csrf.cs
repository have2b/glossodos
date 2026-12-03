namespace Gateway.Auth;

/// <summary>
/// Cross-site request forgery guard: state-changing API requests must carry <see cref="Header"/>. A cross-site
/// form can't set custom headers, and a cross-site fetch with one needs a CORS preflight, which the gateway
/// never allows. With the SameSite=Lax cookie this blocks forged posts.
/// </summary>
public static class Csrf
{
    public const string Header = "X-Glossodos-CSRF";

    public static IApplicationBuilder UseCsrfHeaderCheck(this IApplicationBuilder app) =>
        app.Use(async (http, next) =>
        {
            var request = http.Request;
            if (request.Path.StartsWithSegments("/api")
                && !HttpMethods.IsGet(request.Method)
                && !HttpMethods.IsHead(request.Method)
                && !HttpMethods.IsOptions(request.Method)
                && !request.Headers.ContainsKey(Header))
            {
                await Results.Problem(
                    statusCode: StatusCodes.Status403Forbidden,
                    detail: $"Missing the {Header} header.",
                    extensions: new Dictionary<string, object?> { ["code"] = "csrf" }).ExecuteAsync(http);
                return;
            }

            await next(http);
        });
}

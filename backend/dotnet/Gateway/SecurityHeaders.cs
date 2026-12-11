namespace Gateway;

/// <summary>
/// Headers on every gateway response. The gateway only answers JSON, so nothing may sniff, frame or
/// leak a referrer from it. The web app's own pages get their CSP from the SSR server.
/// </summary>
public static class SecurityHeaders
{
    /// <summary>Largest request body the gateway accepts (Kestrel answers 413 beyond it).</summary>
    public const long MaxRequestBodyBytes = 256 * 1024;

    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) =>
        app.Use((http, next) =>
        {
            var headers = http.Response.Headers;
            headers.XContentTypeOptions = "nosniff";
            headers.XFrameOptions = "DENY";
            headers["Referrer-Policy"] = "no-referrer";
            headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
            return next(http);
        });
}

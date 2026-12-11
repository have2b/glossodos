using Gateway;
using Gateway.Aggregates;
using Gateway.Auth;
using Gateway.Data;
using Gateway.Lines;
using Gateway.Wake;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Http.Resilience;
using Microsoft.Net.Http.Headers;
using Yarp.ReverseProxy.Transforms;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<GatewayDb>("gatewaydb");
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddSingleton(TimeProvider.System);

builder.Services.AddOptions<AuthSettings>()
    .Bind(builder.Configuration.GetSection(AuthSettings.Section))
    .Validate(s => !string.IsNullOrEmpty(s.GatewayClientSecret), "Auth:GatewayClientSecret is required.")
    .ValidateOnStart();

// The session cookie's encryption keys live in the gateway database (shared by instances, kept across restarts).
builder.Services.AddDataProtection()
    .SetApplicationName("glossodos-gateway")
    .PersistKeysToDbContext<GatewayDb>();
builder.Services.AddSessionCookie();
builder.Services.AddAuthorization();
builder.Services.AddRateLimits();
builder.WebHost.ConfigureKestrel(k => k.Limits.MaxRequestBodySize = SecurityHeaders.MaxRequestBodyBytes);

// Clients for the gateway's own calls to services (the BFF auth endpoints and aggregates).
PatientResilience(builder.Services.AddHttpClient<IdentityClient>(c => c.BaseAddress = new Uri("https+http://identity/")));
PatientResilience(builder.Services.AddHttpClient<CatalogApi>(c => c.BaseAddress = new Uri("https+http://catalog/")));
PatientResilience(builder.Services.AddHttpClient<LearnerApi>(c => c.BaseAddress = new Uri("https+http://learner/")));
PatientResilience(builder.Services.AddHttpClient<ProgressApi>(c => c.BaseAddress = new Uri("https+http://progress/")));
PatientResilience(builder.Services.AddHttpClient<ReviewApi>(c => c.BaseAddress = new Uri("https+http://review/")));
PatientResilience(builder.Services.AddHttpClient<AchievementsApi>(c => c.BaseAddress = new Uri("https+http://achievements/")));
PatientResilience(builder.Services.AddHttpClient<NotificationsApi>(c => c.BaseAddress = new Uri("https+http://notifications/")));
PatientResilience(builder.Services.AddHttpClient<IdentityApi>(c => c.BaseAddress = new Uri("https+http://identity/")));
PatientResilience(builder.Services.AddHttpClient(Waker.Client));
builder.Services.AddSingleton<Waker>();
// The status probe must answer quickly: no retries, and its own short timeout per service.
#pragma warning disable EXTEXP0001
builder.Services.AddHttpClient(StatusProbe.Client).RemoveAllResilienceHandlers();
#pragma warning restore EXTEXP0001
builder.Services.AddSingleton<StatusProbe>();

// Routes live in appsettings.json ("ReverseProxy"); cluster addresses like https+http://learner are
// resolved by Aspire service discovery. Services see paths without the /api/<service> prefix.
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddServiceDiscoveryDestinationResolver()
    .AddTransforms(ctx =>
    {
        // Services get the access token, never the session cookie.
        ctx.AddRequestHeaderRemove(HeaderNames.Cookie);
        ctx.AddRequestTransform(async t =>
        {
            t.ProxyRequest.Headers.Authorization = null;
            if (await Session.AccessTokenAsync(t.HttpContext) is { } token)
            {
                t.ProxyRequest.Headers.Authorization = new("Bearer", token);
            }
        });

        if (ctx.Cluster?.ClusterId == "identity")
        {
            var secret = ctx.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<AuthSettings>>().Value.GatewayClientSecret;
            ctx.AddRequestHeader(IdentityClient.GatewayHeader, secret, append: false);
        }
    });

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true (see Learner).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<GatewayDb>().Database.MigrateAsync();
}

app.UseSecurityHeaders();
app.MapDefaultEndpoints();
app.UseInternalPathBlock();
app.UseCsrfHeaderCheck();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

app.MapOpenApi();

// Index of the downstream OpenAPI documents (each service publishes its own; see contracts/openapi).
app.MapGet("/api/openapi", () => new[]
{
    new OpenApiLink("identity", "/api/auth/openapi/v1.json"),
    new OpenApiLink("catalog", "/api/catalog/openapi/v1.json"),
    new OpenApiLink("learner", "/api/learner/openapi/v1.json"),
    new OpenApiLink("progress", "/api/progress/openapi/v1.json"),
    new OpenApiLink("practice", "/api/practice/openapi/v1.json"),
    new OpenApiLink("review", "/api/review/openapi/v1.json"),
    new OpenApiLink("achievements", "/api/achievements/openapi/v1.json"),
    new OpenApiLink("notifications", "/api/notifications/openapi/v1.json"),
}).WithName("ListOpenApiDocuments");

// Wakes every service at once (Render's free plan sleeps them); answers before the pings finish.
app.MapPost("/api/wake", (Waker waker, IHostApplicationLifetime life) =>
{
    waker.TryStart(life.ApplicationStopping);
    return Results.Accepted();
}).AllowAnonymous().WithName("WakeServices");

// Per-service health for the post-deploy smoke check and the app's status line: 200 when every service
// answers, 503 otherwise. Also starts waking them, so polling it after a deploy brings everything up.
app.MapGet("/api/status", async (StatusProbe probe, Waker waker, IHostApplicationLifetime life, CancellationToken ct) =>
{
    _ = waker.TryStart(life.ApplicationStopping);
    var report = await probe.CheckAsync(ct);
    return Results.Json(report, statusCode: report.Ok ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
}).AllowAnonymous().WithName("GetStatus");

app.MapAuthEndpoints();
app.MapLinesEndpoints();
app.MapAggregateEndpoints();
app.MapReverseProxy();

await app.RunAsync();

static void PatientResilience(IHttpClientBuilder client)
{
#pragma warning disable EXTEXP0001 // the documented way to replace the default handler from ConfigureHttpClientDefaults
    client.RemoveAllResilienceHandlers();
#pragma warning restore EXTEXP0001
    client.AddStandardResilienceHandler(o =>
    {
        // Sign-in and sign-up aren't idempotent; only retry reads.
        o.Retry.DisableForUnsafeHttpMethods();
        // Render's free plan sleeps: waking a service can take most of a minute.
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(60);
        o.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(120);
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(90);
    });
}

internal sealed record OpenApiLink(string Service, string Url);

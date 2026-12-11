using System.Security.Claims;
using Glossodos.Messaging;
using Learner.Data;
using Learner.Events;
using Learner.Events.Identity;
using Learner.Events.Practice;
using Learner.Lines;
using Learner.Settings;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<LearnerDbContext>("learnerdb");
builder.AddNatsClient("nats", configureOptions: NatsCredentials.Apply);
builder.AddNatsJetStream();
builder.Services.AddMessaging<LearnerDbContext>("learner");
builder.Services.AddEventConsumer<LearnerDbContext>("identity", "learner")
    .Handle<UserRegistered, UserRegisteredHandler>()
    .Handle<AccountDeleted, AccountDeletedHandler>();
// Finished lessons and exams move the learner along the line.
builder.Services.AddScoped<LineProgress>();
builder.Services.AddEventConsumer<LearnerDbContext>("practice", "learner")
    .Handle<LessonCompleted, LessonCompletedHandler>()
    .Handle<ExamFinished, ExamFinishedHandler>()
    .Handle<PlacementFinished, PlacementFinishedHandler>();
builder.AddJwtAuthentication();
builder.Services.AddOpenApi();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddMemoryCache();
// Line outlines and station facts from catalog's internal endpoints (shared secret).
builder.Services.AddHttpClient<CatalogClient>(c => c.BaseAddress = new Uri("https+http://catalog/")).AddInternalSecret();

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true: Render's free plan has no
// pre-deploy step, so the service migrates itself (EF takes a lock, so parallel instances are safe).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<LearnerDbContext>().Database.MigrateAsync();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapOpenApi();

app.MapGet("/", () => "Hello from Learner").RequireAuthorization();

// The signed-in learner. 404 until identity.user-registered has been handled (usually milliseconds).
app.MapGet("/me", async (ClaimsPrincipal user, LearnerDbContext db, CancellationToken ct) =>
    Guid.TryParse(user.FindFirstValue("sub"), out var id)
        && await db.Learners.AsNoTracking().FirstOrDefaultAsync(l => l.UserId == id, ct) is { } learner
        ? Results.Ok(new LearnerResponse(
            learner.UserId, learner.PassNumber, learner.DisplayName, learner.NativeLanguage, learner.UiLanguage, learner.CreatedAt,
            learner.OnboardedAt is not null))
        : Results.NotFound())
    .RequireAuthorization();

// The first-run flow is done (or skipped): the app stops sending the learner to /welcome. Idempotent.
app.MapPost("/me/onboarding", async (ClaimsPrincipal user, LearnerDbContext db, TimeProvider time, CancellationToken ct) =>
{
    if (!Guid.TryParse(user.FindFirstValue("sub"), out var id)
        || await db.Learners.FirstOrDefaultAsync(l => l.UserId == id, ct) is not { } learner)
    {
        return Results.Problem(
            statusCode: StatusCodes.Status404NotFound,
            detail: "No learner for this account yet.",
            extensions: new Dictionary<string, object?> { ["code"] = "no-learner" });
    }

    learner.OnboardedAt ??= time.GetUtcNow();
    await db.SaveChangesAsync(ct);
    return Results.NoContent();
}).RequireAuthorization().WithName("FinishOnboarding");

app.MapEnrollmentEndpoints();
app.MapSettingsEndpoints();

// Development-only test endpoint: publishes a learner.ping event through the outbox.
if (app.Environment.IsDevelopment())
{
    app.MapPost("/dev/ping", async (PingRequest? request, LearnerDbContext db, Outbox outbox, CancellationToken ct) =>
    {
        var envelope = outbox.Add(db, new Ping(request?.Message ?? "ping"));
        await db.SaveChangesAsync(ct);
        return Results.Accepted(value: new { envelope.Id, envelope.Subject });
    });
}

await app.RunAsync();

internal sealed record PingRequest(string? Message);

internal sealed record LearnerResponse(
    Guid UserId, string PassNumber, string DisplayName, string NativeLanguage, string UiLanguage, DateTimeOffset Since, bool Onboarded);

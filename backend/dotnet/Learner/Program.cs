using Glossodos.Messaging;
using Learner.Data;
using Learner.Events;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<LearnerDbContext>("learnerdb");
builder.AddNatsClient("nats");
builder.AddNatsJetStream();
builder.Services.AddMessaging<LearnerDbContext>("learner");
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<LearnerDbContext>().Database.MigrateAsync();
}

app.MapDefaultEndpoints();
app.MapOpenApi();

app.MapGet("/", () => "Hello from Learner");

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

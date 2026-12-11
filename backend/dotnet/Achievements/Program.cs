using Achievements.Data;
using Achievements.Events;
using Achievements.Tickets;
using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<AchievementsDbContext>("achievementsdb");
builder.AddNatsClient("nats", configureOptions: NatsCredentials.Apply);
builder.AddNatsJetStream();
builder.Services.AddMessaging<AchievementsDbContext>("achievements");
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<TicketAwarder>();

// Tickets follow what learners do in practice, review, progress and learner; identity deletes.
builder.Services.AddEventConsumer<AchievementsDbContext>("practice", "achievements")
    .Handle<LessonCompleted, LessonCompletedHandler>()
    .Handle<ExamFinished, ExamFinishedHandler>();
builder.Services.AddEventConsumer<AchievementsDbContext>("review", "achievements")
    .Handle<CardReviewed, CardReviewedHandler>();
builder.Services.AddEventConsumer<AchievementsDbContext>("progress", "achievements")
    .Handle<DailyXpChanged, DailyXpChangedHandler>()
    .Handle<DailyGoalReached, DailyGoalReachedHandler>()
    .Handle<StreakChanged, StreakChangedHandler>();
builder.Services.AddEventConsumer<AchievementsDbContext>("learner", "achievements")
    .Handle<CourseCompleted, CourseCompletedHandler>();
builder.Services.AddEventConsumer<AchievementsDbContext>("identity", "achievements")
    .Handle<AccountDeleted, AccountDeletedHandler>();

builder.AddJwtAuthentication();
builder.Services.AddOpenApi();

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true (Render has no pre-deploy step).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<AchievementsDbContext>().Database.MigrateAsync();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapOpenApi();
app.MapTicketEndpoints();

await app.RunAsync();

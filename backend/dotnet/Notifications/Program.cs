using Glossodos.Messaging;
using Microsoft.EntityFrameworkCore;
using Notifications.Data;
using Notifications.Events;
using Notifications.Reminders;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<NotificationsDbContext>("notificationsdb");
builder.AddNatsClient("nats", configureOptions: NatsCredentials.Apply);
builder.AddNatsJetStream();
builder.Services.AddMessaging<NotificationsDbContext>("notifications");
builder.Services.AddSingleton(TimeProvider.System);

// Reminder emails: settings from learner, activity from progress, language and deletions from identity.
builder.Services.AddEventConsumer<NotificationsDbContext>("identity", "notifications")
    .Handle<UserRegistered, UserRegisteredHandler>()
    .Handle<AccountDeleted, AccountDeletedHandler>();
builder.Services.AddEventConsumer<NotificationsDbContext>("learner", "notifications")
    .Handle<SettingsChanged, SettingsChangedHandler>();
builder.Services.AddEventConsumer<NotificationsDbContext>("progress", "notifications")
    .Handle<DailyXpChanged, DailyXpChangedHandler>();

builder.Services.Configure<ReminderOptions>(builder.Configuration.GetSection("Reminders"));
builder.Services.AddReminderSender(builder.Configuration);
builder.Services.AddHttpClient<IdentityClient>(c => c.BaseAddress = new Uri("https+http://identity/")).AddInternalSecret();
builder.Services.AddScoped<Reconciler>();
builder.Services.AddHostedService<ReconcilerService>();

builder.AddJwtAuthentication();
builder.Services.AddOpenApi();

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true (Render has no pre-deploy step).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<NotificationsDbContext>().Database.MigrateAsync();
}

app.UseAuthentication();
app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapOpenApi();
app.MapReminderEndpoints();

await app.RunAsync();

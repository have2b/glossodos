using Glossodos.Identity;
using Glossodos.Identity.Account;
using Glossodos.Identity.Auth;
using Glossodos.Identity.Data;
using Glossodos.Identity.Email;
using Glossodos.Messaging;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<IdentityDb>("identitydb", configureDbContextOptions: o => o.UseOpenIddict());
builder.AddNatsClient("nats", configureOptions: NatsCredentials.Apply);
builder.AddNatsJetStream();
builder.Services.AddMessaging<IdentityDb>("identity");
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

var settings = builder.Configuration.GetSection(IdentitySettings.Section).Get<IdentitySettings>()
    ?? throw new InvalidOperationException($"The {IdentitySettings.Section} configuration section is missing.");
builder.Services.Configure<IdentitySettings>(builder.Configuration.GetSection(IdentitySettings.Section));

// Persisted keys: reset links and passkey state must survive restarts (Render's free plan sleeps).
builder.Services.AddDataProtection()
    .SetApplicationName("glossodos-identity")
    .PersistKeysToDbContext<IdentityDb>();

builder.Services.AddIdentityCore<AppUser>(o =>
    {
        o.Stores.SchemaVersion = IdentitySchemaVersions.Version3; // adds the passkeys table
        o.User.RequireUniqueEmail = true;
        // Length over composition rules (NIST 800-63B); the forms check the same minimum.
        o.Password.RequiredLength = 8;
        o.Password.RequireDigit = false;
        o.Password.RequireLowercase = false;
        o.Password.RequireUppercase = false;
        o.Password.RequireNonAlphanumeric = false;
        o.Lockout.AllowedForNewUsers = true;
        o.Lockout.MaxFailedAccessAttempts = 5;
        o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
    })
    .AddEntityFrameworkStores<IdentityDb>()
    .AddSignInManager()
    .AddDefaultTokenProviders();
builder.Services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(1));

var publicOrigin = new Uri(settings.PublicOrigin);
builder.Services.Configure<IdentityPasskeyOptions>(o =>
{
    // The relying party is the site the browser shows, not this service's own host.
    o.ServerDomain = publicOrigin.Host;
    // Requests arrive through the web proxy and the gateway (or server-to-server for sign-in),
    // so check the credential's origin against configuration instead of the request's Origin header.
    o.ValidateOrigin = ctx => ValueTask.FromResult(
        !ctx.CrossOrigin && string.Equals(ctx.Origin, publicOrigin.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase));
});
builder.Services.AddSingleton<PasskeyState>();

builder.Services.AddTokenServer(settings, builder.Environment);
builder.Services.AddAuthentication(AccountEndpoints.BearerScheme);
builder.Services.AddAuthorization();
builder.Services.AddMail(builder.Configuration);

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true (see Learner).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<IdentityDb>().Database.MigrateAsync();
}

await OpenIddictSetup.SeedClientsAsync(app.Services, settings, app.Lifetime.ApplicationStopping);

app.UseAuthentication();
app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapOpenApi();

app.MapPost("/connect/token", TokenEndpoint.HandleAsync).ExcludeFromDescription();
app.MapAccountEndpoints();
app.MapPasskeyEndpoints();
app.MapSignInMethodEndpoints();
app.MapInternalIdentityEndpoints();

await app.RunAsync();

using Catalog.Api;
using Catalog.Audio;
using Catalog.Data;
using Catalog.Seed;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.AddNpgsqlDbContext<CatalogDb>("catalogdb");
builder.AddJwtAuthentication();
builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<CatalogSeeder>();
builder.Services.Configure<AudioOptions>(builder.Configuration.GetSection("Audio"));
builder.Services.AddSingleton<AudioClips>();

var app = builder.Build();

// Development always migrates. Elsewhere set Database__MigrateOnStartup=true (see Learner).
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<CatalogDb>().Database.MigrateAsync();
}

// The course content (Seed/*.json). Development always seeds; deployed, set Catalog__SeedOnStartup=true.
if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("Catalog:SeedOnStartup"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<CatalogSeeder>().SeedAsync(CancellationToken.None);
}

app.UseAuthentication();
app.UseAuthorization();

app.MapDefaultEndpoints();
app.MapOpenApi();

app.MapContentEndpoints();
app.MapInternalApi();

await app.RunAsync();

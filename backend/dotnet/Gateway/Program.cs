var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();
builder.Services.AddOpenApi();

// Routes live in appsettings.json ("ReverseProxy"); cluster addresses like https+http://learner are
// resolved by Aspire service discovery. Services see paths without the /api/<service> prefix.
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddServiceDiscoveryDestinationResolver();

var app = builder.Build();

app.MapDefaultEndpoints();
app.MapOpenApi();

// Index of the downstream OpenAPI documents (each service publishes its own; see contracts/openapi).
app.MapGet("/api/openapi", () => new[]
{
    new OpenApiLink("learner", "/api/learner/openapi/v1.json"),
}).WithName("ListOpenApiDocuments");

app.MapReverseProxy();

await app.RunAsync();

internal sealed record OpenApiLink(string Service, string Url);

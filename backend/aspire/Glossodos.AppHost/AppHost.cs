var builder = DistributedApplication.CreateBuilder(args);

// Infrastructure
var pg = builder.AddPostgres("pg").WithDataVolume().WithPgAdmin();
var nats = builder.AddNats("nats").WithJetStream().WithDataVolume();

var learnerDb = pg.AddDatabase("learnerdb", databaseName: "learner");
var progressDb = pg.AddDatabase("progressdb", databaseName: "progress");

// .NET services
var learner = builder.AddDotnetProject("learner", "../../dotnet/Learner")
    .WithReference(learnerDb).WaitFor(learnerDb)
    .WithReference(nats).WaitFor(nats)
    .WithHttpHealthCheck("/health");

// Rust services: plain `cargo run` (the CommunityToolkit Rust hosting lags behind Aspire's version).
var progress = builder.AddExecutable("progress", "cargo", "../../rust", "run", "--bin", "progress")
    .WithHttpEndpoint(env: "PORT")
    .WithHttpHealthCheck("/health")
    .WithOtlpExporter()
    // The dashboard's OTLP endpoint is HTTPS with the ASP.NET dev certificate. Aspire puts it in a
    // CA bundle; hand that to the OTLP exporter via the standard OTEL_EXPORTER_OTLP_CERTIFICATE.
    .WithDeveloperCertificateTrust(true)
    .WithCertificateTrustConfiguration(ctx =>
    {
        ctx.EnvironmentVariables["OTEL_EXPORTER_OTLP_CERTIFICATE"] = ctx.CertificateBundlePath;
        return Task.CompletedTask;
    })
    .WithReference(progressDb).WaitFor(progressDb)
    .WithReference(nats).WaitFor(nats);

var gateway = builder.AddDotnetProject("gateway", "../../dotnet/Gateway")
    .WithReference(learner).WaitFor(learner)
    // Executables can't be referenced directly; referencing the endpoint injects services__progress__http__0.
    .WithReference(progress.GetEndpoint("http")).WaitFor(progress)
    .WithHttpHealthCheck("/health")
    .WithExternalHttpEndpoints();

// Angular: Bun installs packages and runs `bun run start`, which runs `ng serve` on Node (via the
// ng shebang). `ng serve` ignores PORT and angular.json pins 3000, so the endpoint isn't proxied.
// proxy.conf.mjs reads services__gateway__* to forward /api to the gateway.
builder.AddJavaScriptApp("web", "../../../frontend", "start")
    .WithBun()
    .WithHttpEndpoint(port: 3000, isProxied: false)
    .WithReference(gateway).WaitFor(gateway)
    .WithExternalHttpEndpoints();

builder.Build().Run();

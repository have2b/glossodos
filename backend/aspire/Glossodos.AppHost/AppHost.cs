var builder = DistributedApplication.CreateBuilder(args);

// Infrastructure
var pg = builder.AddPostgres("pg").WithDataVolume().WithPgAdmin();
var nats = builder.AddNats("nats").WithJetStream().WithDataVolume();

var identityDb = pg.AddDatabase("identitydb", databaseName: "identity");
var gatewayDb = pg.AddDatabase("gatewaydb", databaseName: "gateway");
var learnerDb = pg.AddDatabase("learnerdb", databaseName: "learner");
var progressDb = pg.AddDatabase("progressdb", databaseName: "progress");
var catalogDb = pg.AddDatabase("catalogdb", databaseName: "catalog");
var practiceDb = pg.AddDatabase("practicedb", databaseName: "practice");
var reviewDb = pg.AddDatabase("reviewdb", databaseName: "review");
var achievementsDb = pg.AddDatabase("achievementsdb", databaseName: "achievements");
var notificationsDb = pg.AddDatabase("notificationsdb", databaseName: "notifications");

// Catches every email identity sends (password reset); open its UI from the dashboard.
var mailpit = builder.AddContainer("mailpit", "axllent/mailpit", "v1.34")
    .WithEndpoint(targetPort: 1025, name: "smtp", scheme: "tcp")
    .WithHttpEndpoint(targetPort: 8025, name: "http");

// The generated course audio (backend/audio, from tools/audio/generate.py), served as R2 serves it when
// deployed: public files under a base URL. Catalog builds clip URLs from it; the web app allows it in its CSP.
var audio = builder.AddContainer("audio", "nginx", "alpine")
    .WithBindMount("../../audio", "/usr/share/nginx/html", isReadOnly: true)
    .WithHttpEndpoint(targetPort: 80, name: "http");

// Shared by identity (OpenIddict client secret) and the gateway. Generated once, kept in user secrets.
var gatewayClientSecret = builder.AddParameter(
    "gateway-client-secret", new GenerateParameterDefault { MinLength = 32, Special = false }, secret: true, persist: true);

// Shared by services that call each other's /internal endpoints (X-Glossodos-Internal header).
var internalSecret = builder.AddParameter(
    "internal-secret", new GenerateParameterDefault { MinLength = 32, Special = false }, secret: true, persist: true);

// The origin the browser uses (the Angular dev server): passkeys' relying party and links in emails.
const string PublicOrigin = "http://localhost:3000";

// .NET services
var identity = builder.AddDotnetProject("identity", "../../dotnet/Identity")
    .WithReference(identityDb).WaitFor(identityDb)
    .WithReference(nats).WaitFor(nats)
    .WaitFor(mailpit)
    .WithEnvironment("Identity__PublicOrigin", PublicOrigin)
    .WithEnvironment("Identity__GatewayClientSecret", gatewayClientSecret)
    .WithEnvironment("Internal__Secret", internalSecret)
    .WithEnvironment("Email__Smtp__Host", mailpit.GetEndpoint("smtp").Property(EndpointProperty.Host))
    .WithEnvironment("Email__Smtp__Port", mailpit.GetEndpoint("smtp").Property(EndpointProperty.Port))
    .WithHttpHealthCheck("/health");
// Tokens name identity's own URL as issuer; services fetch its discovery document and keys from there.
var issuer = identity.GetEndpoint("http");
identity.WithEnvironment("Identity__Issuer", issuer);

// Course content; seeds Deutsch A1 and English B1 on startup in development.
var catalog = builder.AddDotnetProject("catalog", "../../dotnet/Catalog")
    .WithReference(catalogDb).WaitFor(catalogDb)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity)
    .WithEnvironment("Internal__Secret", internalSecret)
    .WithEnvironment("Audio__BaseUrl", audio.GetEndpoint("http"))
    .WithHttpHealthCheck("/health");

var learner = builder.AddDotnetProject("learner", "../../dotnet/Learner")
    .WithReference(learnerDb).WaitFor(learnerDb)
    .WithReference(nats).WaitFor(nats)
    // Line outlines (station order) for enrollments and station states.
    .WithReference(catalog).WaitFor(catalog)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity)
    .WithEnvironment("Internal__Secret", internalSecret)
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
    .WithReference(nats).WaitFor(nats)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity);

// Lessons and exams, graded on the server. Asks learner (may this user start the station?) and catalog
// (exercises with answers) over their /internal endpoints. Only their http endpoints are referenced
// (services__<name>__http__0): Rust doesn't trust the ASP.NET development certificate. Deployed, the
// https URLs are set instead.
var practice = builder.AddExecutable("practice", "cargo", "../../rust", "run", "--bin", "practice")
    .WithHttpEndpoint(env: "PORT")
    .WithHttpHealthCheck("/health")
    .WithOtlpExporter()
    .WithDeveloperCertificateTrust(true)
    .WithCertificateTrustConfiguration(ctx =>
    {
        ctx.EnvironmentVariables["OTEL_EXPORTER_OTLP_CERTIFICATE"] = ctx.CertificateBundlePath;
        return Task.CompletedTask;
    })
    .WithReference(practiceDb).WaitFor(practiceDb)
    .WithReference(nats).WaitFor(nats)
    .WithReference(catalog.GetEndpoint("http")).WaitFor(catalog)
    .WithReference(learner.GetEndpoint("http")).WaitFor(learner)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity)
    .WithEnvironment("Internal__Secret", internalSecret);

// Flashcards scheduled with FSRS. Creates cards from practice's lesson events and reads word content
// from catalog's /internal endpoints.
var review = builder.AddExecutable("review", "cargo", "../../rust", "run", "--bin", "review")
    .WithHttpEndpoint(env: "PORT")
    .WithHttpHealthCheck("/health")
    .WithOtlpExporter()
    .WithDeveloperCertificateTrust(true)
    .WithCertificateTrustConfiguration(ctx =>
    {
        ctx.EnvironmentVariables["OTEL_EXPORTER_OTLP_CERTIFICATE"] = ctx.CertificateBundlePath;
        return Task.CompletedTask;
    })
    .WithReference(reviewDb).WaitFor(reviewDb)
    .WithReference(nats).WaitFor(nats)
    .WithReference(catalog.GetEndpoint("http")).WaitFor(catalog)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity)
    .WithEnvironment("Internal__Secret", internalSecret);

// Tickets earned from what learners do: follows practice, review, progress, learner and identity events.
var achievements = builder.AddDotnetProject("achievements", "../../dotnet/Achievements")
    .WithReference(achievementsDb).WaitFor(achievementsDb)
    .WithReference(nats).WaitFor(nats)
    .WithEnvironment("Auth__Issuer", issuer).WaitFor(identity)
    .WithHttpHealthCheck("/health");

// Daily reminder emails, scheduled ahead with the email provider (Mailpit here, after an in-memory wait).
// Reads the address from identity's /internal endpoints when it schedules one.
var notifications = builder.AddDotnetProject("notifications", "../../dotnet/Notifications")
    .WithReference(notificationsDb).WaitFor(notificationsDb)
    .WithReference(nats).WaitFor(nats)
    .WithReference(identity).WaitFor(identity)
    .WaitFor(mailpit)
    .WithEnvironment("Auth__Issuer", issuer)
    .WithEnvironment("Internal__Secret", internalSecret)
    .WithEnvironment("Email__Provider", "smtp")
    .WithEnvironment("Email__From", "no-reply@glossodos.local")
    .WithEnvironment("Email__Smtp__Host", mailpit.GetEndpoint("smtp").Property(EndpointProperty.Host))
    .WithEnvironment("Email__Smtp__Port", mailpit.GetEndpoint("smtp").Property(EndpointProperty.Port))
    .WithEnvironment("Reminders__AppOrigin", PublicOrigin)
    .WithHttpHealthCheck("/health");

var gateway = builder.AddDotnetProject("gateway", "../../dotnet/Gateway")
    .WithReference(gatewayDb).WaitFor(gatewayDb)
    .WithReference(identity).WaitFor(identity)
    .WithEnvironment("Auth__GatewayClientSecret", gatewayClientSecret)
    .WithReference(catalog).WaitFor(catalog)
    .WithReference(learner).WaitFor(learner)
    .WithReference(achievements).WaitFor(achievements)
    .WithReference(notifications).WaitFor(notifications)
    // Executables can't be referenced directly; referencing the endpoint injects services__progress__http__0.
    .WithReference(progress.GetEndpoint("http")).WaitFor(progress)
    .WithReference(practice.GetEndpoint("http")).WaitFor(practice)
    .WithReference(review.GetEndpoint("http")).WaitFor(review)
    .WithHttpHealthCheck("/health")
    .WithExternalHttpEndpoints();

// Angular: Bun installs packages and runs `bun run start`, which runs `ng serve` on Node (via the
// ng shebang). `ng serve` ignores PORT and angular.json pins 3000, so the endpoint isn't proxied.
// proxy.conf.mjs reads services__gateway__* to forward /api to the gateway.
builder.AddJavaScriptApp("web", "../../../frontend", "start")
    .WithBun()
    .WithHttpEndpoint(port: 3000, isProxied: false)
    .WithReference(gateway).WaitFor(gateway)
    .WithEnvironment("AUDIO_URL", audio.GetEndpoint("http"))
    .WithExternalHttpEndpoints();

builder.Build().Run();

# Glossodos

Monorepo with an Angular frontend and a .NET + Rust backend orchestrated by Aspire.

```
frontend/              Angular 22 app (SSR, Tailwind 4, i18n en/vi/de)
backend/
  aspire/              Glossodos.AppHost (orchestration), Glossodos.ServiceDefaults
  dotnet/              Gateway (YARP), Learner, Glossodos.Messaging
  rust/                Cargo workspace: common, progress
  tests/               .NET tests
  contracts/           OpenAPI documents and event JSON schemas
```

## Quick start

```sh
mise install          # bun, node, .NET 10 SDK, Rust (+clippy, rustfmt), sqlx-cli, Aspire CLI, dotnet-ef
mise run dev          # everything, with the Aspire dashboard
```

`mise run dev` runs `aspire run`. It starts Postgres (with pgAdmin), NATS JetStream, the learner (.NET) and
progress (Rust) services, the gateway, and the Angular app, and prints the dashboard login URL. The
first run installs the frontend packages and compiles the Rust service, so it takes a while.

- App: http://localhost:3000 (`/api/*` is proxied to the gateway)
- Dashboard: resources, console logs, structured logs and traces for every service

You need Docker (or Podman) running. On first use, trust the HTTPS development certificate with
`dotnet dev-certs https --trust`. On WSL this also opens a Windows prompt; accept it.

## Tasks

| Command | What it does |
|---|---|
| `mise run setup` | Install frontend packages, restore .NET and Rust dependencies |
| `mise run dev` | Start everything (Aspire) |
| `mise run dev:web` | Only the Angular dev server (expects a running gateway) |
| `mise run test` | Angular, .NET and Rust tests (`test:web`, `test:dotnet`, `test:rust`) |
| `mise run lint` | `cargo fmt` / `clippy -D warnings`, `dotnet format` |

Rust tests that need Postgres are skipped unless `DATABASE_URL` is set; CI runs them.

## Trying the event flow

With `mise run dev` running:

```sh
curl -X POST http://localhost:3000/api/learner/dev/ping -H 'content-type: application/json' -d '{"message":"hi"}'
curl http://localhost:3000/api/progress/pings/count
```

Learner writes a `learner.ping` event to its outbox, the relay publishes it to NATS, and progress
consumes it (once, thanks to its inbox). In the dashboard's **Traces**, the whole path is one trace:
gateway → learner → publish → progress.

## Environments and deployment

No code checks "am I local or deployed". Every service reads its database, NATS and peer addresses from
environment variables, and whoever starts the process sets them:

- **Local**: the Aspire AppHost starts Postgres and NATS containers and injects their addresses
  (`ConnectionStrings__*`, `PROGRESSDB_*`, `services__*`). It also sets `ASPNETCORE_ENVIRONMENT=Development`,
  which turns on auto-migration and the `/dev/*` endpoints.
- **Deployed**: there is no AppHost. The host's environment variables (set in the Render dashboard)
  point at Neon and Synadia instead, and .NET runs as `Production` by default. Nothing secret lives in
  `appsettings*.json` or the repo.

Hosting: frontend and services on Render (free web services, Docker), Postgres on Neon (project
`glossodos`, databases `learner` and `progress`, direct endpoint, not the pooler: migrations take
session advisory locks), NATS JetStream on Synadia Cloud. Each image builds from `backend/`:
`docker build -f dotnet/Learner/Dockerfile backend` (also `dotnet/Gateway/Dockerfile`, `rust/Dockerfile`).

| Service | Environment variables |
|---|---|
| web (`frontend/`) | `NG_ALLOWED_HOSTS=<web host>`, `GATEWAY_URL=https://<gateway host>` (SSR proxies `/api`) |
| gateway | `services__learner__https__0=https://<learner host>`, `services__progress__https__0=https://<progress host>` |
| learner | `ConnectionStrings__learnerdb=Host=<neon host>;Database=learner;Username=…;Password=…;SSL Mode=Require;GSS Encryption Mode=Disable`, `Database__MigrateOnStartup=true`, `ConnectionStrings__nats=tls://connect.ngs.global`, `NATS_CREDS_FILE=/etc/secrets/nats.creds` |
| progress | `DATABASE_URL=postgresql://…@<neon host>/progress?sslmode=require` (migrates on startup), `ConnectionStrings__nats`, `NATS_CREDS_FILE` as for learner |

`NATS_CREDS_FILE` points at the Synadia `.creds` file, added as a Render secret file named `nats.creds`.

Telemetry (traces, metrics, logs) goes to Grafana Cloud over OTLP/HTTP. Without these variables a service only logs
to the console. Set them on learner, progress and gateway:

| Variable | Value |
|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The stack's OTLP endpoint, e.g. `https://otlp-gateway-prod-<region>.grafana.net/otlp` |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf` (Grafana Cloud doesn't take gRPC; locally Aspire uses gRPC) |
| `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Basic%20<base64 of instanceId:token>` (secret) |
| `OTEL_SERVICE_NAME` | `learner`, `progress` or `gateway` |
| `OTEL_RESOURCE_ATTRIBUTES` | `deployment.environment.name=production` |

`service.version` is set from `RENDER_GIT_COMMIT`, which Render provides.

## Conventions

- Events: envelope `{ id, type, version, occurredAt, userId, traceparent, data }` on subject
  `glossodos.<service>.<event>.v<n>`, one JetStream stream per producer, outbox + inbox. Schemas are in
  [backend/contracts/events](backend/contracts/events). There are matching helpers in .NET
  (`Glossodos.Messaging`) and Rust (`common::events`).
- Gateway: `/api/<service>/**` → service, with the prefix removed.
- Frontend: Bun installs packages, but the Angular CLI runs on Node (SSR route extraction fails under Bun).

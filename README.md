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

## Conventions

- Events: envelope `{ id, type, version, occurredAt, userId, traceparent, data }` on subject
  `glossodos.<service>.<event>.v<n>`, one JetStream stream per producer, outbox + inbox. Schemas are in
  [backend/contracts/events](backend/contracts/events). There are matching helpers in .NET
  (`Glossodos.Messaging`) and Rust (`common::events`).
- Gateway: `/api/<service>/**` → service, with the prefix removed.
- Frontend: Bun installs packages, but the Angular CLI runs on Node (SSR route extraction fails under Bun).

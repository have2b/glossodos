# Glossodos

Monorepo with an Angular frontend and a .NET + Rust backend orchestrated by .NET Aspire.

```
frontend/   Angular 22 app (SSR, Tailwind 4, i18n en/vi/de)
backend/    Aspire AppHost, .NET services, Rust workspace, contracts
```

## Prerequisites

Tool versions are pinned in [`mise.toml`](mise.toml) (and the .NET SDK in [`global.json`](global.json)):

```sh
mise install                                  # bun, node, .NET 10 SDK, Rust (+clippy, rustfmt), sqlx-cli, Aspire CLI
dotnet dev-certs https --trust                # HTTPS dev certificate for the Aspire dashboard
```

On WSL, `--trust` can hang on the Linux trust store and the Windows browser won't use it anyway;
skip it and accept the browser warning, or export the cert and trust it on the Windows side.

You also need Docker (or Podman) running for the Postgres and NATS containers.

## Frontend

```sh
cd frontend
bun install
bun start                      # ng serve on http://localhost:4200
bun run test -- --watch=false
bun run build
```

Bun installs packages, but the Angular CLI runs on Node (SSR route extraction fails under Bun).

## Backend

```sh
cd backend
dotnet build Glossodos.slnx
dotnet run --project aspire/Glossodos.AppHost   # Aspire dashboard

cd rust
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

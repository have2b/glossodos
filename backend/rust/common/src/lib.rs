//! Shared building blocks for Glossodos Rust services.
//!
//! - [`auth`]: validation of identity's access tokens and the `AuthUser` extractor.
//! - [`dates`]: the learner's local day (IANA time zones).
//! - [`config`]: settings and connection details injected by Aspire.
//! - [`telemetry`]: tracing + OpenTelemetry export to the Aspire dashboard.
//! - [`http`]: axum defaults (health endpoints, request tracing, problem details).
//! - [`db`]: Postgres pool and migrations.
//! - [`nats`]: NATS connection.
//! - [`events`]: event envelope, outbox relay, inbox and JetStream consumer.
//! - [`peers`]: addresses of other services (`services__<name>__…`).
//! - [`internal`]: calls to other services' `/internal/**` endpoints with the shared secret.

pub mod auth;
pub mod config;
pub mod dates;
pub mod db;
pub mod events;
pub mod http;
pub mod internal;
pub mod nats;
pub mod peers;
pub mod settings;
pub mod telemetry;

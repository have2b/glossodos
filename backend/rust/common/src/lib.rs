//! Shared building blocks for Glossodos Rust services.
//!
//! - [`auth`]: validation of identity's access tokens and the `AuthUser` extractor.
//! - [`config`]: settings and connection details injected by Aspire.
//! - [`telemetry`]: tracing + OpenTelemetry export to the Aspire dashboard.
//! - [`http`]: axum defaults (health endpoints, request tracing, problem details).
//! - [`db`]: Postgres pool and migrations.
//! - [`nats`]: NATS connection.
//! - [`events`]: event envelope, outbox relay, inbox and JetStream consumer.

pub mod auth;
pub mod config;
pub mod db;
pub mod events;
pub mod http;
pub mod nats;
pub mod telemetry;

//! Shared building blocks for Glossodos Rust services.
//!
//! - [`config`]: settings and connection details injected by Aspire.
//! - [`telemetry`]: tracing + OpenTelemetry export to the Aspire dashboard.
//! - [`http`]: axum defaults (health endpoints, request tracing, problem details).
//! - [`db`]: Postgres pool and migrations.
//! - [`nats`]: NATS connection.

pub mod config;
pub mod db;
pub mod http;
pub mod nats;
pub mod telemetry;

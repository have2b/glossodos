//! Postgres pool and migrations.

use std::time::Duration;

use opentelemetry::KeyValue;

use sqlx::{
    PgPool,
    migrate::{MigrateError, Migrator},
    postgres::{PgConnectOptions, PgPoolOptions},
};

/// Opens a connection pool and reports its size as metrics. Fails fast if the database is
/// unreachable.
pub async fn connect(options: PgConnectOptions) -> Result<PgPool, sqlx::Error> {
    let name = options.get_database().unwrap_or("postgres").to_owned();
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options)
        .await?;
    observe(&pool, name);
    Ok(pool)
}

/// `db.client.connection.count` (OTel semantic conventions): open connections by state, read at
/// every export. Shows a pool stuck at its limit, or one Neon's autosuspend keeps emptying.
fn observe(pool: &PgPool, name: String) {
    let pool = pool.clone();
    crate::telemetry::meter("common::db")
        .i64_observable_gauge("db.client.connection.count")
        .with_unit("{connection}")
        .with_description("Connections in the pool, by state.")
        .with_callback(move |gauge| {
            let idle = i64::try_from(pool.num_idle()).unwrap_or(i64::MAX);
            let open = i64::from(pool.size());
            for (state, count) in [("idle", idle), ("used", (open - idle).max(0))] {
                gauge.observe(
                    count,
                    &[
                        KeyValue::new("db.client.connection.pool.name", name.clone()),
                        KeyValue::new("db.client.connection.state", state),
                    ],
                );
            }
        })
        .build();
}

/// Runs the service's migrations. Each service embeds its own with
/// `static MIGRATOR: Migrator = sqlx::migrate!();` (path is relative to the service crate).
pub async fn migrate(pool: &PgPool, migrator: &Migrator) -> Result<(), MigrateError> {
    migrator.run(pool).await
}

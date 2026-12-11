//! practice: lesson and interchange-exam sessions, graded on the server.
//!
//! Starts a session after asking learner whether the station is open and catalog for its
//! exercises, grades every answer, and on finish publishes `practice.lesson-completed` or
//! `practice.exam-finished` through the outbox. Placement tests (a few questions per zone) publish
//! `practice.placement-finished`, from which learner moves a new learner forward.

use std::{sync::Arc, time::Duration};

use common::{auth, config, db, events as bus, http};
use sqlx::migrate::Migrator;

mod building;
mod events;
mod grading;
mod peers;
mod placement;
mod prefs;
mod routes;
mod sessions;

#[cfg(test)]
mod flow_tests;

static MIGRATOR: Migrator = sqlx::migrate!();

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config::ServiceConfig::from_env("practice")?;
    let _telemetry = common::telemetry::init(&cfg.service_name)?;

    let pool = db::connect(config::postgres("practicedb")?).await?;
    db::migrate(&pool, &MIGRATOR).await?;
    let nats = common::nats::connect(&config::nats_url("nats")?, &cfg.service_name).await?;
    let js = async_nats::jetstream::new(nats.clone());
    let validator = Arc::new(auth::JwtValidator::new(auth::AuthConfig::from_env()?)?);
    let peers = peers::Peers::from_env()?;

    tokio::spawn(bus::run_outbox_relay(
        pool.clone(),
        js.clone(),
        "practice".into(),
        Duration::from_secs(1),
    ));
    tokio::spawn(events::consume(pool.clone(), js.clone(), "identity"));
    tokio::spawn(events::consume(pool.clone(), js, "learner"));

    let app = routes::router(routes::AppState {
        pool: pool.clone(),
        peers,
    })
    .layer(auth::layer(validator))
    .merge(routes::openapi());
    let app = http::with_defaults(
        app,
        http::Health {
            db: Some(pool),
            nats: Some(nats),
        },
    );

    http::serve(app, cfg.port).await
}

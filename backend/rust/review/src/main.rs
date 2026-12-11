//! review: flashcards for the words a learner meets, scheduled with FSRS.
//!
//! Cards point at catalog words (content is fetched and cached, not copied). The queue gives due
//! cards first, then new ones up to the learner's daily limit, each with the four next intervals.
//! Finishing a lesson (`practice.lesson-completed`) adds its new words; every rating publishes
//! `review.card-reviewed`.

use std::{sync::Arc, time::Duration};

use common::{auth, config, db, events as bus, http};
use sqlx::migrate::Migrator;

mod cards;
mod events;
mod peers;
mod routes;
mod scheduling;

#[cfg(test)]
mod flow_tests;

static MIGRATOR: Migrator = sqlx::migrate!();

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config::ServiceConfig::from_env("review")?;
    let _telemetry = common::telemetry::init(&cfg.service_name)?;

    let pool = db::connect(config::postgres("reviewdb")?).await?;
    db::migrate(&pool, &MIGRATOR).await?;
    let nats = common::nats::connect(&config::nats_url("nats")?, &cfg.service_name).await?;
    let js = async_nats::jetstream::new(nats.clone());
    let validator = Arc::new(auth::JwtValidator::new(auth::AuthConfig::from_env()?)?);
    let catalog = peers::Catalog::from_env()?;

    tokio::spawn(bus::run_outbox_relay(
        pool.clone(),
        js.clone(),
        "review".into(),
        Duration::from_secs(1),
    ));
    tokio::spawn(events::consume(pool.clone(), js.clone(), "practice"));
    tokio::spawn(events::consume(pool.clone(), js.clone(), "identity"));
    tokio::spawn(events::consume(pool.clone(), js, "learner"));

    let app = routes::router(routes::AppState {
        pool: pool.clone(),
        catalog,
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

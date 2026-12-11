//! progress: XP, daily goals, streaks, time, accuracy, the activity heatmap and skill scores.
//!
//! Turns `practice.lesson-completed`, `practice.exam-finished` and `review.card-reviewed` into a
//! ledger bucketed by the learner's local date, and publishes `progress.daily-xp-changed`,
//! `progress.daily-goal-reached` and `progress.streak-changed` for achievements and notifications.

use std::{sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, routing::get};
use common::{
    auth::{self, AuthUser},
    config, db, events as bus, http,
};
use sqlx::{PgPool, migrate::Migrator};

mod events;
mod ledger;
mod skills;
mod streak;

#[cfg(test)]
mod flow_tests;

static MIGRATOR: Migrator = sqlx::migrate!();

/// Daily goal until the learner picks one (phase 6: Casual 10, Regular 30, Serious 50, Intense 80).
pub const DEFAULT_GOAL_XP: i32 = 30;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config::ServiceConfig::from_env("progress")?;
    let _telemetry = common::telemetry::init(&cfg.service_name)?;

    let pool = db::connect(config::postgres("progressdb")?).await?;
    db::migrate(&pool, &MIGRATOR).await?;
    let nats = common::nats::connect(&config::nats_url("nats")?, &cfg.service_name).await?;
    let js = async_nats::jetstream::new(nats.clone());
    let validator = Arc::new(auth::JwtValidator::new(auth::AuthConfig::from_env()?)?);

    tokio::spawn(bus::run_outbox_relay(
        pool.clone(),
        js.clone(),
        "progress".into(),
        Duration::from_secs(1),
    ));
    for producer in ["practice", "review", "identity", "learner"] {
        tokio::spawn(events::consume(pool.clone(), js.clone(), producer));
    }

    // Every route needs a signed-in user (the extractor answers 401); health endpoints are added
    // by `with_defaults`, outside this router.
    let app = Router::new()
        .route("/", get(|_: AuthUser| async { "Hello from progress" }))
        .route("/me", get(me))
        .route("/pings/count", get(pings_count))
        .with_state(pool.clone())
        .layer(auth::layer(validator));
    let app = http::with_defaults(
        app,
        http::Health {
            db: Some(pool),
            nats: Some(nats),
        },
    );

    http::serve(app, cfg.port).await
}

/// Who the gateway says is calling (proves the forwarded token is accepted).
async fn me(user: AuthUser) -> Json<serde_json::Value> {
    Json(serde_json::json!({ "userId": user.id, "locale": user.locale }))
}

async fn pings_count(
    _: AuthUser,
    State(pool): State<PgPool>,
) -> Result<Json<serde_json::Value>, http::Problem> {
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pings_received")
        .fetch_one(&pool)
        .await?;
    Ok(Json(serde_json::json!({ "count": count })))
}

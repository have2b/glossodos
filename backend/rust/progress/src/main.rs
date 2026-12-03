use std::{sync::Arc, time::Duration};

use axum::{Json, Router, extract::State, routing::get};
use common::{
    auth::{self, AuthUser},
    config, db, events, http,
};
use serde::Deserialize;
use sqlx::{PgPool, migrate::Migrator};

static MIGRATOR: Migrator = sqlx::migrate!();

/// `learner.ping` v1 (schema: contracts/events/learner/ping.v1.json).
#[derive(Debug, Deserialize)]
struct Ping {
    message: String,
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config::ServiceConfig::from_env("progress")?;
    let _telemetry = common::telemetry::init(&cfg.service_name)?;

    let pool = db::connect(config::postgres("progressdb")?).await?;
    db::migrate(&pool, &MIGRATOR).await?;
    let nats = common::nats::connect(&config::nats_url("nats")?, &cfg.service_name).await?;
    let js = async_nats::jetstream::new(nats.clone());
    let validator = Arc::new(auth::JwtValidator::new(auth::AuthConfig::from_env()?)?);

    // Progress publishes nothing yet, but its relay is ready for phase 5's events.
    tokio::spawn(events::run_outbox_relay(
        pool.clone(),
        js.clone(),
        "progress".into(),
        Duration::from_secs(1),
    ));
    tokio::spawn(consume_learner_events(pool.clone(), js));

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

async fn consume_learner_events(pool: PgPool, js: async_nats::jetstream::Context) {
    let stream = events::stream_for("learner");
    let result = events::consume(js, &stream, "progress", |envelope| {
        let pool = pool.clone();
        async move {
            match (envelope.kind.as_str(), envelope.version) {
                ("learner.ping", 1) => {
                    let ping: Ping = envelope.data_as()?;
                    let mut tx = pool.begin().await?;
                    if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                        sqlx::query(
                            "INSERT INTO pings_received (event_id, message) VALUES ($1, $2)",
                        )
                        .bind(envelope.id)
                        .bind(&ping.message)
                        .execute(&mut *tx)
                        .await?;
                        tracing::info!(id = %envelope.id, message = %ping.message, "ping received");
                    } else {
                        tracing::info!(id = %envelope.id, "duplicate ping ignored");
                    }
                    tx.commit().await?;
                }
                (kind, version) => tracing::debug!(kind, version, "ignoring event"),
            }
            Ok(())
        }
    })
    .await;
    if let Err(error) = result {
        tracing::error!(error = %format!("{error:#}"), "learner event consumer stopped");
    }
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

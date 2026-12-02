use axum::{Router, routing::get};
use common::{config, db, http, telemetry};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cfg = config::ServiceConfig::from_env("progress")?;
    let _telemetry = telemetry::init(&cfg.service_name)?;

    let pool = db::connect(config::postgres("progressdb")?).await?;
    let nats = common::nats::connect(&config::nats_url("nats")?, &cfg.service_name).await?;

    let app = Router::new().route("/", get(|| async { "Hello from progress" }));
    let app = http::with_defaults(
        app,
        http::Health {
            db: Some(pool),
            nats: Some(nats),
        },
    );

    http::serve(app, cfg.port).await
}

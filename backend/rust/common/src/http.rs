//! axum defaults shared by every service: health endpoints, request tracing and metrics, problem
//! details (RFC 7807, same shape as ASP.NET Core) and graceful shutdown.

use std::{sync::LazyLock, time::Instant};

use axum::{
    Json, Router,
    extract::{MatchedPath, Request},
    http::{StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use opentelemetry::{
    KeyValue,
    metrics::{Histogram, Meter},
};
use serde::Serialize;
use sqlx::PgPool;
use tower_http::trace::TraceLayer;

/// What `/health` checks. `/alive` only checks that the process answers.
#[derive(Clone, Default)]
pub struct Health {
    pub db: Option<PgPool>,
    pub nats: Option<async_nats::Client>,
}

impl Health {
    async fn check(&self) -> Result<(), String> {
        if let Some(db) = &self.db {
            sqlx::query("SELECT 1")
                .execute(db)
                .await
                .map_err(|e| format!("postgres: {e}"))?;
        }
        if let Some(nats) = &self.nats
            && nats.connection_state() != async_nats::connection::State::Connected
        {
            return Err(format!("nats: {}", nats.connection_state()));
        }
        Ok(())
    }
}

/// Adds request tracing and metrics to `router`, then `/health` and `/alive` (added after the
/// layers so health probes create neither spans nor data points, like the .NET ServiceDefaults
/// filter).
pub fn with_defaults(router: Router, health: Health) -> Router {
    static DURATION: LazyLock<Histogram<f64>> =
        LazyLock::new(|| request_duration(&crate::telemetry::meter("common::http")));
    with_metrics(router, DURATION.clone())
        .layer(TraceLayer::new_for_http())
        .route(
            "/health",
            get(move || {
                let health = health.clone();
                async move {
                    match health.check().await {
                        Ok(()) => (StatusCode::OK, "Healthy").into_response(),
                        Err(reason) => {
                            tracing::warn!(%reason, "health check failed");
                            (StatusCode::SERVICE_UNAVAILABLE, "Unhealthy").into_response()
                        }
                    }
                }
            }),
        )
        .route("/alive", get(|| async { "Healthy" }))
}

/// `http.server.request.duration` as ASP.NET Core emits it (seconds, same bucket boundaries), so
/// one dashboard query covers .NET and Rust.
fn request_duration(meter: &Meter) -> Histogram<f64> {
    meter
        .f64_histogram("http.server.request.duration")
        .with_unit("s")
        .with_description("Duration of HTTP server requests.")
        .with_boundaries(vec![
            0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1.0, 2.5, 5.0, 7.5, 10.0,
        ])
        .build()
}

/// Records every request's duration with its method, route template (`/sessions/{id}`, never
/// the raw path, which would hold ids) and status code. Unmatched requests carry no route.
fn with_metrics(router: Router, duration: Histogram<f64>) -> Router {
    router.layer(middleware::from_fn(move |req: Request, next: Next| {
        let duration = duration.clone();
        async move {
            let start = Instant::now();
            let method = req.method().as_str().to_owned();
            let route = req
                .extensions()
                .get::<MatchedPath>()
                .map(|p| p.as_str().to_owned());
            let res = next.run(req).await;
            let mut attributes = vec![
                KeyValue::new("http.request.method", method),
                KeyValue::new(
                    "http.response.status_code",
                    i64::from(res.status().as_u16()),
                ),
            ];
            if let Some(route) = route {
                attributes.push(KeyValue::new("http.route", route));
            }
            duration.record(start.elapsed().as_secs_f64(), &attributes);
            res
        }
    }))
}

/// Serves `router` on `0.0.0.0:port` until Ctrl+C or SIGTERM.
pub async fn serve(router: Router, port: u16) -> anyhow::Result<()> {
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    tracing::info!(address = %listener.local_addr()?, "listening");
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {},
        () = terminate => {},
    }
}

/// RFC 7807 problem details, serialized like ASP.NET Core's `ProblemDetails`.
#[derive(Debug, Clone, Serialize)]
pub struct Problem {
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    pub status: u16,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    /// Machine-readable reason (`locked`, `catalog-unavailable`...), a top-level extension like
    /// the .NET services' `extensions["code"]`; the frontend switches on it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
}

impl Problem {
    pub fn new(status: StatusCode, detail: impl Into<Option<String>>) -> Self {
        Self {
            kind: "about:blank".into(),
            title: status.canonical_reason().unwrap_or("Error").into(),
            status: status.as_u16(),
            detail: detail.into(),
            code: None,
        }
    }

    /// `Problem::new(StatusCode::FORBIDDEN, None).with_code("locked")`
    pub fn with_code(mut self, code: impl Into<String>) -> Self {
        self.code = Some(code.into());
        self
    }

    pub fn not_found(detail: impl Into<String>) -> Self {
        Self::new(StatusCode::NOT_FOUND, Some(detail.into()))
    }

    pub fn internal() -> Self {
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, None)
    }
}

impl IntoResponse for Problem {
    fn into_response(self) -> Response {
        let status = StatusCode::from_u16(self.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
        (
            status,
            [(header::CONTENT_TYPE, "application/problem+json")],
            Json(self),
        )
            .into_response()
    }
}

/// Unexpected errors become a 500 problem; the details go to the logs, not the client.
impl From<anyhow::Error> for Problem {
    fn from(error: anyhow::Error) -> Self {
        tracing::error!(error = %format!("{error:#}"), "request failed");
        Self::internal()
    }
}

impl From<sqlx::Error> for Problem {
    fn from(error: sqlx::Error) -> Self {
        anyhow::Error::from(error).into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::{Body, to_bytes};
    use axum::http::Request;
    use tower::ServiceExt;

    #[tokio::test]
    async fn health_and_alive_answer_without_dependencies() {
        let app = with_defaults(Router::new(), Health::default());
        for path in ["/health", "/alive"] {
            let res = app
                .clone()
                .oneshot(Request::get(path).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "{path}");
        }
    }

    #[tokio::test]
    async fn requests_are_measured_by_route_template() {
        use opentelemetry::metrics::MeterProvider as _;
        use opentelemetry_sdk::metrics::{
            InMemoryMetricExporter, SdkMeterProvider,
            data::{AggregatedMetrics, MetricData},
        };

        let exporter = InMemoryMetricExporter::default();
        let provider = SdkMeterProvider::builder()
            .with_periodic_exporter(exporter.clone())
            .build();
        let duration = request_duration(&provider.meter("test"));
        let router = Router::new().route("/sessions/{id}", get(|| async { "ok" }));
        let app = with_metrics(router, duration).route("/alive", get(|| async { "Healthy" }));
        for path in ["/sessions/a1", "/sessions/b2", "/alive"] {
            let res = app
                .clone()
                .oneshot(Request::get(path).body(Body::empty()).unwrap())
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK, "{path}");
        }
        provider.force_flush().unwrap();

        let metrics = exporter.get_finished_metrics().unwrap();
        let metric = metrics
            .iter()
            .flat_map(|r| r.scope_metrics())
            .flat_map(|s| s.metrics())
            .find(|m| m.name() == "http.server.request.duration")
            .expect("the histogram is exported");
        assert_eq!(metric.unit(), "s");
        let AggregatedMetrics::F64(MetricData::Histogram(histogram)) = metric.data() else {
            panic!("not an f64 histogram");
        };
        // One series: both ids share the template, and /alive is not measured.
        let points: Vec<_> = histogram.data_points().collect();
        assert_eq!(points.len(), 1);
        assert_eq!(points[0].count(), 2);
        let mut attributes: Vec<_> = points[0]
            .attributes()
            .map(|kv| format!("{}={}", kv.key, kv.value))
            .collect();
        attributes.sort();
        assert_eq!(
            attributes,
            [
                "http.request.method=GET",
                "http.response.status_code=200",
                "http.route=/sessions/{id}",
            ]
        );
    }

    #[tokio::test]
    async fn problem_serializes_like_aspnet() {
        let res = Problem::not_found("no such course").into_response();
        assert_eq!(res.status(), StatusCode::NOT_FOUND);
        assert_eq!(
            res.headers()[header::CONTENT_TYPE],
            "application/problem+json"
        );
        let body: serde_json::Value =
            serde_json::from_slice(&to_bytes(res.into_body(), 1024).await.unwrap()).unwrap();
        assert_eq!(
            body,
            serde_json::json!({ "type": "about:blank", "title": "Not Found", "status": 404, "detail": "no such course" })
        );
    }

    #[tokio::test]
    async fn problem_code_is_a_top_level_extension() {
        let res = Problem::new(StatusCode::FORBIDDEN, None)
            .with_code("locked")
            .into_response();
        let body: serde_json::Value =
            serde_json::from_slice(&to_bytes(res.into_body(), 1024).await.unwrap()).unwrap();
        assert_eq!(
            body,
            serde_json::json!({ "type": "about:blank", "title": "Forbidden", "status": 403, "code": "locked" })
        );
    }
}

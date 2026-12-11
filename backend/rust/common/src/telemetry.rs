//! Logging, tracing and metrics, exported to the Aspire dashboard over OTLP when it's configured.
//!
//! Aspire sets `OTEL_EXPORTER_OTLP_ENDPOINT` (HTTPS gRPC with the dev certificate),
//! `OTEL_EXPORTER_OTLP_HEADERS` (the dashboard API key), `OTEL_SERVICE_NAME` and
//! `OTEL_RESOURCE_ATTRIBUTES`; the OpenTelemetry SDK reads them all from the environment.
//! The dev certificate is trusted through `OTEL_EXPORTER_OTLP_CERTIFICATE` (the standard OTel
//! variable for a CA file), which the AppHost points at Aspire's certificate bundle. The Rust
//! OTLP exporter doesn't read that variable itself, so [`tls_config`] does.
//!
//! In production the same variables point at Grafana Cloud, whose OTLP gateway only takes
//! OTLP/HTTP: `OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf` switches to the HTTP exporter, which
//! appends `/v1/traces`, `/v1/logs` and `/v1/metrics` to the endpoint and reads the headers itself.
//! `service.version` is the deployed commit (`RENDER_GIT_COMMIT`) when it's set.
//!
//! Metrics are read every `OTEL_METRIC_EXPORT_INTERVAL` ms (Aspire sets 1 s; 60 s otherwise),
//! cumulative, like the .NET services. Instruments come from [`meter`]; without `init` (as in tests)
//! they record into a no-op provider.

use opentelemetry::{KeyValue, global, trace::TracerProvider as _};
use opentelemetry_appender_tracing::layer::OpenTelemetryTracingBridge;
use opentelemetry_otlp::{
    LogExporter, MetricExporter, SpanExporter, WithExportConfig, WithTonicConfig,
    tonic_types::transport::{Certificate, ClientTlsConfig},
};
use opentelemetry_sdk::{
    Resource, logs::SdkLoggerProvider, metrics::SdkMeterProvider,
    propagation::TraceContextPropagator, trace::SdkTracerProvider,
};
use tracing_subscriber::{EnvFilter, Layer, layer::SubscriberExt, util::SubscriberInitExt};

/// Keeps the exporters alive; flushes and shuts them down on drop.
#[must_use = "telemetry stops exporting when this guard is dropped"]
pub struct Telemetry {
    tracer_provider: Option<SdkTracerProvider>,
    logger_provider: Option<SdkLoggerProvider>,
    meter_provider: Option<SdkMeterProvider>,
}

/// A meter from the global provider, named after the module that records (`common::http`,
/// `common::db`, `common::events`). Instruments must be created after [`init`]: ones created
/// earlier stay bound to the no-op provider, so create them lazily.
pub fn meter(scope: &'static str) -> opentelemetry::metrics::Meter {
    global::meter(scope)
}

impl Drop for Telemetry {
    fn drop(&mut self) {
        if let Some(p) = self.tracer_provider.take() {
            let _ = p.shutdown();
        }
        if let Some(p) = self.logger_provider.take() {
            let _ = p.shutdown();
        }
        if let Some(p) = self.meter_provider.take() {
            let _ = p.shutdown();
        }
    }
}

/// Call this first in `main`. Installs the global `tracing` subscriber: console output (filtered by `RUST_LOG`, default
/// `info`) plus OTLP traces and logs when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
pub fn init(default_service_name: &str) -> anyhow::Result<Telemetry> {
    // `ring` as the process-wide rustls provider: reqwest (OTLP/HTTP) needs one installed, and
    // async-nats picks it up too. Err only means it's already installed.
    let _ = rustls::crypto::ring::default_provider().install_default();
    global::set_text_map_propagator(TraceContextPropagator::new());

    let console = tracing_subscriber::fmt::layer()
        .with_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")));

    let endpoint = std::env::var("OTEL_EXPORTER_OTLP_ENDPOINT")
        .ok()
        .filter(|e| !e.is_empty());
    let Some(endpoint) = endpoint else {
        tracing_subscriber::registry().with(console).try_init()?;
        return Ok(Telemetry {
            tracer_provider: None,
            logger_provider: None,
            meter_provider: None,
        });
    };

    let resource = resource(default_service_name);
    let (span_exporter, log_exporter, metric_exporter) = if uses_http() {
        (
            SpanExporter::builder().with_http().build()?,
            LogExporter::builder().with_http().build()?,
            MetricExporter::builder().with_http().build()?,
        )
    } else {
        let tls = if endpoint.starts_with("https://") {
            Some(tls_config()?)
        } else {
            None
        };
        let mut spans = SpanExporter::builder()
            .with_tonic()
            .with_endpoint(&endpoint);
        let mut logs = LogExporter::builder().with_tonic().with_endpoint(&endpoint);
        let mut metrics = MetricExporter::builder()
            .with_tonic()
            .with_endpoint(&endpoint);
        if let Some(tls) = tls {
            spans = spans.with_tls_config(tls.clone());
            logs = logs.with_tls_config(tls.clone());
            metrics = metrics.with_tls_config(tls);
        }
        (spans.build()?, logs.build()?, metrics.build()?)
    };

    let tracer_provider = SdkTracerProvider::builder()
        .with_resource(resource.clone())
        .with_batch_exporter(span_exporter)
        .build();
    global::set_tracer_provider(tracer_provider.clone());

    let meter_provider = SdkMeterProvider::builder()
        .with_resource(resource.clone())
        .with_periodic_exporter(metric_exporter)
        .build();
    global::set_meter_provider(meter_provider.clone());

    let logger_provider = SdkLoggerProvider::builder()
        .with_resource(resource)
        .with_batch_exporter(log_exporter)
        .build();

    let tracer = tracer_provider.tracer(default_service_name.to_owned());
    // The exporter's own transport logs must not be exported again (feedback loop).
    let otel_logs = OpenTelemetryTracingBridge::new(&logger_provider).with_filter(EnvFilter::new(
        "info,h2=off,hyper=off,hyper_util=off,tonic=off,tower=off,opentelemetry=off,opentelemetry_sdk=off",
    ));

    tracing_subscriber::registry()
        .with(console)
        .with(
            tracing_opentelemetry::layer()
                .with_tracer(tracer)
                .with_filter(EnvFilter::new("info")),
        )
        .with(otel_logs)
        .try_init()?;

    Ok(Telemetry {
        tracer_provider: Some(tracer_provider),
        logger_provider: Some(logger_provider),
        meter_provider: Some(meter_provider),
    })
}

/// `OTEL_EXPORTER_OTLP_PROTOCOL` is `http/protobuf` (Grafana Cloud). gRPC otherwise (Aspire).
fn uses_http() -> bool {
    std::env::var("OTEL_EXPORTER_OTLP_PROTOCOL").is_ok_and(|p| p.trim() == "http/protobuf")
}

/// System roots, plus the CA file in `OTEL_EXPORTER_OTLP_CERTIFICATE` if set.
fn tls_config() -> anyhow::Result<ClientTlsConfig> {
    let config = ClientTlsConfig::new().with_native_roots();
    match std::env::var("OTEL_EXPORTER_OTLP_CERTIFICATE")
        .ok()
        .filter(|p| !p.is_empty())
    {
        Some(path) => {
            let pem = std::fs::read(&path).map_err(|e| {
                anyhow::anyhow!("reading OTEL_EXPORTER_OTLP_CERTIFICATE `{path}`: {e}")
            })?;
            Ok(config.ca_certificate(Certificate::from_pem(pem)))
        }
        None => Ok(config),
    }
}

fn resource(default_service_name: &str) -> Resource {
    // Resource::builder() already reads OTEL_SERVICE_NAME and OTEL_RESOURCE_ATTRIBUTES.
    let mut builder = Resource::builder();
    if !std::env::var("OTEL_SERVICE_NAME").is_ok_and(|n| !n.is_empty()) {
        builder = builder.with_service_name(default_service_name.to_owned());
    }
    if let Some(commit) = std::env::var("RENDER_GIT_COMMIT")
        .ok()
        .filter(|c| !c.is_empty())
    {
        builder = builder.with_attribute(KeyValue::new("service.version", commit));
    }
    builder.build()
}

//! Messaging conventions shared with the .NET `Glossodos.Messaging` library.
//!
//! - Envelope (JSON): `{ id, type, version, occurredAt, userId, traceparent, data }`.
//! - Subject: `glossodos.<service>.<event>.v<version>`; `type` is `<service>.<event>`.
//! - One JetStream stream per producing service (`GLOSSODOS_<SERVICE>` on `glossodos.<service>.>`),
//!   one durable consumer per consuming service.
//! - Outbox: producers write the event in the same transaction as the state change; a relay
//!   publishes it (with `Nats-Msg-Id` = event id, so JetStream drops duplicates) and marks it sent.
//! - Inbox: consumers record handled event ids, so redelivery is harmless.
//! - Tracing: the W3C `traceparent` travels in a NATS header; consume spans join the producer's trace.

use std::{future::Future, time::Duration};

mod metrics;
pub use metrics::{OutboxSample, Outcome, SAMPLE_EVERY};

use async_nats::{
    HeaderMap,
    jetstream::{self, AckKind, consumer::pull, message::PublishMessage, stream},
};
use chrono::{DateTime, Utc};
use futures::StreamExt;
use opentelemetry::{
    global,
    propagation::{Extractor, Injector},
};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sqlx::{PgConnection, PgPool};
use tracing::Instrument;
use tracing_opentelemetry::OpenTelemetrySpanExt;
use uuid::Uuid;

/// The wire format of every event.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Envelope<T = serde_json::Value> {
    pub id: Uuid,
    #[serde(rename = "type")]
    pub kind: String,
    pub version: i32,
    pub occurred_at: DateTime<Utc>,
    pub user_id: Option<Uuid>,
    pub traceparent: Option<String>,
    pub data: T,
}

impl<T> Envelope<T> {
    /// A new envelope with a v7 id, stamped now, carrying the current trace context.
    pub fn new(kind: impl Into<String>, version: i32, data: T, user_id: Option<Uuid>) -> Self {
        Self {
            id: Uuid::now_v7(),
            kind: kind.into(),
            version,
            occurred_at: Utc::now(),
            user_id,
            traceparent: current_traceparent(),
            data,
        }
    }

    pub fn subject(&self) -> String {
        subject(&self.kind, self.version)
    }
}

impl Envelope {
    /// Deserializes `data` into the event's type.
    pub fn data_as<T: DeserializeOwned>(&self) -> serde_json::Result<T> {
        serde_json::from_value(self.data.clone())
    }
}

/// `glossodos.<type>.v<version>`, e.g. `glossodos.learner.ping.v1`.
pub fn subject(kind: &str, version: i32) -> String {
    format!("glossodos.{kind}.v{version}")
}

/// `GLOSSODOS_<SERVICE>`.
pub fn stream_for(service: &str) -> String {
    format!("GLOSSODOS_{}", service.to_uppercase())
}

/// `glossodos.<service>.>`.
pub fn all_subjects_for(service: &str) -> String {
    format!("glossodos.{service}.>")
}

/// Size cap of each producer stream (64 MiB; the oldest events go first). Hosted NATS (Synadia
/// Cloud) rejects streams without one, and events are small, so this holds a long backlog.
/// Must match `Subjects.StreamMaxBytes` in .NET: both sides create the same stream.
pub const STREAM_MAX_BYTES: i64 = 64 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------
// Outbox

/// Adds `envelope` to the outbox. Call inside the transaction that changes the state.
pub async fn add_to_outbox<T: Serialize>(
    conn: &mut PgConnection,
    envelope: &Envelope<T>,
) -> Result<(), sqlx::Error> {
    let payload = serde_json::to_value(envelope).map_err(|e| sqlx::Error::Encode(Box::new(e)))?;
    sqlx::query(
        "INSERT INTO outbox_messages (id, subject, type, version, payload, traceparent, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(envelope.id)
    .bind(envelope.subject())
    .bind(&envelope.kind)
    .bind(envelope.version)
    .bind(payload)
    .bind(&envelope.traceparent)
    .bind(envelope.occurred_at)
    .execute(conn)
    .await?;
    Ok(())
}

/// Publishes unsent outbox rows of `service` forever (until the task is dropped). Backs off while
/// publishing fails (NATS unreachable), and prunes sent rows now and then.
pub async fn run_outbox_relay(
    pool: PgPool,
    js: jetstream::Context,
    service: String,
    poll: Duration,
) {
    ensure_stream(&js, &service).await;
    metrics::init();
    let mut failures = 0u32;
    let mut last_prune: Option<std::time::Instant> = None;
    let mut last_sample: Option<std::time::Instant> = None;
    loop {
        if last_sample.is_none_or(|at| at.elapsed() >= SAMPLE_EVERY) {
            match sample_outbox(&pool).await {
                Ok(sample) => metrics::record_outbox(&service, sample),
                Err(error) => tracing::warn!(%error, "counting unsent outbox rows failed"),
            }
            last_sample = Some(std::time::Instant::now());
        }
        if last_prune.is_none_or(|at| at.elapsed() >= PRUNE_EVERY) {
            match prune_outbox(&pool, OUTBOX_KEEP).await {
                Ok(0) => {}
                Ok(n) => tracing::info!(rows = n, "pruned sent outbox messages"),
                Err(error) => tracing::warn!(%error, "pruning the outbox failed"),
            }
            last_prune = Some(std::time::Instant::now());
        }
        match relay_batch(&pool, &js, 100).await {
            Ok(RelayResult { sent: 0, failed: 0 }) => {
                failures = 0;
                tokio::time::sleep(poll).await;
            }
            Ok(RelayResult { sent: 0, .. }) => {
                failures += 1;
                tokio::time::sleep(relay_backoff(poll, failures)).await;
            }
            Ok(_) => failures = 0,
            Err(error) => {
                failures += 1;
                tracing::error!(error = %format!("{error:#}"), "outbox relay iteration failed");
                tokio::time::sleep(relay_backoff(poll, failures)).await;
            }
        }
    }
}

/// The relay's longest wait between attempts while publishing fails.
pub const RELAY_MAX_BACKOFF: Duration = Duration::from_secs(30);

/// Sent outbox rows are kept this long (for debugging), then deleted: their payloads can name users.
pub const OUTBOX_KEEP: Duration = Duration::from_secs(7 * 24 * 60 * 60);

const PRUNE_EVERY: Duration = Duration::from_secs(60 * 60);

/// The wait after `failures` failed rounds in a row: the poll interval, doubled each time, at most
/// [`RELAY_MAX_BACKOFF`]. Same as .NET `OutboxRelay.Backoff`.
pub fn relay_backoff(poll: Duration, failures: u32) -> Duration {
    poll.saturating_mul(2u32.saturating_pow(failures.min(16)))
        .min(RELAY_MAX_BACKOFF)
}

/// Deletes outbox rows sent more than `keep` ago; returns how many.
pub async fn prune_outbox(pool: &PgPool, keep: Duration) -> Result<u64, sqlx::Error> {
    let result = sqlx::query(
        "DELETE FROM outbox_messages WHERE sent_at IS NOT NULL AND sent_at < now() - make_interval(secs => $1)",
    )
    .bind(keep.as_secs_f64())
    .execute(pool)
    .await?;
    Ok(result.rows_affected())
}

/// What one relay round did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RelayResult {
    pub sent: usize,
    pub failed: usize,
}

async fn ensure_stream(js: &jetstream::Context, service: &str) {
    let config = stream::Config {
        name: stream_for(service),
        subjects: vec![all_subjects_for(service)],
        max_bytes: STREAM_MAX_BYTES,
        ..Default::default()
    };
    while let Err(error) = js.get_or_create_stream(config.clone()).await {
        tracing::warn!(%error, service, "could not set up the JetStream stream; retrying");
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

#[derive(sqlx::FromRow)]
struct OutboxRow {
    id: Uuid,
    subject: String,
    payload: serde_json::Value,
    traceparent: Option<String>,
}

/// Counts unsent rows and how long the oldest has waited (for the outbox gauges).
pub async fn sample_outbox(pool: &PgPool) -> Result<OutboxSample, sqlx::Error> {
    let (pending, oldest_age_secs): (i64, f64) = sqlx::query_as(
        "SELECT count(*), COALESCE(EXTRACT(EPOCH FROM now() - min(created_at)), 0)::float8
         FROM outbox_messages WHERE sent_at IS NULL",
    )
    .fetch_one(pool)
    .await?;
    Ok(OutboxSample {
        pending,
        oldest_age_secs: oldest_age_secs.max(0.0),
    })
}

/// Publishes one batch (locked with `FOR UPDATE SKIP LOCKED`, so several instances can run).
pub async fn relay_batch(
    pool: &PgPool,
    js: &jetstream::Context,
    limit: i64,
) -> anyhow::Result<RelayResult> {
    let mut tx = pool.begin().await?;
    let rows: Vec<OutboxRow> = sqlx::query_as(
        "SELECT id, subject, payload, traceparent FROM outbox_messages
         WHERE sent_at IS NULL ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED",
    )
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;

    let mut sent = 0;
    let mut failed = 0;
    for row in rows {
        let span = tracing::info_span!(
            "publish",
            otel.name = %format!("{} publish", row.subject),
            otel.kind = "producer",
            messaging.system = "nats",
            messaging.destination.name = %row.subject,
            messaging.message.id = %row.id,
        );
        if let Some(parent) = row.traceparent.as_deref().map(context_from_traceparent) {
            let _ = span.set_parent(parent);
        }
        let result = async {
            let mut headers = HeaderMap::new();
            inject_current_context(&mut headers);
            js.send_publish(
                row.subject.clone(),
                PublishMessage::build()
                    .payload(serde_json::to_vec(&row.payload)?.into())
                    .message_id(row.id.to_string())
                    .headers(headers),
            )
            .await?
            .await?;
            anyhow::Ok(())
        }
        .instrument(span)
        .await;

        match result {
            Ok(()) => {
                sqlx::query(
                    "UPDATE outbox_messages SET sent_at = now(), last_error = NULL WHERE id = $1",
                )
                .bind(row.id)
                .execute(&mut *tx)
                .await?;
                sent += 1;
                metrics::published(&row.subject);
            }
            Err(error) => {
                tracing::warn!(id = %row.id, subject = %row.subject, error = %format!("{error:#}"), "publish failed");
                sqlx::query("UPDATE outbox_messages SET attempts = attempts + 1, last_error = $2 WHERE id = $1")
                    .bind(row.id)
                    .bind(error.to_string())
                    .execute(&mut *tx)
                    .await?;
                failed += 1;
            }
        }
    }
    tx.commit().await?;
    Ok(RelayResult { sent, failed })
}

// ---------------------------------------------------------------------------------------------
// Inbox

/// Records that `event_id` was handled. Returns `false` if it already was (skip it).
/// Call inside the transaction that applies the event's effects.
pub async fn mark_processed(
    conn: &mut PgConnection,
    event_id: Uuid,
    kind: &str,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO inbox_messages (event_id, type, processed_at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING",
    )
    .bind(event_id)
    .bind(kind)
    .execute(conn)
    .await?;
    let first = result.rows_affected() == 1;
    if !first {
        metrics::mark_duplicate();
    }
    Ok(first)
}

// ---------------------------------------------------------------------------------------------
// Consumer

/// Deliveries of one message before it goes to the dead-letter stream. Same as .NET `RetryPolicy`.
pub const MAX_DELIVERIES: i64 = 8;

/// Waits before redelivery 2, 3, …, 8 (the first delivery is immediate).
const RETRY_DELAYS: [Duration; 7] = [
    Duration::from_secs(2),
    Duration::from_secs(5),
    Duration::from_secs(15),
    Duration::from_secs(30),
    Duration::from_secs(60),
    Duration::from_secs(120),
    Duration::from_secs(300),
];

/// Messages no consumer could handle, kept for a look (and a manual replay) for 30 days.
pub const DLQ_STREAM: &str = "GLOSSODOS_DLQ";
pub const DLQ_MAX_BYTES: i64 = 16 * 1024 * 1024;
pub const DLQ_MAX_AGE: Duration = Duration::from_secs(30 * 24 * 60 * 60);

/// `glossodos.dlq.<durable>`: which consumer gave up on the message.
pub fn dead_letter_subject(durable: &str) -> String {
    format!("glossodos.dlq.{durable}")
}

/// What to do after handling failed on delivery `delivered` (1 for the first).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AfterFailure {
    Retry(Duration),
    DeadLetter,
}

pub fn after_failure(delivered: i64) -> AfterFailure {
    if delivered >= MAX_DELIVERIES {
        return AfterFailure::DeadLetter;
    }
    let i = (delivered.max(1) - 1) as usize;
    AfterFailure::Retry(RETRY_DELAYS[i.min(RETRY_DELAYS.len() - 1)])
}

async fn ensure_dead_letter_stream(js: &jetstream::Context) {
    let config = stream::Config {
        name: DLQ_STREAM.to_owned(),
        subjects: vec!["glossodos.dlq.>".to_owned()],
        max_bytes: DLQ_MAX_BYTES,
        max_age: DLQ_MAX_AGE,
        ..Default::default()
    };
    while let Err(error) = js.get_or_create_stream(config.clone()).await {
        tracing::warn!(%error, "could not set up the dead-letter stream; retrying");
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
}

/// Copies `message` to the dead-letter stream with why it failed. The id makes a repeat a no-op.
async fn dead_letter(
    js: &jetstream::Context,
    durable: &str,
    message: &jetstream::Message,
    deliveries: i64,
    error: &str,
) -> anyhow::Result<()> {
    let mut headers = message.headers.clone().unwrap_or_default();
    headers.insert("Glossodos-Original-Subject", message.subject.as_str());
    headers.insert("Glossodos-Deliveries", deliveries.to_string().as_str());
    let error: String = error.chars().take(500).collect();
    headers.insert("Glossodos-Error", error.replace(['\r', '\n'], " ").as_str());
    let id = match message.info() {
        Ok(info) => format!("{durable}:{}:{}", info.stream, info.stream_sequence),
        Err(_) => format!("{durable}:{}", Uuid::now_v7()),
    };
    js.send_publish(
        dead_letter_subject(durable),
        PublishMessage::build()
            .payload(message.payload.clone())
            .message_id(id)
            .headers(headers),
    )
    .await?
    .await?;
    Ok(())
}

/// Asks JetStream every [`SAMPLE_EVERY`] how many messages wait for `durable` (its lag).
async fn sample_lag(mut consumer: jetstream::consumer::Consumer<pull::Config>, durable: String) {
    loop {
        if let Ok(info) = consumer.info().await {
            metrics::record_consumer_pending(&durable, info.num_pending);
        }
        tokio::time::sleep(SAMPLE_EVERY).await;
    }
}

/// Stops the lag sampler when `consume` returns.
struct SampleLag(tokio::task::JoinHandle<()>);

impl Drop for SampleLag {
    fn drop(&mut self) {
        self.0.abort();
    }
}

/// Consumes `stream` with the durable consumer `durable`, calling `handler` for each event inside
/// a span that continues the producer's trace. Acks on success; on failure, asks for redelivery
/// after a growing delay ([`after_failure`]), and after [`MAX_DELIVERIES`] (or at once for a message
/// that isn't an envelope) moves it to the dead-letter stream. Waits for the stream to exist (the
/// producer creates it). Runs until the subscription ends.
pub async fn consume<H, Fut>(
    js: jetstream::Context,
    stream: &str,
    durable: &str,
    handler: H,
) -> anyhow::Result<()>
where
    H: Fn(Envelope) -> Fut,
    Fut: Future<Output = anyhow::Result<()>>,
{
    let stream_handle = loop {
        match js.get_stream(stream).await {
            Ok(s) => break s,
            Err(error) => {
                tracing::info!(stream, %error, "waiting for stream");
                tokio::time::sleep(Duration::from_secs(2)).await;
            }
        }
    };
    let consumer = stream_handle
        .get_or_create_consumer(
            durable,
            pull::Config {
                durable_name: Some(durable.to_owned()),
                ack_policy: jetstream::consumer::AckPolicy::Explicit,
                ..Default::default()
            },
        )
        .await?;
    ensure_dead_letter_stream(&js).await;
    metrics::init();
    let _lag = SampleLag(tokio::spawn(sample_lag(
        consumer.clone(),
        durable.to_owned(),
    )));
    tracing::info!(stream, durable, "consuming");

    let mut messages = consumer.messages().await?;
    while let Some(message) = messages.next().await {
        let message = match message {
            Ok(m) => m,
            Err(error) => {
                tracing::warn!(%error, "receiving message failed");
                continue;
            }
        };
        let subject = message.subject.to_string();
        let span = tracing::info_span!(
            "process",
            otel.name = %format!("{subject} process"),
            otel.kind = "consumer",
            messaging.system = "nats",
            messaging.destination.name = %subject,
            messaging.consumer.group.name = durable,
            messaging.message.id = tracing::field::Empty,
        );
        if let Some(headers) = &message.headers {
            let _ = span.set_parent(global::get_text_map_propagator(|p| {
                p.extract(&NatsHeaders(headers))
            }));
        }

        let envelope: Result<Envelope, _> = serde_json::from_slice(&message.payload);
        let delivered = message.info().map(|i| i.delivered).unwrap_or(1);
        let started = std::time::Instant::now();
        let mut duplicate = false;
        let failure = match envelope {
            // Redelivering a message that isn't an envelope can never succeed.
            Err(error) => Some((
                AfterFailure::DeadLetter,
                format!("malformed envelope: {error}"),
            )),
            Ok(envelope) => {
                span.record("messaging.message.id", tracing::field::display(envelope.id));
                let (result, seen) =
                    metrics::watching_duplicates(handler(envelope).instrument(span.clone())).await;
                duplicate = seen;
                match result {
                    Ok(()) => None,
                    Err(error) => Some((after_failure(delivered), format!("{error:#}"))),
                }
            }
        };
        let outcome = match (&failure, duplicate) {
            (Some(_), _) => Outcome::Error,
            (None, true) => Outcome::Duplicate,
            (None, false) => Outcome::Ok,
        };
        metrics::consumed(&subject, started, outcome);

        let ack = match failure {
            None => message.ack().await,
            Some((AfterFailure::Retry(delay), error)) => {
                span.in_scope(|| {
                    tracing::error!(
                        error,
                        delivered,
                        ?delay,
                        "handling event failed; will retry"
                    )
                });
                message.ack_with(AckKind::Nak(Some(delay))).await
            }
            Some((AfterFailure::DeadLetter, error)) => {
                span.in_scope(|| {
                    tracing::error!(
                        error,
                        delivered,
                        "giving up on event; moving it to the dead-letter stream"
                    )
                });
                match dead_letter(&js, durable, &message, delivered, &error).await {
                    Ok(()) => {
                        metrics::dead_lettered(&subject, durable);
                        message.ack_with(AckKind::Term).await
                    }
                    // Keep it rather than lose it; try again later.
                    Err(dlq_error) => {
                        tracing::warn!(error = %format!("{dlq_error:#}"), "dead-lettering failed");
                        message
                            .ack_with(AckKind::Nak(Some(RETRY_DELAYS[RETRY_DELAYS.len() - 1])))
                            .await
                    }
                }
            }
        };
        if let Err(error) = ack {
            tracing::warn!(%error, "ack failed");
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Trace context propagation over NATS headers

struct NatsHeaders<'a>(&'a HeaderMap);

impl Extractor for NatsHeaders<'_> {
    fn get(&self, key: &str) -> Option<&str> {
        self.0.get(key).map(|v| v.as_str())
    }

    fn keys(&self) -> Vec<&str> {
        self.0.iter().map(|(k, _)| k.as_ref()).collect()
    }
}

struct NatsHeadersMut<'a>(&'a mut HeaderMap);

impl Injector for NatsHeadersMut<'_> {
    fn set(&mut self, key: &str, value: String) {
        self.0.insert(key, value.as_str());
    }
}

fn inject_current_context(headers: &mut HeaderMap) {
    let cx = tracing::Span::current().context();
    global::get_text_map_propagator(|p| p.inject_context(&cx, &mut NatsHeadersMut(headers)));
}

fn context_from_traceparent(traceparent: &str) -> opentelemetry::Context {
    struct One<'a>(&'a str);
    impl Extractor for One<'_> {
        fn get(&self, key: &str) -> Option<&str> {
            (key == "traceparent").then_some(self.0)
        }
        fn keys(&self) -> Vec<&str> {
            vec!["traceparent"]
        }
    }
    global::get_text_map_propagator(|p| p.extract(&One(traceparent)))
}

/// W3C `traceparent` of the current span, for events and outgoing HTTP calls.
pub(crate) fn current_traceparent() -> Option<String> {
    let mut map = std::collections::HashMap::new();
    let cx = tracing::Span::current().context();
    global::get_text_map_propagator(|p| p.inject_context(&cx, &mut map));
    map.remove("traceparent")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn naming_matches_dotnet() {
        assert_eq!(subject("learner.ping", 1), "glossodos.learner.ping.v1");
        assert_eq!(stream_for("learner"), "GLOSSODOS_LEARNER");
        assert_eq!(all_subjects_for("learner"), "glossodos.learner.>");
    }

    #[test]
    fn envelope_json_shape() {
        let json = r#"{
            "id": "0193a5b0-0000-7000-8000-000000000001",
            "type": "learner.ping",
            "version": 1,
            "occurredAt": "2026-12-03T10:00:00+00:00",
            "userId": null,
            "traceparent": "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01",
            "data": { "message": "hi" }
        }"#;
        let envelope: Envelope = serde_json::from_str(json).unwrap();
        assert_eq!(envelope.kind, "learner.ping");
        assert_eq!(envelope.subject(), "glossodos.learner.ping.v1");

        #[derive(Deserialize)]
        struct Ping {
            message: String,
        }
        assert_eq!(envelope.data_as::<Ping>().unwrap().message, "hi");

        let back = serde_json::to_value(&envelope).unwrap();
        for key in [
            "id",
            "type",
            "version",
            "occurredAt",
            "userId",
            "traceparent",
            "data",
        ] {
            assert!(back.get(key).is_some(), "missing {key}");
        }
    }

    #[test]
    fn retries_slow_down_then_dead_letter() {
        assert_eq!(
            after_failure(1),
            AfterFailure::Retry(Duration::from_secs(2))
        );
        assert_eq!(
            after_failure(2),
            AfterFailure::Retry(Duration::from_secs(5))
        );
        assert_eq!(
            after_failure(7),
            AfterFailure::Retry(Duration::from_secs(300))
        );
        assert_eq!(after_failure(MAX_DELIVERIES), AfterFailure::DeadLetter);
        assert_eq!(after_failure(MAX_DELIVERIES + 3), AfterFailure::DeadLetter);
        // A missing delivery count counts as the first.
        assert_eq!(
            after_failure(0),
            AfterFailure::Retry(Duration::from_secs(2))
        );
        assert_eq!(dead_letter_subject("progress"), "glossodos.dlq.progress");
    }

    #[test]
    fn the_relay_backs_off_up_to_thirty_seconds() {
        let poll = Duration::from_secs(1);
        assert_eq!(relay_backoff(poll, 0), poll);
        assert_eq!(relay_backoff(poll, 1), Duration::from_secs(2));
        assert_eq!(relay_backoff(poll, 4), Duration::from_secs(16));
        assert_eq!(relay_backoff(poll, 5), RELAY_MAX_BACKOFF);
        assert_eq!(relay_backoff(poll, 1000), RELAY_MAX_BACKOFF);
    }

    #[sqlx::test(migrations = "../progress/migrations")]
    #[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
    async fn only_old_sent_outbox_rows_are_pruned(pool: PgPool) {
        // Sent 8 days ago, sent yesterday, not sent yet.
        for days_ago in [Some(8), Some(1), None::<i32>] {
            sqlx::query(
                "INSERT INTO outbox_messages (id, subject, type, version, payload, created_at, sent_at)
                 VALUES ($1, 's', 't', 1, '{}', now() - interval '9 days',
                         now() - make_interval(days => $2))",
            )
            .bind(Uuid::now_v7())
            .bind(days_ago)
            .execute(&pool)
            .await
            .unwrap();
        }
        assert_eq!(prune_outbox(&pool, OUTBOX_KEEP).await.unwrap(), 1);
        let left: i64 = sqlx::query_scalar("SELECT count(*) FROM outbox_messages")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(left, 2);
    }

    /// Needs Postgres: runs with `DATABASE_URL` set (CI service container, or `sqlx` locally).
    #[sqlx::test(migrations = "../progress/migrations")]
    #[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
    async fn inbox_is_idempotent(pool: PgPool) {
        let id = Uuid::now_v7();
        let mut conn = pool.acquire().await.unwrap();
        assert!(mark_processed(&mut conn, id, "learner.ping").await.unwrap());
        assert!(!mark_processed(&mut conn, id, "learner.ping").await.unwrap());
    }

    #[sqlx::test(migrations = "../progress/migrations")]
    #[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
    async fn a_redelivered_event_is_counted_as_a_duplicate(pool: PgPool) {
        let id = Uuid::now_v7();
        let handle = || async {
            let mut conn = pool.acquire().await.unwrap();
            mark_processed(&mut conn, id, "learner.ping").await.unwrap()
        };
        assert_eq!(metrics::watching_duplicates(handle()).await, (true, false));
        assert_eq!(metrics::watching_duplicates(handle()).await, (false, true));
    }

    #[sqlx::test(migrations = "../progress/migrations")]
    #[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
    async fn the_outbox_sample_counts_unsent_rows(pool: PgPool) {
        let empty = sample_outbox(&pool).await.unwrap();
        assert_eq!(
            empty,
            OutboxSample {
                pending: 0,
                oldest_age_secs: 0.0
            }
        );

        // Sent long ago, waiting for 2 minutes, waiting for 1 minute.
        for (age, sent) in [(600, true), (120, false), (60, false)] {
            sqlx::query(
                "INSERT INTO outbox_messages (id, subject, type, version, payload, created_at, sent_at)
                 VALUES ($1, 's', 't', 1, '{}', now() - make_interval(secs => $2),
                         CASE WHEN $3 THEN now() END)",
            )
            .bind(Uuid::now_v7())
            .bind(f64::from(age))
            .bind(sent)
            .execute(&pool)
            .await
            .unwrap();
        }
        let sample = sample_outbox(&pool).await.unwrap();
        assert_eq!(sample.pending, 2);
        assert!(
            (119.0..180.0).contains(&sample.oldest_age_secs),
            "{sample:?}"
        );
    }

    #[sqlx::test(migrations = "../progress/migrations")]
    #[ignore = "needs Postgres (DATABASE_URL); CI runs it with --include-ignored"]
    async fn outbox_rows_are_written(pool: PgPool) {
        let envelope = Envelope::new("progress.test", 1, serde_json::json!({ "n": 1 }), None);
        let mut tx = pool.begin().await.unwrap();
        add_to_outbox(&mut tx, &envelope).await.unwrap();
        tx.commit().await.unwrap();

        let (subject, sent): (String, Option<DateTime<Utc>>) =
            sqlx::query_as("SELECT subject, sent_at FROM outbox_messages WHERE id = $1")
                .bind(envelope.id)
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(subject, "glossodos.progress.test.v1");
        assert!(sent.is_none());
    }
}

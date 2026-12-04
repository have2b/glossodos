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

/// Publishes unsent outbox rows of `service` forever (until the task is dropped).
pub async fn run_outbox_relay(
    pool: PgPool,
    js: jetstream::Context,
    service: String,
    poll: Duration,
) {
    ensure_stream(&js, &service).await;
    loop {
        match relay_batch(&pool, &js, 100).await {
            Ok(0) => tokio::time::sleep(poll).await,
            Ok(_) => {}
            Err(error) => {
                tracing::error!(error = %format!("{error:#}"), "outbox relay iteration failed");
                tokio::time::sleep(poll).await;
            }
        }
    }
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

/// Publishes one batch (locked with `FOR UPDATE SKIP LOCKED`, so several instances can run).
pub async fn relay_batch(
    pool: &PgPool,
    js: &jetstream::Context,
    limit: i64,
) -> anyhow::Result<usize> {
    let mut tx = pool.begin().await?;
    let rows: Vec<OutboxRow> = sqlx::query_as(
        "SELECT id, subject, payload, traceparent FROM outbox_messages
         WHERE sent_at IS NULL ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED",
    )
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;

    let mut sent = 0;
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
            }
            Err(error) => {
                tracing::warn!(id = %row.id, subject = %row.subject, error = %format!("{error:#}"), "publish failed");
                sqlx::query("UPDATE outbox_messages SET attempts = attempts + 1, last_error = $2 WHERE id = $1")
                    .bind(row.id)
                    .bind(error.to_string())
                    .execute(&mut *tx)
                    .await?;
            }
        }
    }
    tx.commit().await?;
    Ok(sent)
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
    Ok(result.rows_affected() == 1)
}

// ---------------------------------------------------------------------------------------------
// Consumer

/// Consumes `stream` with the durable consumer `durable`, calling `handler` for each event inside
/// a span that continues the producer's trace. Acks on success; on failure, asks for redelivery
/// after a delay. Waits for the stream to exist (the producer creates it). Runs until the
/// subscription ends.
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

        let outcome = async {
            let envelope: Envelope = serde_json::from_slice(&message.payload)?;
            tracing::Span::current()
                .record("messaging.message.id", tracing::field::display(envelope.id));
            handler(envelope).await
        }
        .instrument(span.clone())
        .await;

        let ack = match outcome {
            Ok(()) => message.ack().await,
            Err(error) => {
                span.in_scope(|| tracing::error!(error = %format!("{error:#}"), "handling event failed; will retry"));
                message
                    .ack_with(AckKind::Nak(Some(Duration::from_secs(5))))
                    .await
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

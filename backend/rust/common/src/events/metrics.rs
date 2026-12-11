//! Messaging metrics, named like .NET's `Glossodos.Messaging` meter so one dashboard query covers
//! both languages: events published, consumed (by result) and dead-lettered, handling time, the
//! outbox backlog and each durable consumer's lag.

use std::{
    cell::Cell,
    collections::HashMap,
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};

use opentelemetry::{
    KeyValue,
    metrics::{Counter, Histogram},
};

/// How often the relay counts unsent rows and consumers ask JetStream for their backlog.
pub const SAMPLE_EVERY: Duration = Duration::from_secs(30);

/// The outbox at one moment: unsent rows and how long the oldest has waited (0 when none).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OutboxSample {
    pub pending: i64,
    pub oldest_age_secs: f64,
}

struct Instruments {
    published: Counter<u64>,
    consumed: Counter<u64>,
    duration: Histogram<f64>,
    dead_lettered: Counter<u64>,
}

static OUTBOX: Mutex<Option<(String, OutboxSample)>> = Mutex::new(None);
static CONSUMER_PENDING: LazyLock<Mutex<HashMap<String, u64>>> = LazyLock::new(Default::default);

// Created on first use, after `telemetry::init` (earlier instruments stay no-ops). The gauges
// report the latest sample, so an export never waits on Postgres or NATS.
static INSTRUMENTS: LazyLock<Instruments> = LazyLock::new(|| {
    let meter = crate::telemetry::meter("common::events");
    meter
        .i64_observable_gauge("glossodos.outbox.pending")
        .with_unit("{message}")
        .with_description("Outbox rows not yet published.")
        .with_callback(|gauge| {
            if let Some((service, sample)) = OUTBOX.lock().unwrap().as_ref() {
                gauge.observe(sample.pending, &[KeyValue::new("service", service.clone())]);
            }
        })
        .build();
    meter
        .f64_observable_gauge("glossodos.outbox.oldest_age")
        .with_unit("s")
        .with_description("Age of the oldest unpublished outbox row (0 when none).")
        .with_callback(|gauge| {
            if let Some((service, sample)) = OUTBOX.lock().unwrap().as_ref() {
                gauge.observe(
                    sample.oldest_age_secs,
                    &[KeyValue::new("service", service.clone())],
                );
            }
        })
        .build();
    meter
        .u64_observable_gauge("glossodos.consumer.pending")
        .with_unit("{message}")
        .with_description("Messages waiting for a durable consumer (JetStream num_pending).")
        .with_callback(|gauge| {
            for (consumer, pending) in CONSUMER_PENDING.lock().unwrap().iter() {
                gauge.observe(*pending, &[KeyValue::new("consumer", consumer.clone())]);
            }
        })
        .build();
    Instruments {
        published: meter
            .u64_counter("glossodos.events.published")
            .with_unit("{event}")
            .with_description("Events published from the outbox, by subject.")
            .build(),
        consumed: meter
            .u64_counter("glossodos.events.consumed")
            .with_unit("{event}")
            .with_description(
                "Events consumed, by subject and result: ok, error, or duplicate (a redelivery the inbox absorbed).",
            )
            .build(),
        duration: meter
            .f64_histogram("glossodos.events.consume.duration")
            .with_unit("s")
            .with_description("How long handling one event took, by subject.")
            .with_boundaries(vec![
                0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1.0, 2.5, 5.0, 7.5, 10.0,
            ])
            .build(),
        dead_lettered: meter
            .u64_counter("glossodos.events.dead_lettered")
            .with_unit("{event}")
            .with_description("Events a consumer gave up on, by subject and consumer.")
            .build(),
    }
});

/// Registers the instruments, so the gauges exist before the first event.
pub(super) fn init() {
    LazyLock::force(&INSTRUMENTS);
}

pub(super) fn published(subject: &str) {
    INSTRUMENTS
        .published
        .add(1, &[KeyValue::new("subject", subject.to_owned())]);
}

/// How handling one event ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Ok,
    Error,
    /// The handler found the event in its inbox: a redelivery, skipped.
    Duplicate,
}

impl Outcome {
    pub fn as_str(self) -> &'static str {
        match self {
            Outcome::Ok => "ok",
            Outcome::Error => "error",
            Outcome::Duplicate => "duplicate",
        }
    }
}

pub(super) fn consumed(subject: &str, started: Instant, outcome: Outcome) {
    let subject = KeyValue::new("subject", subject.to_owned());
    INSTRUMENTS.duration.record(
        started.elapsed().as_secs_f64(),
        std::slice::from_ref(&subject),
    );
    INSTRUMENTS
        .consumed
        .add(1, &[subject, KeyValue::new("result", outcome.as_str())]);
}

pub(super) fn dead_lettered(subject: &str, consumer: &str) {
    INSTRUMENTS.dead_lettered.add(
        1,
        &[
            KeyValue::new("subject", subject.to_owned()),
            KeyValue::new("consumer", consumer.to_owned()),
        ],
    );
}

pub(super) fn record_outbox(service: &str, sample: OutboxSample) {
    *OUTBOX.lock().unwrap() = Some((service.to_owned(), sample));
}

pub(super) fn record_consumer_pending(consumer: &str, pending: u64) {
    CONSUMER_PENDING
        .lock()
        .unwrap()
        .insert(consumer.to_owned(), pending);
}

tokio::task_local! {
    /// Set by `mark_processed` when the event is already in the inbox, so `consume` can count a
    /// duplicate without every handler having to report it.
    static DUPLICATE: Cell<bool>;
}

/// Runs a handler, telling whether it met the event in its inbox.
pub(super) async fn watching_duplicates<F: Future>(handler: F) -> (F::Output, bool) {
    DUPLICATE
        .scope(Cell::new(false), async {
            let output = handler.await;
            (output, DUPLICATE.with(Cell::get))
        })
        .await
}

pub(super) fn mark_duplicate() {
    let _ = DUPLICATE.try_with(|d| d.set(true));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_duplicate_is_seen_only_inside_its_handler() {
        let ((), seen) = watching_duplicates(async { mark_duplicate() }).await;
        assert!(seen);
        let ((), seen) = watching_duplicates(async {}).await;
        assert!(!seen);
        // Outside a handler (a route calling mark_processed) it is a no-op.
        mark_duplicate();
    }

    #[test]
    fn outcomes_are_named_like_dotnet() {
        let names: Vec<_> = [Outcome::Ok, Outcome::Error, Outcome::Duplicate]
            .into_iter()
            .map(Outcome::as_str)
            .collect();
        assert_eq!(names, ["ok", "error", "duplicate"]);
    }
}

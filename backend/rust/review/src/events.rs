//! Events review consumes (new words from lessons, settings, deleted accounts) and publishes
//! (ratings).
//!
//! Schemas: `backend/contracts/events/review/*.json` (a test checks [`CardReviewed`] against them).

use chrono::Utc;
use common::events::{self, Envelope};
use common::settings::SettingsChanged;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use uuid::Uuid;

use crate::cards::{self, Source};

/// `review.card-reviewed` v1: a card was rated. Progress turns it into XP, accuracy and time.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CardReviewed {
    pub user_id: Uuid,
    pub review_id: Uuid,
    pub course_id: String,
    pub card_id: Uuid,
    pub word_id: String,
    pub rating: u8,
    pub correct: bool,
    pub duration_ms: i32,
    /// `learning`, `review` or `relearning`.
    pub state: &'static str,
    /// On the learner's clock (RFC 3339 with offset).
    pub local_time: String,
}

impl CardReviewed {
    pub const KIND: &str = "review.card-reviewed";
}

/// `practice.lesson-completed` v1, the part review needs.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LessonCompleted {
    pub user_id: Uuid,
    pub course_id: String,
    pub new_word_ids: Vec<String>,
}

/// `identity.account-deleted` v1.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountDeleted {
    user_id: Uuid,
}

/// Applies one event in a transaction with the inbox, so a redelivered event changes nothing.
pub async fn handle(pool: &PgPool, envelope: Envelope) -> anyhow::Result<()> {
    match (envelope.kind.as_str(), envelope.version) {
        ("practice.lesson-completed", 1) => {
            let data: LessonCompleted = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                let created = cards::create(
                    &mut tx,
                    data.user_id,
                    &data.course_id,
                    &data.new_word_ids,
                    Source::Lesson,
                    Utc::now(),
                )
                .await?;
                tracing::info!(user = %data.user_id, created, "cards for a finished lesson");
            }
            tx.commit().await?;
        }
        (SettingsChanged::KIND, 1) => {
            let data: SettingsChanged = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                cards::update_prefs(
                    &mut tx,
                    data.user_id,
                    data.timezone.as_deref(),
                    data.new_cards_per_day,
                )
                .await?;
            }
            tx.commit().await?;
        }
        ("identity.account-deleted", 1) => {
            let data: AccountDeleted = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                let deleted = cards::delete_user(&mut tx, data.user_id).await?;
                tracing::info!(user = %data.user_id, deleted, "review data of a deleted account removed");
            }
            tx.commit().await?;
        }
        (kind, version) => tracing::debug!(kind, version, "ignoring event"),
    }
    Ok(())
}

/// Consumes `producer`'s stream with the durable consumer `review`. Runs until it ends.
pub async fn consume(pool: PgPool, js: async_nats::jetstream::Context, producer: &'static str) {
    let stream = events::stream_for(producer);
    let result = events::consume(js, &stream, "review", |envelope| {
        let pool = pool.clone();
        async move { handle(&pool, envelope).await }
    })
    .await;
    if let Err(error) = result {
        tracing::error!(producer, error = %format!("{error:#}"), "event consumer stopped");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn schema(dir: &str, file: &str) -> jsonschema::Validator {
        let path = format!(
            "{}/../../contracts/events/{dir}/{file}",
            env!("CARGO_MANIFEST_DIR")
        );
        let schema: Value =
            serde_json::from_str(&std::fs::read_to_string(&path).expect(&path)).unwrap();
        jsonschema::options()
            .should_validate_formats(true)
            .build(&schema)
            .unwrap()
    }

    #[test]
    fn card_reviewed_matches_its_schema() {
        let event = serde_json::to_value(CardReviewed {
            user_id: Uuid::now_v7(),
            review_id: Uuid::now_v7(),
            course_id: "de-a1".into(),
            card_id: Uuid::now_v7(),
            word_id: "de-bahnhof".into(),
            rating: 3,
            correct: true,
            duration_ms: 4200,
            state: "review",
            local_time: "2026-12-11T19:30:05+07:00".into(),
        })
        .unwrap();
        let validator = schema("review", "card-reviewed.v1.json");
        let errors: Vec<String> = validator
            .iter_errors(&event)
            .map(|e| e.to_string())
            .collect();
        assert!(errors.is_empty(), "{errors:#?}");
    }

    #[test]
    fn reads_what_practice_publishes() {
        // A payload valid against practice's schema deserializes into what review needs.
        let payload = serde_json::json!({
            "userId": Uuid::now_v7(), "sessionId": Uuid::now_v7(), "courseId": "de-a1",
            "stationId": "de-a1-am-bahnhof", "zoneId": "de-a1-zone-2", "correct": 4, "total": 5,
            "durationSec": 252, "xp": 20, "newWordIds": ["de-bahnhof", "de-fahrkarte"],
            "skillScores": { "reading": 1.0 }, "localTime": "2026-12-04T19:30:05+07:00"
        });
        assert!(schema("practice", "lesson-completed.v1.json").is_valid(&payload));
        let data: LessonCompleted = serde_json::from_value(payload).unwrap();
        assert_eq!(data.new_word_ids, ["de-bahnhof", "de-fahrkarte"]);
    }
}

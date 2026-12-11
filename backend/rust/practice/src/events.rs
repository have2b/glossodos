//! Events practice publishes, and those it consumes (deleted accounts, settings).
//!
//! Schemas: `backend/contracts/events/practice/*.json` (a test checks these structs against them).

use std::collections::BTreeMap;

use common::events::{self, Envelope};
use common::settings::SettingsChanged;
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use uuid::Uuid;

/// `practice.lesson-completed` v1: a lesson was finished. Learner moves the learner on; review,
/// progress and achievements follow in later phases.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LessonCompleted {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub course_id: String,
    pub station_id: String,
    pub zone_id: String,
    pub correct: i32,
    pub total: i32,
    pub duration_sec: i64,
    pub xp: i32,
    /// The words the station introduces.
    pub new_word_ids: Vec<String>,
    /// Share of correct answers per skill asked (`reading`, `writing`, `listening`, `speaking`).
    pub skill_scores: BTreeMap<String, f64>,
    /// When it was finished, on the learner's clock (RFC 3339 with offset).
    pub local_time: String,
}

impl LessonCompleted {
    pub const KIND: &str = "practice.lesson-completed";
}

/// `practice.exam-finished` v1: an interchange exam was taken, passed or not.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExamFinished {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub course_id: String,
    pub station_id: String,
    pub zone_id: String,
    pub correct: i32,
    pub total: i32,
    /// `correct / total`, rounded to 3 decimals.
    pub score: f64,
    pub pass_mark: f64,
    pub passed: bool,
    pub duration_sec: i64,
    /// The exam's XP when passed, else 0.
    pub xp: i32,
    pub local_time: String,
}

impl ExamFinished {
    pub const KIND: &str = "practice.exam-finished";
}

/// `practice.placement-finished` v1: a placement test was finished. Learner moves "you are here" to
/// the first station of `start_zone_id` if that is further along the line.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlacementFinished {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub course_id: String,
    pub start_zone_id: String,
    pub start_zone_number: i32,
    pub zones_passed: i32,
    /// Share of correct answers per zone asked.
    pub zone_scores: BTreeMap<String, f64>,
    pub correct: i32,
    pub total: i32,
}

impl PlacementFinished {
    pub const KIND: &str = "practice.placement-finished";
}

/// `identity.account-deleted` v1.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountDeleted {
    user_id: Uuid,
}

/// Applies one consumed event in a transaction with the inbox, so a redelivered event changes nothing.
pub async fn handle(pool: &PgPool, envelope: Envelope) -> anyhow::Result<()> {
    match (envelope.kind.as_str(), envelope.version) {
        ("identity.account-deleted", 1) => {
            let data: AccountDeleted = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                let deleted = crate::sessions::delete_user(&mut tx, data.user_id).await?;
                crate::prefs::delete_user(&mut tx, data.user_id).await?;
                tracing::info!(user = %data.user_id, deleted, "sessions of a deleted account removed");
            }
            tx.commit().await?;
        }
        (SettingsChanged::KIND, 1) => {
            let data: SettingsChanged = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await?
                && let Some(on) = data.listening_exercises
            {
                crate::prefs::set_listening(&mut tx, data.user_id, on).await?;
            }
            tx.commit().await?;
        }
        (kind, version) => tracing::debug!(kind, version, "ignoring event"),
    }
    Ok(())
}

/// Consumes `producer`'s stream with the durable consumer `practice`. Runs until it ends.
pub async fn consume(pool: PgPool, js: async_nats::jetstream::Context, producer: &'static str) {
    let stream = events::stream_for(producer);
    let result = events::consume(js, &stream, "practice", |envelope| {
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
    use serde_json::{Value, json};

    fn validate(schema_file: &str, data: &impl Serialize) {
        let path = format!(
            "{}/../../contracts/events/practice/{schema_file}",
            env!("CARGO_MANIFEST_DIR")
        );
        let schema: Value =
            serde_json::from_str(&std::fs::read_to_string(&path).expect(&path)).unwrap();
        let validator = jsonschema::options()
            .should_validate_formats(true)
            .build(&schema)
            .unwrap();
        let instance = serde_json::to_value(data).unwrap();
        let errors: Vec<String> = validator
            .iter_errors(&instance)
            .map(|e| format!("{} at {}", e, e.instance_path))
            .collect();
        assert!(
            errors.is_empty(),
            "{schema_file}: {errors:#?}\n{instance:#}"
        );
    }

    #[test]
    fn lesson_completed_matches_its_schema() {
        validate(
            "lesson-completed.v1.json",
            &LessonCompleted {
                user_id: Uuid::now_v7(),
                session_id: Uuid::now_v7(),
                course_id: "de-a1".into(),
                station_id: "de-a1-am-bahnhof".into(),
                zone_id: "de-a1-zone-2".into(),
                correct: 4,
                total: 5,
                duration_sec: 252,
                xp: 20,
                new_word_ids: vec!["de-bahnhof".into(), "de-fahrkarte".into()],
                skill_scores: [("reading".to_owned(), 1.0), ("listening".to_owned(), 0.5)]
                    .into_iter()
                    .collect(),
                local_time: "2026-12-04T19:30:05+07:00".into(),
            },
        );
    }

    #[test]
    fn exam_finished_matches_its_schema() {
        validate(
            "exam-finished.v1.json",
            &ExamFinished {
                user_id: Uuid::now_v7(),
                session_id: Uuid::now_v7(),
                course_id: "de-a1".into(),
                station_id: "de-a1-pruefung-1".into(),
                zone_id: "de-a1-zone-1".into(),
                correct: 16,
                total: 20,
                score: 0.8,
                pass_mark: 0.8,
                passed: true,
                duration_sec: 600,
                xp: 50,
                local_time: "2026-12-04T12:00:00+00:00".into(),
            },
        );
    }

    #[test]
    fn placement_finished_matches_its_schema() {
        validate(
            "placement-finished.v1.json",
            &PlacementFinished {
                user_id: Uuid::now_v7(),
                session_id: Uuid::now_v7(),
                course_id: "de-a1".into(),
                start_zone_id: "de-a1-zone-3".into(),
                start_zone_number: 3,
                zones_passed: 2,
                zone_scores: [
                    ("de-a1-zone-1".to_owned(), 1.0),
                    ("de-a1-zone-3".to_owned(), 0.333),
                ]
                .into_iter()
                .collect(),
                correct: 7,
                total: 12,
            },
        );
    }

    #[test]
    #[should_panic(expected = "skillScores")]
    fn the_schema_catches_unknown_skills() {
        let mut event = serde_json::to_value(LessonCompleted {
            user_id: Uuid::now_v7(),
            session_id: Uuid::now_v7(),
            course_id: "c".into(),
            station_id: "s".into(),
            zone_id: "z".into(),
            correct: 0,
            total: 1,
            duration_sec: 1,
            xp: 0,
            new_word_ids: vec![],
            skill_scores: BTreeMap::new(),
            local_time: "2026-12-04T12:00:00Z".into(),
        })
        .unwrap();
        event["skillScores"] = json!({ "dancing": 1.0 });
        validate("lesson-completed.v1.json", &event);
    }
}

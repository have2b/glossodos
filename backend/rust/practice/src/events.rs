//! Events practice publishes, and the identity events it consumes.
//!
//! Schemas: `backend/contracts/events/practice/*.json` (a test checks these structs against them).

use std::collections::BTreeMap;

use common::events;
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

/// `identity.account-deleted` v1.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountDeleted {
    user_id: Uuid,
}

/// Deletes a learner's sessions when their account goes. Runs until the subscription ends.
pub async fn consume_identity_events(pool: PgPool, js: async_nats::jetstream::Context) {
    let stream = events::stream_for("identity");
    let result = events::consume(js, &stream, "practice", |envelope| {
        let pool = pool.clone();
        async move {
            match (envelope.kind.as_str(), envelope.version) {
                ("identity.account-deleted", 1) => {
                    let data: AccountDeleted = envelope.data_as()?;
                    let mut tx = pool.begin().await?;
                    if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                        let deleted = crate::sessions::delete_user(&mut tx, data.user_id).await?;
                        tracing::info!(user = %data.user_id, deleted, "sessions of a deleted account removed");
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
        tracing::error!(error = %format!("{error:#}"), "identity event consumer stopped");
    }
}

//! Events progress consumes (lessons, exams, reviews, deleted accounts) and publishes (daily XP,
//! daily goal, streak).
//!
//! Schemas: `backend/contracts/events/progress/*.json` (tests check the structs against them).

use std::collections::BTreeMap;

use chrono::Utc;
use common::{
    dates,
    events::{self, Envelope},
};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use uuid::Uuid;

use common::settings::SettingsChanged;

use crate::ledger::{self, Activity, Source};

/// `progress.daily-xp-changed` v1: the learner's XP for a local day changed (the "Rush hour" ticket).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyXpChanged {
    pub user_id: Uuid,
    /// The learner's local date (YYYY-MM-DD).
    pub date: String,
    /// The day's XP so far.
    pub xp: i32,
}

impl DailyXpChanged {
    pub const KIND: &str = "progress.daily-xp-changed";
}

/// `progress.daily-goal-reached` v1: the day's XP reached the goal, once per day.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyGoalReached {
    pub user_id: Uuid,
    pub date: String,
    pub xp: i32,
    pub goal: i32,
}

impl DailyGoalReached {
    pub const KIND: &str = "progress.daily-goal-reached";
}

/// `progress.streak-changed` v1: the streak grew or started over.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StreakChanged {
    pub user_id: Uuid,
    pub current: i32,
    pub best: i32,
    /// The local date of the activity that changed it.
    pub date: String,
}

impl StreakChanged {
    pub const KIND: &str = "progress.streak-changed";
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LessonCompleted {
    user_id: Uuid,
    course_id: String,
    correct: i32,
    total: i32,
    duration_sec: i64,
    xp: i32,
    #[serde(default)]
    skill_scores: BTreeMap<String, f64>,
    local_time: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExamFinished {
    user_id: Uuid,
    course_id: String,
    correct: i32,
    total: i32,
    duration_sec: i64,
    xp: i32,
    local_time: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CardReviewed {
    user_id: Uuid,
    course_id: String,
    correct: bool,
    duration_ms: i64,
    local_time: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountDeleted {
    user_id: Uuid,
}

/// `learner.ping` v1 (phase 0's check that events flow).
#[derive(Debug, Deserialize)]
struct Ping {
    message: String,
}

/// XP for one review.
pub const REVIEW_XP: i32 = 1;

/// The learner's date for an event: its own clock, or their time zone when that can't be read.
async fn local_date(
    pool: &PgPool,
    user: Uuid,
    local_time: &str,
) -> sqlx::Result<chrono::NaiveDate> {
    if let Some(date) = dates::date_of_local_time(local_time) {
        return Ok(date);
    }
    let tz: Option<String> =
        sqlx::query_scalar("SELECT timezone FROM user_prefs WHERE user_id = $1")
            .bind(user)
            .fetch_optional(pool)
            .await?;
    Ok(dates::local_date(
        Utc::now(),
        dates::zone(tz.as_deref().unwrap_or("UTC")),
    ))
}

fn seconds(value: i64) -> i32 {
    i32::try_from(value.max(0)).unwrap_or(i32::MAX)
}

/// The activity an event stands for, if it is one progress counts.
async fn activity(pool: &PgPool, envelope: &Envelope) -> anyhow::Result<Option<Activity>> {
    let now = Utc::now();
    Ok(Some(match (envelope.kind.as_str(), envelope.version) {
        ("practice.lesson-completed", 1) => {
            let e: LessonCompleted = envelope.data_as()?;
            Activity {
                event_id: envelope.id,
                user: e.user_id,
                local_date: local_date(pool, e.user_id, &e.local_time).await?,
                course: e.course_id,
                source: Source::Lesson,
                xp: e.xp,
                seconds: seconds(e.duration_sec),
                answers: e.total,
                correct: e.correct,
                occurred_at: now,
                skill_scores: e.skill_scores,
            }
        }
        ("practice.exam-finished", 1) => {
            let e: ExamFinished = envelope.data_as()?;
            Activity {
                event_id: envelope.id,
                user: e.user_id,
                local_date: local_date(pool, e.user_id, &e.local_time).await?,
                course: e.course_id,
                source: Source::Exam,
                xp: e.xp,
                seconds: seconds(e.duration_sec),
                answers: e.total,
                correct: e.correct,
                occurred_at: now,
                skill_scores: BTreeMap::new(),
            }
        }
        ("review.card-reviewed", 1) => {
            let e: CardReviewed = envelope.data_as()?;
            Activity {
                event_id: envelope.id,
                user: e.user_id,
                local_date: local_date(pool, e.user_id, &e.local_time).await?,
                course: e.course_id,
                source: Source::Review,
                xp: REVIEW_XP,
                seconds: seconds(e.duration_ms / 1000),
                answers: 1,
                correct: i32::from(e.correct),
                occurred_at: now,
                skill_scores: BTreeMap::new(),
            }
        }
        _ => return Ok(None),
    }))
}

/// Applies one event in a transaction with the inbox, so a redelivered event changes nothing.
pub async fn handle(pool: &PgPool, envelope: Envelope) -> anyhow::Result<()> {
    if let Some(a) = activity(pool, &envelope).await? {
        let mut tx = pool.begin().await?;
        if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
            let recorded = ledger::record(&mut tx, &a).await?;
            tracing::info!(user = %a.user, kind = %envelope.kind, ?recorded, "activity recorded");
        }
        tx.commit().await?;
        return Ok(());
    }
    match (envelope.kind.as_str(), envelope.version) {
        ("identity.account-deleted", 1) => {
            let data: AccountDeleted = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                let deleted = ledger::delete_user(&mut tx, data.user_id).await?;
                tracing::info!(user = %data.user_id, deleted, "progress of a deleted account removed");
            }
            tx.commit().await?;
        }
        (SettingsChanged::KIND, 1) => {
            let data: SettingsChanged = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                crate::stats::update_prefs(
                    &mut tx,
                    data.user_id,
                    data.timezone.as_deref(),
                    data.daily_goal_xp,
                )
                .await?;
            }
            tx.commit().await?;
        }
        ("learner.ping", 1) => {
            let ping: Ping = envelope.data_as()?;
            let mut tx = pool.begin().await?;
            if events::mark_processed(&mut tx, envelope.id, &envelope.kind).await? {
                sqlx::query("INSERT INTO pings_received (event_id, message) VALUES ($1, $2)")
                    .bind(envelope.id)
                    .bind(&ping.message)
                    .execute(&mut *tx)
                    .await?;
                tracing::info!(id = %envelope.id, message = %ping.message, "ping received");
            }
            tx.commit().await?;
        }
        (kind, version) => tracing::debug!(kind, version, "ignoring event"),
    }
    Ok(())
}

/// Consumes `producer`'s stream with the durable consumer `progress`. Runs until it ends.
pub async fn consume(pool: PgPool, js: async_nats::jetstream::Context, producer: &'static str) {
    let stream = events::stream_for(producer);
    let result = events::consume(js, &stream, "progress", |envelope| {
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

    fn validate(file: &str, data: &impl Serialize) {
        let path = format!(
            "{}/../../contracts/events/progress/{file}",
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
        assert!(errors.is_empty(), "{file}: {errors:#?}");
    }

    #[test]
    fn published_events_match_their_schemas() {
        let user_id = Uuid::now_v7();
        validate(
            "daily-xp-changed.v1.json",
            &DailyXpChanged {
                user_id,
                date: "2026-12-11".into(),
                xp: 120,
            },
        );
        validate(
            "daily-goal-reached.v1.json",
            &DailyGoalReached {
                user_id,
                date: "2026-12-11".into(),
                xp: 35,
                goal: 30,
            },
        );
        validate(
            "streak-changed.v1.json",
            &StreakChanged {
                user_id,
                current: 7,
                best: 12,
                date: "2026-12-11".into(),
            },
        );
    }
}

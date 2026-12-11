//! Turning one finished lesson, exam or review into XP, time, accuracy, skills and the streak.

use std::collections::BTreeMap;

use chrono::{DateTime, NaiveDate, Utc};
use common::events::{self, Envelope};
use sqlx::PgConnection;
use uuid::Uuid;

use crate::{
    events::{DailyGoalReached, DailyXpChanged, StreakChanged},
    skills,
    streak::{self, Streak},
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    Lesson,
    Exam,
    Review,
}

impl Source {
    fn as_str(self) -> &'static str {
        match self {
            Self::Lesson => "lesson",
            Self::Exam => "exam",
            Self::Review => "review",
        }
    }
}

/// What a learner did, from one event.
#[derive(Debug, Clone)]
pub struct Activity {
    pub event_id: Uuid,
    pub user: Uuid,
    pub course: String,
    pub source: Source,
    pub xp: i32,
    pub seconds: i32,
    pub answers: i32,
    pub correct: i32,
    pub occurred_at: DateTime<Utc>,
    /// The learner's date when it happened.
    pub local_date: NaiveDate,
    /// Share of right answers per skill (lessons only).
    pub skill_scores: BTreeMap<String, f64>,
}

/// What recording an activity changed.
#[derive(Debug, Clone, PartialEq)]
pub struct Recorded {
    pub day_xp: i32,
    pub goal_reached: bool,
    pub streak: Option<Streak>,
}

/// Records `activity` inside the caller's transaction and writes the resulting events to the
/// outbox. `None` when this event was already recorded.
pub async fn record(conn: &mut PgConnection, a: &Activity) -> sqlx::Result<Option<Recorded>> {
    let inserted = sqlx::query(
        "INSERT INTO xp_ledger (id, user_id, course_id, source, source_event_id, xp, occurred_at, local_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (source_event_id) DO NOTHING",
    )
    .bind(Uuid::now_v7())
    .bind(a.user)
    .bind(&a.course)
    .bind(a.source.as_str())
    .bind(a.event_id)
    .bind(a.xp)
    .bind(a.occurred_at)
    .bind(a.local_date)
    .execute(&mut *conn)
    .await?
    .rows_affected();
    if inserted == 0 {
        return Ok(None);
    }

    let (lessons, reviews) = match a.source {
        Source::Review => (0, 1),
        Source::Lesson | Source::Exam => (1, 0),
    };
    let (day_xp, already_reached): (i32, bool) = sqlx::query_as(
        "INSERT INTO daily_activity (user_id, local_date, xp, seconds, answers, correct, lessons, reviews)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id, local_date) DO UPDATE SET
             xp = daily_activity.xp + EXCLUDED.xp,
             seconds = daily_activity.seconds + EXCLUDED.seconds,
             answers = daily_activity.answers + EXCLUDED.answers,
             correct = daily_activity.correct + EXCLUDED.correct,
             lessons = daily_activity.lessons + EXCLUDED.lessons,
             reviews = daily_activity.reviews + EXCLUDED.reviews
         RETURNING xp, goal_reached",
    )
    .bind(a.user)
    .bind(a.local_date)
    .bind(a.xp)
    .bind(a.seconds)
    .bind(a.answers)
    .bind(a.correct)
    .bind(lessons)
    .bind(reviews)
    .fetch_one(&mut *conn)
    .await?;

    sqlx::query(
        "INSERT INTO course_time (user_id, course_id, seconds) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, course_id) DO UPDATE SET seconds = course_time.seconds + EXCLUDED.seconds",
    )
    .bind(a.user)
    .bind(&a.course)
    .bind(i64::from(a.seconds))
    .execute(&mut *conn)
    .await?;

    for (skill, share) in &a.skill_scores {
        if !skills::SKILLS.contains(&skill.as_str()) {
            continue;
        }
        let previous: Option<f64> = sqlx::query_scalar(
            "SELECT score FROM skill_scores WHERE user_id = $1 AND course_id = $2 AND skill = $3 FOR UPDATE",
        )
        .bind(a.user)
        .bind(&a.course)
        .bind(skill)
        .fetch_optional(&mut *conn)
        .await?;
        sqlx::query(
            "INSERT INTO skill_scores (user_id, course_id, skill, score, samples) VALUES ($1, $2, $3, $4, 1)
             ON CONFLICT (user_id, course_id, skill)
             DO UPDATE SET score = EXCLUDED.score, samples = skill_scores.samples + 1",
        )
        .bind(a.user)
        .bind(&a.course)
        .bind(skill)
        .bind(skills::update(previous, *share))
        .execute(&mut *conn)
        .await?;
    }

    // Goal: reached once per day.
    let goal: i32 = sqlx::query_scalar("SELECT daily_goal_xp FROM user_prefs WHERE user_id = $1")
        .bind(a.user)
        .fetch_optional(&mut *conn)
        .await?
        .unwrap_or(crate::DEFAULT_GOAL_XP);
    let goal_reached = !already_reached && day_xp >= goal;
    if goal_reached {
        sqlx::query(
            "UPDATE daily_activity SET goal_reached = true WHERE user_id = $1 AND local_date = $2",
        )
        .bind(a.user)
        .bind(a.local_date)
        .execute(&mut *conn)
        .await?;
    }

    // Streak.
    let previous = load_streak(conn, a.user, true).await?;
    let next = streak::after_activity(previous, a.local_date);
    let streak_changed = previous.map(|p| p.current) != Some(next.current);
    if Some(next) != previous {
        sqlx::query(
            "INSERT INTO streaks (user_id, current, best, last_active_date) VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_id) DO UPDATE SET current = $2, best = $3, last_active_date = $4",
        )
        .bind(a.user)
        .bind(next.current)
        .bind(next.best)
        .bind(next.last_active)
        .execute(&mut *conn)
        .await?;
    }

    // Events for achievements and notifications.
    let date = a.local_date.to_string();
    if a.xp > 0 {
        let data = DailyXpChanged {
            user_id: a.user,
            date: date.clone(),
            xp: day_xp,
        };
        events::add_to_outbox(
            conn,
            &Envelope::new(DailyXpChanged::KIND, 1, data, Some(a.user)),
        )
        .await?;
    }
    if goal_reached {
        let data = DailyGoalReached {
            user_id: a.user,
            date: date.clone(),
            xp: day_xp,
            goal,
        };
        events::add_to_outbox(
            conn,
            &Envelope::new(DailyGoalReached::KIND, 1, data, Some(a.user)),
        )
        .await?;
    }
    if streak_changed {
        let data = StreakChanged {
            user_id: a.user,
            current: next.current,
            best: next.best,
            date,
        };
        events::add_to_outbox(
            conn,
            &Envelope::new(StreakChanged::KIND, 1, data, Some(a.user)),
        )
        .await?;
    }

    Ok(Some(Recorded {
        day_xp,
        goal_reached,
        streak: streak_changed.then_some(next),
    }))
}

pub async fn load_streak(
    conn: &mut PgConnection,
    user: Uuid,
    for_update: bool,
) -> sqlx::Result<Option<Streak>> {
    let sql = if for_update {
        "SELECT current, best, last_active_date FROM streaks WHERE user_id = $1 FOR UPDATE"
    } else {
        "SELECT current, best, last_active_date FROM streaks WHERE user_id = $1"
    };
    let row: Option<(i32, i32, NaiveDate)> =
        sqlx::query_as(sql).bind(user).fetch_optional(conn).await?;
    Ok(row.map(|(current, best, last_active)| Streak {
        current,
        best,
        last_active,
    }))
}

/// Everything progress keeps about a user (account deleted).
pub async fn delete_user(conn: &mut PgConnection, user: Uuid) -> sqlx::Result<u64> {
    let mut deleted = 0;
    for sql in [
        "DELETE FROM xp_ledger WHERE user_id = $1",
        "DELETE FROM daily_activity WHERE user_id = $1",
        "DELETE FROM streaks WHERE user_id = $1",
        "DELETE FROM skill_scores WHERE user_id = $1",
        "DELETE FROM course_time WHERE user_id = $1",
        "DELETE FROM user_prefs WHERE user_id = $1",
    ] {
        deleted += sqlx::query(sql)
            .bind(user)
            .execute(&mut *conn)
            .await?
            .rows_affected();
    }
    Ok(deleted)
}

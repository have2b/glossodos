//! Cards in the database: creating them, the queue, ratings and today's counts.

use chrono::{DateTime, Duration, NaiveDate, Utc};
use chrono_tz::Tz;
use sqlx::{FromRow, PgConnection, PgPool};
use uuid::Uuid;

use common::dates;

use crate::scheduling::{CardState, Grade, Memory, Scheduler};

/// Where a card came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    Lesson,
    Manual,
}

impl Source {
    fn as_str(self) -> &'static str {
        match self {
            Self::Lesson => "lesson",
            Self::Manual => "manual",
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct CardRow {
    pub id: Uuid,
    pub course_id: String,
    pub word_id: String,
    pub state: String,
    pub due: DateTime<Utc>,
    pub stability: f64,
    pub difficulty: f64,
    pub elapsed_days: i64,
    pub scheduled_days: i64,
    pub reps: i32,
    pub lapses: i32,
    pub last_review: Option<DateTime<Utc>>,
}

impl CardRow {
    pub fn memory(&self) -> Memory {
        Memory {
            state: CardState::parse(&self.state),
            due: self.due,
            stability: self.stability,
            difficulty: self.difficulty,
            elapsed_days: self.elapsed_days,
            scheduled_days: self.scheduled_days,
            reps: self.reps,
            lapses: self.lapses,
            last_review: self.last_review,
        }
    }
}

/// `SELECT <columns> <rest>` for a [`CardRow`], as a static string (sqlx only takes audited SQL).
macro_rules! select_cards {
    ($rest:literal) => {
        concat!(
            "SELECT id, course_id, word_id, state, due, stability, difficulty, ",
            "elapsed_days, scheduled_days, reps, lapses, last_review FROM cards ",
            $rest
        )
    };
}

/// A learner's queue settings.
#[derive(Debug, Clone, FromRow)]
pub struct Prefs {
    pub new_per_day: i32,
    pub timezone: String,
    pub desired_retention: f64,
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            new_per_day: 10,
            timezone: "UTC".into(),
            desired_retention: 0.9,
        }
    }
}

impl Prefs {
    pub fn zone(&self) -> Tz {
        dates::zone(&self.timezone)
    }

    pub fn scheduler(&self) -> Scheduler {
        Scheduler::new(self.desired_retention)
    }
}

pub async fn prefs(pool: &PgPool, user: Uuid) -> sqlx::Result<Prefs> {
    Ok(sqlx::query_as(
        "SELECT new_per_day, timezone, desired_retention FROM user_prefs WHERE user_id = $1",
    )
    .bind(user)
    .fetch_optional(pool)
    .await?
    .unwrap_or_default())
}

/// Remembers the browser's time zone when it changed (sent with queue and summary requests).
pub async fn set_timezone(pool: &PgPool, user: Uuid, timezone: &str) -> sqlx::Result<()> {
    if !dates::is_zone(timezone) {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO user_prefs (user_id, timezone) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET timezone = EXCLUDED.timezone
         WHERE user_prefs.timezone <> EXCLUDED.timezone",
    )
    .bind(user)
    .bind(timezone)
    .execute(pool)
    .await?;
    Ok(())
}

/// Follows `learner.settings-changed`: new cards a day and the time zone (unset fields stay as they
/// are; an unknown zone is ignored).
pub async fn update_prefs(
    conn: &mut PgConnection,
    user: Uuid,
    timezone: Option<&str>,
    new_per_day: Option<i32>,
) -> sqlx::Result<()> {
    let timezone = timezone.filter(|z| dates::is_zone(z));
    if timezone.is_none() && new_per_day.is_none() {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO user_prefs (user_id, timezone, new_per_day)
         VALUES ($1, COALESCE($2, 'UTC'), COALESCE($3, 10))
         ON CONFLICT (user_id) DO UPDATE SET
           timezone = COALESCE($2, user_prefs.timezone),
           new_per_day = COALESCE($3, user_prefs.new_per_day)",
    )
    .bind(user)
    .bind(timezone)
    .bind(new_per_day)
    .execute(conn)
    .await?;
    Ok(())
}

/// New cards for `words`; words that already have a card are skipped. Returns how many were created.
pub async fn create(
    conn: &mut PgConnection,
    user: Uuid,
    course: &str,
    words: &[String],
    source: Source,
    now: DateTime<Utc>,
) -> sqlx::Result<u64> {
    let mut created = 0;
    for word in words {
        created += sqlx::query(
            "INSERT INTO cards (id, user_id, course_id, word_id, source, due, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $6)
             ON CONFLICT (user_id, word_id) DO NOTHING",
        )
        .bind(Uuid::now_v7())
        .bind(user)
        .bind(course)
        .bind(word)
        .bind(source.as_str())
        .bind(now)
        .execute(&mut *conn)
        .await?
        .rows_affected();
    }
    Ok(created)
}

pub async fn find_by_word(pool: &PgPool, user: Uuid, word: &str) -> sqlx::Result<Option<CardRow>> {
    sqlx::query_as(select_cards!("WHERE user_id = $1 AND word_id = $2"))
        .bind(user)
        .bind(word)
        .fetch_optional(pool)
        .await
}

async fn introduced_today(pool: &PgPool, user: Uuid, today: NaiveDate) -> sqlx::Result<i32> {
    Ok(sqlx::query_scalar(
        "SELECT new_introduced FROM daily_counters WHERE user_id = $1 AND local_date = $2",
    )
    .bind(user)
    .bind(today)
    .fetch_optional(pool)
    .await?
    .unwrap_or(0))
}

/// How many new cards may still start today.
pub async fn new_left_today(
    pool: &PgPool,
    user: Uuid,
    prefs: &Prefs,
    now: DateTime<Utc>,
) -> sqlx::Result<i64> {
    let today = dates::local_date(now, prefs.zone());
    let introduced = introduced_today(pool, user, today).await?;
    Ok(i64::from((prefs.new_per_day - introduced).max(0)))
}

/// Due cards first (oldest due first), then new cards up to today's remaining limit.
pub async fn queue(
    pool: &PgPool,
    user: Uuid,
    course: Option<&str>,
    limit: i64,
    new_left: i64,
    now: DateTime<Utc>,
) -> sqlx::Result<Vec<CardRow>> {
    let mut cards: Vec<CardRow> = sqlx::query_as(select_cards!(
        "WHERE user_id = $1 AND NOT suspended AND state <> 'new' AND due <= $2
           AND ($3::text IS NULL OR course_id = $3)
         ORDER BY due LIMIT $4"
    ))
    .bind(user)
    .bind(now)
    .bind(course)
    .bind(limit)
    .fetch_all(pool)
    .await?;

    let room = (limit - cards.len() as i64).min(new_left);
    if room > 0 {
        let new: Vec<CardRow> = sqlx::query_as(select_cards!(
            "WHERE user_id = $1 AND NOT suspended AND state = 'new'
               AND ($2::text IS NULL OR course_id = $2)
             ORDER BY id LIMIT $3"
        ))
        .bind(user)
        .bind(course)
        .bind(room)
        .fetch_all(pool)
        .await?;
        cards.extend(new);
    }
    Ok(cards)
}

/// What a rating did.
#[derive(Debug, Clone)]
pub struct Rated {
    pub card: CardRow,
    pub after: Memory,
    /// False when this review id was already applied (a retried request).
    pub applied: bool,
}

/// Applies a rating inside `conn`'s transaction. `None` when the card isn't the user's.
#[allow(clippy::too_many_arguments)]
pub async fn rate(
    conn: &mut PgConnection,
    user: Uuid,
    card_id: Uuid,
    review_id: Uuid,
    grade: Grade,
    duration_ms: i32,
    prefs: &Prefs,
    now: DateTime<Utc>,
) -> sqlx::Result<Option<Rated>> {
    let Some(card): Option<CardRow> =
        sqlx::query_as(select_cards!("WHERE id = $1 AND user_id = $2 FOR UPDATE"))
            .bind(card_id)
            .bind(user)
            .fetch_optional(&mut *conn)
            .await?
    else {
        return Ok(None);
    };

    let memory = card.memory();
    let already: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM review_logs WHERE id = $1)")
            .bind(review_id)
            .fetch_one(&mut *conn)
            .await?;
    if already {
        return Ok(Some(Rated {
            after: memory,
            card,
            applied: false,
        }));
    }

    let after = prefs.scheduler().review(&memory, grade, now);
    sqlx::query(
        "UPDATE cards SET state = $2, due = $3, stability = $4, difficulty = $5, elapsed_days = $6,
             scheduled_days = $7, reps = $8, lapses = $9, last_review = $10
         WHERE id = $1",
    )
    .bind(card.id)
    .bind(after.state.as_str())
    .bind(after.due)
    .bind(after.stability)
    .bind(after.difficulty)
    .bind(after.elapsed_days)
    .bind(after.scheduled_days)
    .bind(after.reps)
    .bind(after.lapses)
    .bind(after.last_review)
    .execute(&mut *conn)
    .await?;

    sqlx::query(
        "INSERT INTO review_logs (id, card_id, user_id, rating, reviewed_at, duration_ms,
             state_before, state_after, scheduled_days)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    )
    .bind(review_id)
    .bind(card.id)
    .bind(user)
    .bind(i16::from(grade.number()))
    .bind(now)
    .bind(duration_ms.max(0))
    .bind(memory.state.as_str())
    .bind(after.state.as_str())
    .bind(after.scheduled_days)
    .execute(&mut *conn)
    .await?;

    if memory.state == CardState::New {
        sqlx::query(
            "INSERT INTO daily_counters (user_id, local_date, new_introduced) VALUES ($1, $2, 1)
             ON CONFLICT (user_id, local_date)
             DO UPDATE SET new_introduced = daily_counters.new_introduced + 1",
        )
        .bind(user)
        .bind(dates::local_date(now, prefs.zone()))
        .execute(&mut *conn)
        .await?;
    }

    Ok(Some(Rated {
        after,
        card,
        applied: true,
    }))
}

/// Today's numbers for the nav badge, the Review side panel and Home.
#[derive(Debug, Clone, PartialEq)]
pub struct Counts {
    pub due_review: i64,
    pub due_new: i64,
    pub learned: i64,
    pub learned_this_week: i64,
    pub next_due_at: Option<DateTime<Utc>>,
}

pub async fn counts(
    pool: &PgPool,
    user: Uuid,
    course: Option<&str>,
    new_left: i64,
    now: DateTime<Utc>,
) -> sqlx::Result<Counts> {
    let (due_review, new_waiting, learned, next_due_at): (i64, i64, i64, Option<DateTime<Utc>>) =
        sqlx::query_as(
            "SELECT
                 count(*) FILTER (WHERE state <> 'new' AND due <= $2),
                 count(*) FILTER (WHERE state = 'new'),
                 count(*) FILTER (WHERE state = 'review'),
                 min(due) FILTER (WHERE state <> 'new' AND due > $2)
             FROM cards
             WHERE user_id = $1 AND NOT suspended AND ($3::text IS NULL OR course_id = $3)",
        )
        .bind(user)
        .bind(now)
        .bind(course)
        .fetch_one(pool)
        .await?;

    let learned_this_week: i64 = sqlx::query_scalar(
        "SELECT count(DISTINCT l.card_id) FROM review_logs l JOIN cards c ON c.id = l.card_id
         WHERE l.user_id = $1 AND l.reviewed_at > $2
           AND l.state_after = 'review' AND l.state_before <> 'review'
           AND ($3::text IS NULL OR c.course_id = $3)",
    )
    .bind(user)
    .bind(now - Duration::days(7))
    .bind(course)
    .fetch_one(pool)
    .await?;

    Ok(Counts {
        due_review,
        due_new: new_waiting.min(new_left),
        learned,
        learned_this_week,
        next_due_at,
    })
}

/// The next cards to come back after now, soonest first ("Coming up").
pub async fn coming_up(
    pool: &PgPool,
    user: Uuid,
    course: Option<&str>,
    limit: i64,
    now: DateTime<Utc>,
) -> sqlx::Result<Vec<CardRow>> {
    sqlx::query_as(select_cards!(
        "WHERE user_id = $1 AND NOT suspended AND state <> 'new' AND due > $2
           AND ($3::text IS NULL OR course_id = $3)
         ORDER BY due LIMIT $4"
    ))
    .bind(user)
    .bind(now)
    .bind(course)
    .bind(limit)
    .fetch_all(pool)
    .await
}

/// Everything review keeps about a user (account deleted).
pub async fn delete_user(conn: &mut PgConnection, user: Uuid) -> sqlx::Result<u64> {
    let mut deleted = 0;
    for sql in [
        "DELETE FROM review_logs WHERE user_id = $1",
        "DELETE FROM cards WHERE user_id = $1",
        "DELETE FROM daily_counters WHERE user_id = $1",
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

/// Estimated minutes for `review` due cards and `new` new ones (8 s and 20 s each).
pub fn estimated_minutes(review: i64, new: i64) -> i64 {
    let seconds = review * 8 + new * 20;
    (seconds + 59) / 60
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn minutes_round_up() {
        assert_eq!(estimated_minutes(0, 0), 0);
        assert_eq!(estimated_minutes(1, 0), 1);
        assert_eq!(estimated_minutes(18, 6), 5);
    }
}

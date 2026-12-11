//! Reading the ledger back: summaries, XP per day, the heatmap, accuracy, skills and time.

use std::collections::HashMap;

use chrono::{Datelike, Days, NaiveDate};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::DEFAULT_GOAL_XP;

/// The learner's time zone and goal.
#[derive(Debug, Clone)]
pub struct Prefs {
    pub timezone: String,
    pub goal: i32,
}

pub async fn prefs(pool: &PgPool, user: Uuid) -> sqlx::Result<Prefs> {
    let row: Option<(String, i32)> =
        sqlx::query_as("SELECT timezone, daily_goal_xp FROM user_prefs WHERE user_id = $1")
            .bind(user)
            .fetch_optional(pool)
            .await?;
    Ok(row
        .map(|(timezone, goal)| Prefs { timezone, goal })
        .unwrap_or(Prefs {
            timezone: "UTC".into(),
            goal: DEFAULT_GOAL_XP,
        }))
}

/// Remembers the browser's time zone (sent with reads), when it is a real one and changed.
pub async fn set_timezone(pool: &PgPool, user: Uuid, timezone: &str) -> sqlx::Result<()> {
    if !common::dates::is_zone(timezone) {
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

/// Follows `learner.settings-changed`: the daily goal and the time zone (unset fields stay as
/// they are; an unknown zone is ignored).
pub async fn update_prefs(
    conn: &mut sqlx::PgConnection,
    user: Uuid,
    timezone: Option<&str>,
    daily_goal_xp: Option<i32>,
) -> sqlx::Result<()> {
    let timezone = timezone.filter(|z| common::dates::is_zone(z));
    if timezone.is_none() && daily_goal_xp.is_none() {
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO user_prefs (user_id, timezone, daily_goal_xp)
         VALUES ($1, COALESCE($2, 'UTC'), COALESCE($3, 30))
         ON CONFLICT (user_id) DO UPDATE SET
           timezone = COALESCE($2, user_prefs.timezone),
           daily_goal_xp = COALESCE($3, user_prefs.daily_goal_xp)",
    )
    .bind(user)
    .bind(timezone)
    .bind(daily_goal_xp)
    .execute(conn)
    .await?;
    Ok(())
}

/// One day of `daily_activity`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Day {
    pub xp: i32,
    pub active: bool,
}

/// Days from `from` to `to` (both included) that have activity.
pub async fn days(
    pool: &PgPool,
    user: Uuid,
    from: NaiveDate,
    to: NaiveDate,
) -> sqlx::Result<HashMap<NaiveDate, Day>> {
    let rows = sqlx::query(
        "SELECT local_date, xp, lessons + reviews > 0 AS active FROM daily_activity
         WHERE user_id = $1 AND local_date BETWEEN $2 AND $3",
    )
    .bind(user)
    .bind(from)
    .bind(to)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            (
                r.get::<NaiveDate, _>("local_date"),
                Day {
                    xp: r.get("xp"),
                    active: r.get("active"),
                },
            )
        })
        .collect())
}

/// Monday of `day`'s week.
pub fn week_start(day: NaiveDate) -> NaiveDate {
    day - Days::new(u64::from(day.weekday().num_days_from_monday()))
}

/// Dates from `from`, `count` of them.
pub fn span(from: NaiveDate, count: u64) -> impl Iterator<Item = NaiveDate> {
    (0..count).map(move |i| from + Days::new(i))
}

/// Heatmap level 0-4 for a day: 0 without activity, then by how much of the goal the day's XP
/// reached (under half, under the goal, under twice the goal, twice or more).
pub fn heat_level(day: Day, goal: i32) -> u8 {
    if !day.active && day.xp == 0 {
        return 0;
    }
    let goal = goal.max(1);
    match day.xp {
        xp if xp * 2 < goal => 1,
        xp if xp < goal => 2,
        xp if xp < goal * 2 => 3,
        _ => 4,
    }
}

/// Share of right answers between two dates, and how many answers that was.
pub async fn accuracy(
    pool: &PgPool,
    user: Uuid,
    from: NaiveDate,
    to: NaiveDate,
) -> sqlx::Result<(Option<f64>, i64)> {
    let (answers, correct): (i64, i64) = sqlx::query_as(
        "SELECT COALESCE(sum(answers), 0)::bigint, COALESCE(sum(correct), 0)::bigint
         FROM daily_activity WHERE user_id = $1 AND local_date BETWEEN $2 AND $3",
    )
    .bind(user)
    .bind(from)
    .bind(to)
    .fetch_one(pool)
    .await?;
    Ok((
        (answers > 0).then(|| correct as f64 / answers as f64 * 100.0),
        answers,
    ))
}

/// Lifetime totals: XP, seconds, and the first day with activity.
pub async fn totals(pool: &PgPool, user: Uuid) -> sqlx::Result<(i64, i64, Option<NaiveDate>)> {
    sqlx::query_as(
        "SELECT COALESCE(sum(xp), 0)::bigint, COALESCE(sum(seconds), 0)::bigint, min(local_date)
         FROM daily_activity WHERE user_id = $1",
    )
    .bind(user)
    .fetch_one(pool)
    .await
}

pub async fn skills(pool: &PgPool, user: Uuid, course: &str) -> sqlx::Result<HashMap<String, f64>> {
    let rows: Vec<(String, f64)> = sqlx::query_as(
        "SELECT skill, score FROM skill_scores WHERE user_id = $1 AND course_id = $2",
    )
    .bind(user)
    .bind(course)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().collect())
}

pub async fn course_seconds(pool: &PgPool, user: Uuid, course: &str) -> sqlx::Result<i64> {
    Ok(
        sqlx::query_scalar("SELECT seconds FROM course_time WHERE user_id = $1 AND course_id = $2")
            .bind(user)
            .bind(course)
            .fetch_optional(pool)
            .await?
            .unwrap_or(0),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).unwrap()
    }

    #[test]
    fn weeks_start_on_monday() {
        assert_eq!(week_start(d(2026, 12, 11)), d(2026, 12, 7)); // a Friday
        assert_eq!(week_start(d(2026, 12, 7)), d(2026, 12, 7));
        assert_eq!(week_start(d(2026, 12, 13)), d(2026, 12, 7)); // Sunday
    }

    #[test]
    fn heat_levels_follow_the_goal() {
        let day = |xp| Day { xp, active: true };
        assert_eq!(heat_level(Day::default(), 30), 0);
        assert_eq!(
            heat_level(day(0), 30),
            1,
            "a review-only day with no XP still shows"
        );
        assert_eq!(heat_level(day(14), 30), 1);
        assert_eq!(heat_level(day(15), 30), 2);
        assert_eq!(heat_level(day(30), 30), 3);
        assert_eq!(heat_level(day(60), 30), 4);
    }
}

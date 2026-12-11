//! HTTP API (behind the gateway at `/api/progress/**`, mostly read through the gateway's Home,
//! Progress and shell aggregates). Every route needs a signed-in learner. Each read takes the
//! browser's `timezone`, which decides what "today" is and is remembered.

use std::collections::BTreeMap;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    routing::get,
};
use chrono::{Days, NaiveDate, Utc};
use common::{auth::AuthUser, dates, http::Problem};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use utoipa::{IntoParams, OpenApi, ToSchema};
use uuid::Uuid;

use crate::{
    ledger, skills,
    stats::{self, Day},
    streak,
};

pub fn router(pool: PgPool) -> Router {
    Router::new()
        .route("/me", get(me))
        .route("/me/summary", get(summary))
        .route("/me/xp", get(xp))
        .route("/me/heatmap", get(heatmap))
        .route("/me/accuracy", get(accuracy))
        .route("/me/skills", get(skills_of))
        .route("/me/courses/{id}/time", get(course_time))
        .route("/pings/count", get(pings_count))
        .with_state(pool)
}

/// The OpenAPI document, served at `/openapi/v1.json` (anonymous, like the .NET services).
pub fn openapi() -> Router {
    Router::new().route(
        "/openapi/v1.json",
        get(|| async { Json(ApiDoc::openapi()) }),
    )
}

#[derive(OpenApi)]
#[openapi(
    info(title = "Glossodos progress", version = "v1"),
    paths(summary, xp, heatmap, accuracy, skills_of, course_time),
    components(schemas(
        Summary, WeekDay, XpChart, XpDay, Heatmap, Accuracy, Skills, CourseTime
    ))
)]
struct ApiDoc;

#[derive(Debug, Deserialize, IntoParams)]
pub struct Tz {
    /// The browser's IANA time zone (`Asia/Ho_Chi_Minh`).
    timezone: Option<String>,
}

/// Today for the learner, and their daily goal.
async fn today(pool: &PgPool, user: Uuid, tz: &Tz) -> Result<(NaiveDate, i32), Problem> {
    if let Some(name) = &tz.timezone {
        stats::set_timezone(pool, user, name).await?;
    }
    let prefs = stats::prefs(pool, user).await?;
    let zone = tz
        .timezone
        .as_deref()
        .filter(|t| dates::is_zone(t))
        .unwrap_or(&prefs.timezone);
    Ok((dates::local_date(Utc::now(), dates::zone(zone)), prefs.goal))
}

/// Who the gateway says is calling (proves the forwarded token is accepted).
async fn me(user: AuthUser) -> Json<serde_json::Value> {
    Json(serde_json::json!({ "userId": user.id, "locale": user.locale }))
}

async fn pings_count(
    _: AuthUser,
    State(pool): State<PgPool>,
) -> Result<Json<serde_json::Value>, Problem> {
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pings_received")
        .fetch_one(&pool)
        .await?;
    Ok(Json(serde_json::json!({ "count": count })))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// Days in a row; 0 once a whole day was missed.
    streak: i32,
    best_streak: i32,
    today_xp: i32,
    goal: i32,
    goal_reached: bool,
    /// Monday to Sunday of this week.
    week: Vec<WeekDay>,
    total_xp: i64,
    total_seconds: i64,
    /// The first day with activity.
    since: Option<NaiveDate>,
    today: NaiveDate,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct WeekDay {
    date: NaiveDate,
    /// `done` (active), `missed`, `today` or `future`.
    state: &'static str,
}

/// Streak, today's XP against the goal, this week's dots and lifetime totals.
#[utoipa::path(get, path = "/me/summary", params(Tz), responses((status = 200, body = Summary)))]
async fn summary(
    user: AuthUser,
    State(pool): State<PgPool>,
    Query(tz): Query<Tz>,
) -> Result<Json<Summary>, Problem> {
    let (today, goal) = today(&pool, user.id, &tz).await?;
    let monday = stats::week_start(today);
    let sunday = monday + Days::new(6);
    let days = stats::days(&pool, user.id, monday, sunday).await?;
    let mut conn = pool.acquire().await?;
    let streak_row = ledger::load_streak(&mut conn, user.id, false).await?;
    drop(conn);
    let (total_xp, total_seconds, since) = stats::totals(&pool, user.id).await?;
    let today_xp = days.get(&today).map_or(0, |d| d.xp);

    Ok(Json(Summary {
        streak: streak::current_on(streak_row, today),
        best_streak: streak_row.map_or(0, |s| s.best),
        today_xp,
        goal,
        goal_reached: today_xp >= goal,
        week: stats::span(monday, 7)
            .map(|date| WeekDay {
                date,
                state: if date == today {
                    if days.get(&date).is_some_and(|d| d.active) {
                        "done"
                    } else {
                        "today"
                    }
                } else if date > today {
                    "future"
                } else if days.get(&date).is_some_and(|d| d.active) {
                    "done"
                } else {
                    "missed"
                },
            })
            .collect(),
        total_xp,
        total_seconds,
        since,
        today,
    }))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct XpQuery {
    /// `week` (Monday to Sunday, default) or `month` (the last 30 days).
    range: Option<String>,
    timezone: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct XpChart {
    goal: i32,
    days: Vec<XpDay>,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct XpDay {
    date: NaiveDate,
    xp: i32,
    /// The same day of the previous period.
    previous: i32,
}

/// XP per day for this period and the one before.
#[utoipa::path(get, path = "/me/xp", params(XpQuery), responses((status = 200, body = XpChart), (status = 400)))]
async fn xp(
    user: AuthUser,
    State(pool): State<PgPool>,
    Query(q): Query<XpQuery>,
) -> Result<Json<XpChart>, Problem> {
    let tz = Tz {
        timezone: q.timezone,
    };
    let (today, goal) = today(&pool, user.id, &tz).await?;
    let (from, count) = match q.range.as_deref().unwrap_or("week") {
        "week" => (stats::week_start(today), 7),
        "month" => (today - Days::new(29), 30),
        _ => {
            return Err(Problem::new(
                StatusCode::BAD_REQUEST,
                Some("range is week or month.".into()),
            ));
        }
    };
    let previous_from = from - Days::new(count);
    let days = stats::days(&pool, user.id, previous_from, from + Days::new(count - 1)).await?;
    let xp_on = |d: NaiveDate| days.get(&d).map_or(0, |d| d.xp);
    Ok(Json(XpChart {
        goal,
        days: stats::span(from, count)
            .map(|date| XpDay {
                date,
                xp: xp_on(date),
                previous: xp_on(date - Days::new(count)),
            })
            .collect(),
    }))
}

#[derive(Debug, Deserialize, IntoParams)]
pub struct HeatmapQuery {
    /// How many weeks back (default 26, at most 53).
    weeks: Option<u64>,
    timezone: Option<String>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Heatmap {
    weeks: u64,
    /// Level 0-4 per day, oldest first, whole weeks Monday to Sunday (days after today are 0).
    levels: Vec<u8>,
    active_days: usize,
}

#[utoipa::path(get, path = "/me/heatmap", params(HeatmapQuery), responses((status = 200, body = Heatmap)))]
async fn heatmap(
    user: AuthUser,
    State(pool): State<PgPool>,
    Query(q): Query<HeatmapQuery>,
) -> Result<Json<Heatmap>, Problem> {
    let tz = Tz {
        timezone: q.timezone,
    };
    let (today, goal) = today(&pool, user.id, &tz).await?;
    let weeks = q.weeks.unwrap_or(26).clamp(1, 53);
    let from = stats::week_start(today) - Days::new((weeks - 1) * 7);
    let days = stats::days(&pool, user.id, from, today).await?;
    let levels: Vec<u8> = stats::span(from, weeks * 7)
        .map(|d| stats::heat_level(days.get(&d).copied().unwrap_or(Day::default()), goal))
        .collect();
    Ok(Json(Heatmap {
        weeks,
        active_days: days.values().filter(|d| d.active).count(),
        levels,
    }))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Accuracy {
    /// Share of right answers over the last 30 days, 0-100; none without answers.
    accuracy: Option<f64>,
    /// The 30 days before.
    previous: Option<f64>,
    answers: i64,
}

#[utoipa::path(get, path = "/me/accuracy", params(Tz), responses((status = 200, body = Accuracy)))]
async fn accuracy(
    user: AuthUser,
    State(pool): State<PgPool>,
    Query(tz): Query<Tz>,
) -> Result<Json<Accuracy>, Problem> {
    let (today, _) = today(&pool, user.id, &tz).await?;
    let from = today - Days::new(29);
    let (accuracy, answers) = stats::accuracy(&pool, user.id, from, today).await?;
    let (previous, _) =
        stats::accuracy(&pool, user.id, from - Days::new(30), from - Days::new(1)).await?;
    let round = |v: Option<f64>| v.map(|v| (v * 10.0).round() / 10.0);
    Ok(Json(Accuracy {
        accuracy: round(accuracy),
        previous: round(previous),
        answers,
    }))
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct SkillsQuery {
    course_id: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Skills {
    course_id: String,
    /// `listening`, `reading`, `speaking`, `writing`: 0-100, none before the first answer.
    scores: BTreeMap<String, Option<i32>>,
}

#[utoipa::path(get, path = "/me/skills", params(SkillsQuery), responses((status = 200, body = Skills)))]
async fn skills_of(
    user: AuthUser,
    State(pool): State<PgPool>,
    Query(q): Query<SkillsQuery>,
) -> Result<Json<Skills>, Problem> {
    let found = stats::skills(&pool, user.id, &q.course_id).await?;
    Ok(Json(Skills {
        scores: skills::SKILLS
            .iter()
            .map(|s| ((*s).to_owned(), found.get(*s).map(|v| v.round() as i32)))
            .collect(),
        course_id: q.course_id,
    }))
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct CourseTime {
    course_id: String,
    seconds: i64,
}

/// Time spent on a line (the Lines summary tile).
#[utoipa::path(get, path = "/me/courses/{id}/time", responses((status = 200, body = CourseTime)))]
async fn course_time(
    user: AuthUser,
    State(pool): State<PgPool>,
    Path(id): Path<String>,
) -> Result<Json<CourseTime>, Problem> {
    let seconds = stats::course_seconds(&pool, user.id, &id).await?;
    Ok(Json(CourseTime {
        course_id: id,
        seconds,
    }))
}

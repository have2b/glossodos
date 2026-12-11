//! Sessions: start (or resume), answer, skip, finish, abandon.
//!
//! The station and every question (with its answer) are snapshotted when a session starts, so a
//! content edit never changes a running session. Answers are graded here; the client only learns
//! the right answer once it has answered or skipped.

use std::collections::BTreeMap;

use axum::http::StatusCode;
use chrono::{DateTime, FixedOffset, Utc};
use common::{events, http::Problem};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection, PgPool, types::Json};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    building,
    events::{ExamFinished, LessonCompleted, PlacementFinished},
    grading::{self, Response},
    peers::{CatalogStation, Exercise, Peers},
    placement::{self, Placement},
};

/// Running XP shown during a session, per correct answer (the final XP is the station's).
pub const XP_PER_CORRECT: i32 = 4;

/// An active session older than this is abandoned when the learner starts the station again.
const STALE_AFTER: chrono::TimeDelta = chrono::TimeDelta::hours(24);

// ---------------------------------------------------------------------------------------------
// What the API returns

/// A session as the learner sees it: questions without answers, and where they are.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct SessionView {
    pub id: Uuid,
    /// `lesson`, `exam` or `placement`.
    pub kind: String,
    /// `active`, `finished` or `abandoned`.
    pub status: String,
    pub station: StationView,
    pub questions: Vec<Question>,
    /// Results of the questions answered or skipped so far, in order.
    pub answered: Vec<AnswerResult>,
    /// Index of the next question to answer (`questions.len()` when all are answered).
    pub position: usize,
    /// Running XP: 4 per correct answer.
    pub xp: i32,
    pub started_at: DateTime<Utc>,
    /// Set once the session is finished.
    pub result: Option<SessionResult>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct StationView {
    pub id: String,
    pub course_id: String,
    pub zone_id: String,
    pub number: i32,
    /// In the target language ("Am Bahnhof").
    pub name: String,
    /// XP for finishing (lessons) or passing (exams).
    pub xp: i32,
    /// Share of correct answers an exam needs; none for lessons.
    pub pass_mark: Option<f64>,
}

/// A question without its answer.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Question {
    pub n: usize,
    /// Catalog's exercise id (exams draw from the whole zone, so this says which one it is).
    pub exercise_id: String,
    /// `choice`, `gap`, `article`, `build`, `listen` or `speak`.
    pub kind: String,
    pub skill: String,
    /// What to do, in the UI language ("How do you say \"thank you\"?").
    pub instruction: String,
    /// The sentence (`___` marks a gap). Never sent for a `listen` question with a clip: the
    /// answer result carries it as `transcript`.
    pub text: Option<String>,
    pub hint: Option<String>,
    /// Choices, or for `build` the word bank.
    pub options: Vec<String>,
    /// `listen` only: the clip to play.
    pub audio_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, ToSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AnswerResult {
    pub correct: bool,
    pub skipped: bool,
    pub correct_answer: String,
    pub note: Option<String>,
    /// `listen` only: the sentence that was spoken, shown once answered.
    pub transcript: Option<String>,
}

impl AnswerResult {
    fn new(x: &Exercise, correct: bool, skipped: bool) -> Self {
        Self {
            correct,
            skipped,
            correct_answer: grading::correct_answer(x),
            note: x.note.clone(),
            transcript: (x.kind == "listen").then(|| x.text.clone()).flatten(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionResult {
    pub correct: i32,
    pub total: i32,
    /// XP earned: the station's for a lesson, an exam's only when passed.
    pub xp: i32,
    pub duration_sec: i64,
    /// Exams only.
    pub passed: Option<bool>,
    /// The stop after this one; none after a failed exam or at the end of the line. After a
    /// placement test, the station the learner now starts at.
    pub next_station: Option<StationRef>,
    /// Placement tests only: where the learner starts.
    pub placement: Option<Placement>,
}

#[derive(Debug, Clone, Serialize, Deserialize, ToSchema, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StationRef {
    pub id: String,
    pub name: String,
}

// ---------------------------------------------------------------------------------------------
// Rows

#[derive(Debug, FromRow)]
struct SessionRow {
    id: Uuid,
    kind: String,
    status: String,
    station: Json<CatalogStation>,
    language: String,
    total: i32,
    started_at: DateTime<Utc>,
    finished_at: Option<DateTime<Utc>>,
    correct: Option<i32>,
    xp: Option<i32>,
    passed: Option<bool>,
    next_station: Option<Json<StationRef>>,
    placement: Option<Json<Placement>>,
}

#[derive(Debug, FromRow)]
struct ItemRow {
    snapshot: Json<Exercise>,
    response: Option<Json<Response>>,
    correct: Option<bool>,
    skipped: bool,
}

impl ItemRow {
    fn answered(&self) -> bool {
        self.correct.is_some()
    }

    fn result(&self) -> AnswerResult {
        AnswerResult::new(&self.snapshot, self.correct == Some(true), self.skipped)
    }
}

async fn session_row(
    conn: &mut PgConnection,
    id: Uuid,
    user: Uuid,
    for_update: bool,
) -> sqlx::Result<Option<SessionRow>> {
    let query = if for_update {
        sqlx::query_as(
            "SELECT id, kind, status, station, language, total, started_at, finished_at, correct, xp,
                    passed, next_station, placement
             FROM sessions WHERE id = $1 AND user_id = $2 FOR UPDATE",
        )
    } else {
        sqlx::query_as(
            "SELECT id, kind, status, station, language, total, started_at, finished_at, correct, xp,
                    passed, next_station, placement
             FROM sessions WHERE id = $1 AND user_id = $2",
        )
    };
    query.bind(id).bind(user).fetch_optional(conn).await
}

async fn item_rows(conn: &mut PgConnection, id: Uuid) -> sqlx::Result<Vec<ItemRow>> {
    sqlx::query_as(
        "SELECT snapshot, response, correct, skipped FROM session_items
         WHERE session_id = $1 ORDER BY ordinal",
    )
    .bind(id)
    .fetch_all(conn)
    .await
}

fn view(row: &SessionRow, items: &[ItemRow]) -> SessionView {
    let answered: Vec<AnswerResult> = items
        .iter()
        .take_while(|i| i.answered())
        .map(ItemRow::result)
        .collect();
    let correct = answered.iter().filter(|a| a.correct).count() as i32;
    let station = &row.station.0;
    SessionView {
        id: row.id,
        kind: row.kind.clone(),
        status: row.status.clone(),
        station: StationView {
            id: station.id.clone(),
            course_id: station.course_id.clone(),
            zone_id: station.zone_id.clone(),
            number: station.number,
            name: station.title.clone(),
            xp: station.xp,
            pass_mark: station.pass_mark,
        },
        questions: items
            .iter()
            .enumerate()
            .map(|(n, item)| {
                let x = &item.snapshot.0;
                Question {
                    n,
                    exercise_id: x.id.clone(),
                    kind: x.kind.clone(),
                    skill: x.skill.clone(),
                    instruction: x.instruction.clone(),
                    // A clip stands in for the sentence (sessions from before clips keep it).
                    text: if x.kind == "listen" && x.audio_url.is_some() {
                        None
                    } else {
                        x.text.clone()
                    },
                    hint: x.hint.clone(),
                    options: x.options.clone(),
                    audio_url: x.audio_url.clone(),
                }
            })
            .collect(),
        position: answered.len(),
        answered,
        xp: correct * XP_PER_CORRECT,
        started_at: row.started_at,
        result: stored_result(row),
    }
}

fn stored_result(row: &SessionRow) -> Option<SessionResult> {
    let finished_at = row.finished_at?;
    Some(SessionResult {
        correct: row.correct.unwrap_or(0),
        total: row.total,
        xp: row.xp.unwrap_or(0),
        duration_sec: (finished_at - row.started_at).num_seconds(),
        passed: row.passed,
        next_station: row.next_station.as_ref().map(|n| n.0.clone()),
        placement: row.placement.as_ref().map(|p| p.0.clone()),
    })
}

fn problem(status: StatusCode, code: &str, detail: impl Into<String>) -> Problem {
    Problem::new(status, Some(detail.into())).with_code(code)
}

fn not_found() -> Problem {
    problem(
        StatusCode::NOT_FOUND,
        "unknown-session",
        "There is no such session.",
    )
}

// ---------------------------------------------------------------------------------------------
// Operations

/// Starts `station_id`, or resumes the learner's running session there.
/// `speaking`: the browser can recognize speech, so `speak` drills can be asked.
pub async fn start(
    pool: &PgPool,
    peers: &Peers,
    user: Uuid,
    station_id: &str,
    language: &str,
    speaking: bool,
) -> Result<SessionView, Problem> {
    if let Some(view) = resume_active(pool, user, station_id).await? {
        return Ok(view);
    }

    let access = peers.access(user, station_id).await?;
    if !access.allowed {
        let status = if access.reason == "unknown-station" {
            StatusCode::NOT_FOUND
        } else {
            StatusCode::FORBIDDEN
        };
        return Err(problem(
            status,
            &access.reason,
            format!("You can't start {station_id} yet."),
        ));
    }
    let station = peers.station(station_id, language).await?.ok_or_else(|| {
        problem(
            StatusCode::NOT_FOUND,
            "unknown-station",
            format!("There is no station {station_id}."),
        )
    })?;

    let id = Uuid::now_v7();
    let mut rng = building::rng_for(id);
    let listening = crate::prefs::listening_on(pool, user).await?;
    let fit = |exercises| {
        let exercises = building::audible(exercises);
        let exercises = if speaking {
            exercises
        } else {
            building::without_speaking(exercises)
        };
        if listening {
            exercises
        } else {
            building::without_sound(exercises)
        }
    };
    let questions = if station.is_exam() {
        let exercises = fit(peers.zone_exercises(&station.zone_id, language).await?);
        building::exam(exercises, building::EXAM_QUESTIONS, &mut rng)
    } else {
        building::lesson(
            fit(peers.station_exercises(station_id, language).await?),
            &mut rng,
        )
    };
    if questions.is_empty() {
        return Err(problem(
            StatusCode::CONFLICT,
            "no-exercises",
            format!("{station_id} has no exercises yet."),
        ));
    }

    match insert(pool, id, user, &station, language, &questions).await {
        Ok(()) => {}
        // Started twice at once (double click, two tabs): the other request won; resume theirs.
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
            if let Some(view) = resume_active(pool, user, station_id).await? {
                return Ok(view);
            }
            return Err(Problem::internal());
        }
        Err(e) => return Err(e.into()),
    }
    tracing::info!(session = %id, station = station_id, questions = questions.len(), "session started");
    load(pool, user, id).await
}

/// Starts a placement test for `course`, or resumes the running one. Only a learner enrolled in the
/// course who hasn't left its first station yet may take it.
pub async fn start_placement(
    pool: &PgPool,
    peers: &Peers,
    user: Uuid,
    course: &str,
    language: &str,
    speaking: bool,
) -> Result<SessionView, Problem> {
    let station_id = placement::station_id(course);
    if let Some(view) = resume_active(pool, user, &station_id).await? {
        return Ok(view);
    }

    let outline = peers.outline(course).await?.ok_or_else(|| {
        problem(
            StatusCode::NOT_FOUND,
            "unknown-course",
            format!("There is no course {course}."),
        )
    })?;
    let zones = placement::zones(&outline);
    let Some((_, first)) = zones.first() else {
        return Err(problem(
            StatusCode::CONFLICT,
            "no-exercises",
            format!("{course} has no stations yet."),
        ));
    };
    let access = peers.access(user, first).await?;
    if !access.allowed || access.reason != "now" {
        let code = if access.reason == "not-enrolled" {
            "not-enrolled"
        } else {
            "placement-closed"
        };
        return Err(problem(
            StatusCode::FORBIDDEN,
            code,
            "A placement test is only for learners at the start of the line.",
        ));
    }

    let listening = crate::prefs::listening_on(pool, user).await?;
    let mut pools = Vec::with_capacity(zones.len());
    for (zone, _) in &zones {
        let exercises = building::audible(peers.zone_exercises(zone, language).await?);
        let exercises = if speaking {
            exercises
        } else {
            building::without_speaking(exercises)
        };
        let exercises = if listening {
            exercises
        } else {
            building::without_sound(exercises)
        };
        pools.push((zone.clone(), exercises));
    }
    let id = Uuid::now_v7();
    let questions = placement::pick(pools, &mut building::rng_for(id));
    if questions.is_empty() {
        return Err(problem(
            StatusCode::CONFLICT,
            "no-exercises",
            format!("{course} has no exercises yet."),
        ));
    }

    let station = placement::station(course, questions.len());
    match insert(pool, id, user, &station, language, &questions).await {
        Ok(()) => {}
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
            if let Some(view) = resume_active(pool, user, &station_id).await? {
                return Ok(view);
            }
            return Err(Problem::internal());
        }
        Err(e) => return Err(e.into()),
    }
    tracing::info!(session = %id, course, questions = questions.len(), "placement started");
    load(pool, user, id).await
}

/// The running session at this station, if any (one stale for a day is abandoned instead).
async fn resume_active(
    pool: &PgPool,
    user: Uuid,
    station_id: &str,
) -> Result<Option<SessionView>, Problem> {
    let active: Option<(Uuid, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, started_at FROM sessions
         WHERE user_id = $1 AND station_id = $2 AND status = 'active'",
    )
    .bind(user)
    .bind(station_id)
    .fetch_optional(pool)
    .await?;
    match active {
        Some((id, started_at)) if Utc::now() - started_at < STALE_AFTER => {
            Ok(Some(load(pool, user, id).await?))
        }
        Some((id, _)) => {
            sqlx::query("UPDATE sessions SET status = 'abandoned' WHERE id = $1")
                .bind(id)
                .execute(pool)
                .await?;
            Ok(None)
        }
        None => Ok(None),
    }
}

async fn insert(
    pool: &PgPool,
    id: Uuid,
    user: Uuid,
    station: &CatalogStation,
    language: &str,
    questions: &[Exercise],
) -> sqlx::Result<()> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "INSERT INTO sessions (id, user_id, course_id, station_id, zone_id, kind, station, language, total, started_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now())",
    )
    .bind(id)
    .bind(user)
    .bind(&station.course_id)
    .bind(&station.id)
    .bind(&station.zone_id)
    .bind(match station.kind.as_str() {
        "exam" | "placement" => station.kind.as_str(),
        _ => "lesson",
    })
    .bind(Json(station))
    .bind(language)
    .bind(questions.len() as i32)
    .execute(&mut *tx)
    .await?;
    for (n, x) in questions.iter().enumerate() {
        sqlx::query(
            "INSERT INTO session_items (session_id, ordinal, exercise_id, snapshot) VALUES ($1, $2, $3, $4)",
        )
        .bind(id)
        .bind(n as i32)
        .bind(&x.id)
        .bind(Json(x))
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

/// The session, if it is the learner's.
pub async fn load(pool: &PgPool, user: Uuid, id: Uuid) -> Result<SessionView, Problem> {
    let mut conn = pool.acquire().await?;
    let row = session_row(&mut conn, id, user, false)
        .await?
        .ok_or_else(not_found)?;
    let items = item_rows(&mut conn, id).await?;
    Ok(view(&row, &items))
}

/// Grades question `n` (`response` = `None` skips it). Questions are answered in order; sending
/// the same answer again returns the same result, so a retried request is harmless.
pub async fn answer(
    pool: &PgPool,
    user: Uuid,
    id: Uuid,
    n: usize,
    response: Option<Response>,
) -> Result<AnswerResult, Problem> {
    let mut tx = pool.begin().await?;
    let row = session_row(&mut tx, id, user, true)
        .await?
        .ok_or_else(not_found)?;
    let items = item_rows(&mut tx, id).await?;
    let item = items.get(n).ok_or_else(|| {
        problem(
            StatusCode::NOT_FOUND,
            "unknown-question",
            format!("There is no question {n}."),
        )
    })?;

    if item.answered() {
        let same = item.response.as_ref().map(|r| &r.0) == response.as_ref();
        return if same {
            Ok(item.result())
        } else {
            Err(problem(
                StatusCode::CONFLICT,
                "already-answered",
                format!("Question {n} is already answered."),
            ))
        };
    }
    if row.status != "active" {
        return Err(problem(
            StatusCode::CONFLICT,
            "session-closed",
            "This session is over.",
        ));
    }
    let position = items.iter().take_while(|i| i.answered()).count();
    if n != position {
        return Err(problem(
            StatusCode::CONFLICT,
            "out-of-order",
            format!("Question {position} comes first."),
        ));
    }

    let correct = match &response {
        Some(r) => grading::grade(&item.snapshot, r).map_err(|e| {
            problem(
                StatusCode::UNPROCESSABLE_ENTITY,
                "invalid-response",
                e.to_string(),
            )
        })?,
        None => false,
    };
    sqlx::query(
        "UPDATE session_items SET response = $3, correct = $4, skipped = $5, answered_at = now()
         WHERE session_id = $1 AND ordinal = $2",
    )
    .bind(id)
    .bind(n as i32)
    .bind(response.as_ref().map(Json))
    .bind(correct)
    .bind(response.is_none())
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;

    Ok(AnswerResult::new(
        &item.snapshot,
        correct,
        response.is_none(),
    ))
}

/// Ends a session whose questions are all answered: scores it, and publishes
/// `practice.lesson-completed` or `practice.exam-finished` (in the same transaction, via the
/// outbox). Finishing twice returns the first result.
pub async fn finish(
    pool: &PgPool,
    peers: &Peers,
    user: Uuid,
    id: Uuid,
    utc_offset_minutes: i32,
) -> Result<SessionResult, Problem> {
    let (row, items) = {
        let mut conn = pool.acquire().await?;
        let row = session_row(&mut conn, id, user, false)
            .await?
            .ok_or_else(not_found)?;
        let items = item_rows(&mut conn, id).await?;
        (row, items)
    };
    if let Some(result) = stored_result(&row) {
        return Ok(result);
    }
    if row.status != "active" {
        return Err(problem(
            StatusCode::CONFLICT,
            "session-closed",
            "This session is over.",
        ));
    }
    if let Some(n) = items.iter().position(|i| !i.answered()) {
        return Err(problem(
            StatusCode::CONFLICT,
            "unanswered",
            format!("Question {n} isn't answered yet."),
        ));
    }

    let station = &row.station.0;
    let score = Score::of(station, &items);
    let placed = (row.kind == "placement")
        .then(|| {
            let answers: Vec<(String, bool)> = items
                .iter()
                .filter_map(|i| Some((i.snapshot.zone_id.clone()?, i.correct == Some(true))))
                .collect();
            placement::place(&answers)
        })
        .flatten();
    let next_station = if let Some(placed) = &placed {
        zone_start(
            peers,
            &station.course_id,
            &placed.start_zone_id,
            &row.language,
        )
        .await
    } else if score.passed != Some(false) {
        next_station(peers, station, &row.language).await
    } else {
        None
    };

    let mut tx = pool.begin().await?;
    let locked = session_row(&mut tx, id, user, true)
        .await?
        .ok_or_else(not_found)?;
    if let Some(result) = stored_result(&locked) {
        return Ok(result); // finished by a concurrent request
    }
    let finished_at: DateTime<Utc> = sqlx::query_scalar(
        "UPDATE sessions SET status = 'finished', finished_at = now(), correct = $2, xp = $3,
             passed = $4, next_station = $5, placement = $6
         WHERE id = $1 RETURNING finished_at",
    )
    .bind(id)
    .bind(score.correct)
    .bind(score.xp)
    .bind(score.passed)
    .bind(next_station.as_ref().map(Json))
    .bind(placed.as_ref().map(Json))
    .fetch_one(&mut *tx)
    .await?;

    let duration_sec = (finished_at - row.started_at).num_seconds();
    let local_time = local_time(finished_at, utc_offset_minutes);
    if row.kind == "placement" {
        // Nothing asked (impossible: starting needs questions) moves nobody.
        if let Some(placed) = &placed {
            let data = PlacementFinished {
                user_id: user,
                session_id: id,
                course_id: station.course_id.clone(),
                start_zone_id: placed.start_zone_id.clone(),
                start_zone_number: placed.start_zone_number,
                zones_passed: placed.zones_passed,
                zone_scores: placed.zone_scores.clone(),
                correct: score.correct,
                total: score.total,
            };
            let envelope = events::Envelope::new(PlacementFinished::KIND, 1, data, Some(user));
            events::add_to_outbox(&mut tx, &envelope).await?;
        }
    } else if station.is_exam() {
        let data = ExamFinished {
            user_id: user,
            session_id: id,
            course_id: station.course_id.clone(),
            station_id: station.id.clone(),
            zone_id: station.zone_id.clone(),
            correct: score.correct,
            total: score.total,
            score: score.ratio(),
            pass_mark: station.pass_mark.unwrap_or(0.0),
            passed: score.passed == Some(true),
            duration_sec,
            xp: score.xp,
            local_time,
        };
        let envelope = events::Envelope::new(ExamFinished::KIND, 1, data, Some(user));
        events::add_to_outbox(&mut tx, &envelope).await?;
    } else {
        let data = LessonCompleted {
            user_id: user,
            session_id: id,
            course_id: station.course_id.clone(),
            station_id: station.id.clone(),
            zone_id: station.zone_id.clone(),
            correct: score.correct,
            total: score.total,
            duration_sec,
            xp: score.xp,
            new_word_ids: station.word_ids.clone(),
            skill_scores: score.skills,
            local_time,
        };
        let envelope = events::Envelope::new(LessonCompleted::KIND, 1, data, Some(user));
        events::add_to_outbox(&mut tx, &envelope).await?;
    }
    tx.commit().await?;

    tracing::info!(session = %id, correct = score.correct, total = score.total, passed = ?score.passed, "session finished");
    Ok(SessionResult {
        correct: score.correct,
        total: score.total,
        xp: score.xp,
        duration_sec,
        passed: score.passed,
        next_station,
        placement: placed,
    })
}

/// The close button: the session ends without a result. Abandoning twice is fine.
pub async fn abandon(pool: &PgPool, user: Uuid, id: Uuid) -> Result<(), Problem> {
    let status: Option<String> = sqlx::query_scalar(
        "UPDATE sessions SET status = CASE WHEN status = 'active' THEN 'abandoned' ELSE status END
         WHERE id = $1 AND user_id = $2 RETURNING status",
    )
    .bind(id)
    .bind(user)
    .fetch_optional(pool)
    .await?;
    match status.as_deref() {
        None => Err(not_found()),
        Some("finished") => Err(problem(
            StatusCode::CONFLICT,
            "session-closed",
            "This session is already finished.",
        )),
        Some(_) => Ok(()),
    }
}

/// `identity.account-deleted`: the learner's sessions go (their items cascade).
pub async fn delete_user(conn: &mut PgConnection, user: Uuid) -> sqlx::Result<u64> {
    Ok(sqlx::query("DELETE FROM sessions WHERE user_id = $1")
        .bind(user)
        .execute(conn)
        .await?
        .rows_affected())
}

async fn next_station(
    peers: &Peers,
    station: &CatalogStation,
    language: &str,
) -> Option<StationRef> {
    let lookup = async {
        let Some(outline) = peers.outline(&station.course_id).await? else {
            return Ok(None);
        };
        let Some(next) = outline.next_after(&station.id) else {
            return Ok(None);
        };
        Ok::<_, crate::peers::PeerError>(peers.station(next, language).await?.map(|s| StationRef {
            id: s.id,
            name: s.title,
        }))
    };
    // The result screen can do without it; finishing must not fail because catalog is slow.
    lookup.await.unwrap_or_else(|error| {
        tracing::warn!(%error, "next station unknown");
        None
    })
}

/// The first station of `zone`, for a placement's result screen (none if catalog doesn't answer).
async fn zone_start(peers: &Peers, course: &str, zone: &str, language: &str) -> Option<StationRef> {
    let lookup = async {
        let Some(outline) = peers.outline(course).await? else {
            return Ok(None);
        };
        let Some((_, first)) = placement::zones(&outline)
            .into_iter()
            .find(|(z, _)| z == zone)
        else {
            return Ok(None);
        };
        Ok::<_, crate::peers::PeerError>(peers.station(&first, language).await?.map(|s| {
            StationRef {
                id: s.id,
                name: s.title,
            }
        }))
    };
    lookup.await.unwrap_or_else(|error| {
        tracing::warn!(%error, "placement start station unknown");
        None
    })
}

/// "2026-12-04T19:30:05+07:00": when the learner finished, on their clock (streaks and the
/// heatmap count local days).
fn local_time(at: DateTime<Utc>, utc_offset_minutes: i32) -> String {
    let offset = FixedOffset::east_opt(utc_offset_minutes.clamp(-14 * 60, 14 * 60) * 60)
        .unwrap_or_else(|| FixedOffset::east_opt(0).expect("zero offset"));
    at.with_timezone(&offset)
        .to_rfc3339_opts(chrono::SecondsFormat::Secs, false)
}

struct Score {
    correct: i32,
    total: i32,
    xp: i32,
    passed: Option<bool>,
    /// Share of correct answers per skill, for the skills the session asked.
    skills: BTreeMap<String, f64>,
}

impl Score {
    fn of(station: &CatalogStation, items: &[ItemRow]) -> Self {
        let total = items.len() as i32;
        let correct = items.iter().filter(|i| i.correct == Some(true)).count() as i32;
        let passed = station.is_exam().then(|| {
            let mark = station.pass_mark.unwrap_or(0.8);
            total > 0 && f64::from(correct) / f64::from(total) >= mark - 1e-9
        });
        let xp = if passed == Some(false) { 0 } else { station.xp };

        let mut per_skill: BTreeMap<String, (u32, u32)> = BTreeMap::new();
        for item in items {
            let entry = per_skill.entry(item.snapshot.skill.clone()).or_default();
            entry.1 += 1;
            if item.correct == Some(true) {
                entry.0 += 1;
            }
        }
        let skills = per_skill
            .into_iter()
            .map(|(skill, (right, asked))| (skill, round3(f64::from(right) / f64::from(asked))))
            .collect();
        Self {
            correct,
            total,
            xp,
            passed,
            skills,
        }
    }

    fn ratio(&self) -> f64 {
        if self.total == 0 {
            0.0
        } else {
            round3(f64::from(self.correct) / f64::from(self.total))
        }
    }
}

fn round3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::peers::ExerciseAnswer;

    fn station(kind: &str) -> CatalogStation {
        CatalogStation {
            id: "de-a1-am-bahnhof".into(),
            course_id: "de-a1".into(),
            zone_id: "de-a1-zone-2".into(),
            kind: kind.into(),
            title: "Am Bahnhof".into(),
            number: 6,
            minutes: 6,
            xp: if kind == "exam" { 50 } else { 20 },
            pass_mark: (kind == "exam").then_some(0.8),
            questions: 5,
            word_ids: vec!["de-bahnhof".into()],
        }
    }

    fn item(skill: &str, correct: bool) -> ItemRow {
        ItemRow {
            snapshot: Json(Exercise {
                id: "x".into(),
                station_id: "s".into(),
                kind: "choice".into(),
                skill: skill.into(),
                instruction: "i".into(),
                text: None,
                hint: None,
                options: vec!["a".into(), "b".into()],
                answer: ExerciseAnswer {
                    index: Some(0),
                    tokens: None,
                },
                note: None,
                zone_id: None,
                audio_url: None,
            }),
            response: Some(Json(Response::Choice {
                choice: if correct { 0 } else { 1 },
            })),
            correct: Some(correct),
            skipped: false,
        }
    }

    #[test]
    fn lessons_award_the_station_xp_whatever_the_score() {
        let items = [
            item("reading", true),
            item("writing", false),
            item("writing", true),
        ];
        let score = Score::of(&station("lesson"), &items);
        assert_eq!(
            (score.correct, score.total, score.xp, score.passed),
            (2, 3, 20, None)
        );
        assert_eq!(score.skills["reading"], 1.0);
        assert_eq!(score.skills["writing"], 0.5);
    }

    #[test]
    fn exams_pass_at_the_mark() {
        let pass: Vec<_> = (0..10).map(|i| item("reading", i < 8)).collect();
        let score = Score::of(&station("exam"), &pass);
        assert_eq!(
            (score.passed, score.xp, score.ratio()),
            (Some(true), 50, 0.8)
        );

        let fail: Vec<_> = (0..10).map(|i| item("reading", i < 7)).collect();
        let score = Score::of(&station("exam"), &fail);
        assert_eq!((score.passed, score.xp), (Some(false), 0));
    }

    #[test]
    fn local_time_uses_the_learner_offset() {
        let at = DateTime::parse_from_rfc3339("2026-12-04T12:30:05Z")
            .unwrap()
            .with_timezone(&Utc);
        assert_eq!(local_time(at, 420), "2026-12-04T19:30:05+07:00");
        assert_eq!(local_time(at, 0), "2026-12-04T12:30:05+00:00");
        assert_eq!(local_time(at, 10_000), "2026-12-05T02:30:05+14:00");
    }

    #[test]
    fn the_view_hides_answers_and_counts_running_xp() {
        let row = SessionRow {
            id: Uuid::nil(),
            kind: "lesson".into(),
            status: "active".into(),
            station: Json(station("lesson")),
            language: "en".into(),
            total: 3,
            started_at: Utc::now(),
            finished_at: None,
            correct: None,
            xp: None,
            passed: None,
            next_station: None,
            placement: None,
        };
        let mut open = item("reading", false);
        open.correct = None;
        open.response = None;
        let items = [item("reading", true), item("reading", false), open];
        let v = view(&row, &items);
        assert_eq!(v.position, 2);
        assert_eq!(v.xp, XP_PER_CORRECT);
        assert_eq!(v.answered.len(), 2);
        assert!(v.result.is_none());
        let json = serde_json::to_value(&v).unwrap().to_string();
        assert!(!json.contains("\"answer\""), "{json}");
        assert!(!json.contains("\"index\""), "{json}");
    }
}

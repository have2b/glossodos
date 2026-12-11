//! HTTP API (behind the gateway at `/api/review/**`). Every route needs a signed-in learner.

use std::sync::Arc;

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, post},
};
use chrono::{DateTime, SubsecRound, Utc};
use common::{auth::AuthUser, dates, http::Problem};
use serde::{Deserialize, Serialize};
use sqlx::PgPool;
use utoipa::{IntoParams, OpenApi, ToSchema};
use uuid::Uuid;

use crate::{
    cards::{self, CardRow, Source},
    events::CardReviewed,
    peers::{Catalog, WordForm, WordInfo},
    scheduling::{CardState, Grade, Intervals},
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub catalog: Catalog,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/queue", get(queue))
        .route("/summary", get(summary))
        .route("/cards", post(add))
        .route("/cards/word/{word_id}", get(card_for_word))
        .route("/cards/{id}/review", post(review))
        .with_state(state)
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
    info(title = "Glossodos review", version = "v1"),
    paths(queue, summary, add, card_for_word, review),
    components(schemas(
        QueueCard,
        Intervals,
        CardState,
        WordForm,
        Summary,
        ComingUp,
        AddRequest,
        AddedCard,
        ReviewRequest,
        ReviewedCard
    ))
)]
struct ApiDoc;

pub const MAX_QUEUE: i64 = 50;

/// Now, at the database's precision (microseconds), so what a rating returns equals what is stored.
fn now() -> DateTime<Utc> {
    Utc::now().trunc_subsecs(6)
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct QueueQuery {
    /// Only this course's cards; every course when left out.
    course_id: Option<String>,
    /// At most this many cards (default 20, at most 50).
    limit: Option<i64>,
    /// The browser's IANA time zone; remembered for the daily new-card limit.
    timezone: Option<String>,
}

/// A card ready to show: word content in the UI language and the four next intervals.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct QueueCard {
    id: Uuid,
    course_id: String,
    word_id: String,
    /// Zone of the line that introduces the word (1-based).
    zone: i32,
    /// `noun`, `verb` or `other`.
    part_of_speech: &'static str,
    article: Option<String>,
    word: String,
    ipa: Option<String>,
    translation: Option<String>,
    example: Option<String>,
    example_translation: Option<String>,
    forms: Vec<WordForm>,
    audio_url: Option<String>,
    state: CardState,
    intervals: Intervals,
}

impl QueueCard {
    fn new(card: &CardRow, info: &WordInfo, intervals: Intervals) -> Self {
        let w = &info.word;
        Self {
            id: card.id,
            course_id: card.course_id.clone(),
            word_id: card.word_id.clone(),
            zone: info.zone,
            part_of_speech: match w.part_of_speech.as_str() {
                "noun" => "noun",
                "verb" => "verb",
                _ => "other",
            },
            article: w.article.clone(),
            word: w.lemma.clone(),
            ipa: w.ipa.clone(),
            translation: w.translation.clone(),
            example: w.example.as_ref().map(|e| e.text.clone()),
            example_translation: w.example.as_ref().and_then(|e| e.translation.clone()),
            forms: w.forms.clone(),
            audio_url: w.audio_url.clone(),
            state: card.memory().state,
            intervals,
        }
    }
}

/// Pairs cards with their words; cards whose word catalog no longer has are left out.
async fn with_words(
    catalog: &Catalog,
    cards: &[CardRow],
    language: &str,
) -> Result<Vec<(CardRow, Arc<WordInfo>)>, Problem> {
    let ids: Vec<String> = cards.iter().map(|c| c.word_id.clone()).collect();
    let words = catalog.words(&ids, language).await?;
    Ok(cards
        .iter()
        .filter_map(|c| {
            words
                .iter()
                .find(|w| w.word.id == c.word_id)
                .map(|w| (c.clone(), w.clone()))
        })
        .collect())
}

/// Due cards first, then new cards up to today's remaining new-card limit.
#[utoipa::path(get, path = "/queue", params(QueueQuery),
    responses((status = 200, body = [QueueCard]), (status = 503, description = "catalog-unavailable")))]
async fn queue(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<QueueQuery>,
) -> Result<Json<Vec<QueueCard>>, Problem> {
    if let Some(tz) = &q.timezone {
        cards::set_timezone(&state.pool, user.id, tz).await?;
    }
    let now = now();
    let prefs = cards::prefs(&state.pool, user.id).await?;
    let new_left = cards::new_left_today(&state.pool, user.id, &prefs, now).await?;
    let limit = q.limit.unwrap_or(20).clamp(1, MAX_QUEUE);
    let rows = cards::queue(
        &state.pool,
        user.id,
        q.course_id.as_deref(),
        limit,
        new_left,
        now,
    )
    .await?;

    let scheduler = prefs.scheduler();
    let paired = with_words(&state.catalog, &rows, &user.locale).await?;
    Ok(Json(
        paired
            .iter()
            .map(|(card, info)| {
                QueueCard::new(card, info, scheduler.intervals(&card.memory(), now))
            })
            .collect(),
    ))
}

#[derive(Debug, Deserialize, IntoParams)]
#[serde(rename_all = "camelCase")]
pub struct SummaryQuery {
    course_id: Option<String>,
    timezone: Option<String>,
}

/// Today's counts, for the nav badge, the Review side panel and Home.
#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    /// Cards seen before that are due now.
    due_review: i64,
    /// New cards still allowed today.
    due_new: i64,
    /// Cards in the review state (also the "Words" tile on Progress).
    learned: i64,
    /// Cards that reached the review state in the last 7 days.
    learned_this_week: i64,
    estimated_minutes: i64,
    /// When the next card comes back, if none is due now.
    next_due_at: Option<DateTime<Utc>>,
    coming_up: Vec<ComingUp>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ComingUp {
    word_id: String,
    article: Option<String>,
    word: String,
    translation: Option<String>,
    due_at: DateTime<Utc>,
}

#[utoipa::path(get, path = "/summary", params(SummaryQuery),
    responses((status = 200, body = Summary)))]
async fn summary(
    State(state): State<AppState>,
    user: AuthUser,
    Query(q): Query<SummaryQuery>,
) -> Result<Json<Summary>, Problem> {
    if let Some(tz) = &q.timezone {
        cards::set_timezone(&state.pool, user.id, tz).await?;
    }
    let now = now();
    let course = q.course_id.as_deref();
    let prefs = cards::prefs(&state.pool, user.id).await?;
    let new_left = cards::new_left_today(&state.pool, user.id, &prefs, now).await?;
    let counts = cards::counts(&state.pool, user.id, course, new_left, now).await?;

    // "Coming up" is a nicety: without catalog the counts still answer.
    let upcoming = cards::coming_up(&state.pool, user.id, course, 4, now).await?;
    let coming_up = match with_words(&state.catalog, &upcoming, &user.locale).await {
        Ok(paired) => paired
            .into_iter()
            .map(|(card, info)| ComingUp {
                word_id: card.word_id,
                article: info.word.article.clone(),
                word: info.word.lemma.clone(),
                translation: info.word.translation.clone(),
                due_at: card.due,
            })
            .collect(),
        Err(_) => Vec::new(),
    };

    Ok(Json(Summary {
        due_review: counts.due_review,
        due_new: counts.due_new,
        learned: counts.learned,
        learned_this_week: counts.learned_this_week,
        estimated_minutes: cards::estimated_minutes(counts.due_review, counts.due_new),
        next_due_at: if counts.due_review + counts.due_new > 0 {
            None
        } else {
            counts.next_due_at
        },
        coming_up,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AddRequest {
    word_id: String,
    course_id: String,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AddedCard {
    id: Uuid,
    word_id: String,
    /// False when the word already had a card.
    created: bool,
}

/// Adds a word to the review deck ("Add to my review deck"). Idempotent.
#[utoipa::path(post, path = "/cards", request_body = AddRequest,
    responses((status = 201, body = AddedCard), (status = 200, body = AddedCard, description = "already in the deck"),
        (status = 404, description = "unknown-word")))]
async fn add(
    State(state): State<AppState>,
    user: AuthUser,
    Json(body): Json<AddRequest>,
) -> Result<(StatusCode, Json<AddedCard>), Problem> {
    if let Some(card) = cards::find_by_word(&state.pool, user.id, &body.word_id).await? {
        return Ok((
            StatusCode::OK,
            Json(AddedCard {
                id: card.id,
                word_id: card.word_id,
                created: false,
            }),
        ));
    }
    let known = state
        .catalog
        .words(std::slice::from_ref(&body.word_id), &user.locale)
        .await?;
    if known.is_empty() {
        return Err(Problem::not_found("No such word.").with_code("unknown-word"));
    }

    let mut conn = state.pool.acquire().await?;
    let created = cards::create(
        &mut conn,
        user.id,
        &body.course_id,
        std::slice::from_ref(&body.word_id),
        Source::Manual,
        now(),
    )
    .await?;
    drop(conn);
    let card = cards::find_by_word(&state.pool, user.id, &body.word_id)
        .await?
        .ok_or_else(Problem::internal)?;
    Ok((
        if created > 0 {
            StatusCode::CREATED
        } else {
            StatusCode::OK
        },
        Json(AddedCard {
            id: card.id,
            word_id: card.word_id,
            created: created > 0,
        }),
    ))
}

/// The learner's card for a word, if it is in their deck (Home's word of the day).
#[utoipa::path(get, path = "/cards/word/{word_id}",
    responses((status = 200, body = AddedCard), (status = 404, description = "not in the deck")))]
async fn card_for_word(
    State(state): State<AppState>,
    user: AuthUser,
    Path(word_id): Path<String>,
) -> Result<Json<AddedCard>, Problem> {
    let card = cards::find_by_word(&state.pool, user.id, &word_id)
        .await?
        .ok_or_else(|| Problem::not_found("Not in the deck."))?;
    Ok(Json(AddedCard {
        id: card.id,
        word_id: card.word_id,
        created: false,
    }))
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReviewRequest {
    /// 1 Again, 2 Hard, 3 Good, 4 Easy.
    rating: u8,
    #[serde(default)]
    duration_ms: i32,
    /// Chosen by the client, so a retried request is applied once.
    review_id: Option<Uuid>,
}

#[derive(Debug, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedCard {
    id: Uuid,
    state: CardState,
    due: DateTime<Utc>,
    scheduled_days: i64,
}

/// Records a rating and reschedules the card.
#[utoipa::path(post, path = "/cards/{id}/review", request_body = ReviewRequest,
    responses((status = 200, body = ReviewedCard), (status = 400, description = "bad-rating"), (status = 404)))]
async fn review(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<Uuid>,
    Json(body): Json<ReviewRequest>,
) -> Result<Json<ReviewedCard>, Problem> {
    let grade = Grade::from_number(body.rating).ok_or_else(|| {
        Problem::new(
            StatusCode::BAD_REQUEST,
            Some("rating must be 1 to 4.".into()),
        )
        .with_code("bad-rating")
    })?;
    let prefs = cards::prefs(&state.pool, user.id).await?;
    let now = now();

    let review_id = body.review_id.unwrap_or_else(Uuid::now_v7);

    let mut tx = state.pool.begin().await?;
    let rated = cards::rate(
        &mut tx,
        user.id,
        id,
        review_id,
        grade,
        body.duration_ms,
        &prefs,
        now,
    )
    .await?
    .ok_or_else(|| Problem::not_found("No such card."))?;
    if rated.applied {
        let event = CardReviewed {
            user_id: user.id,
            review_id,
            course_id: rated.card.course_id.clone(),
            card_id: rated.card.id,
            word_id: rated.card.word_id.clone(),
            rating: grade.number(),
            correct: grade.number() > 1,
            duration_ms: body.duration_ms.max(0),
            state: rated.after.state.as_str(),
            local_time: dates::local_time(now, prefs.zone()),
        };
        common::events::add_to_outbox(
            &mut tx,
            &common::events::Envelope::new(CardReviewed::KIND, 1, event, Some(user.id)),
        )
        .await?;
    }
    tx.commit().await?;

    Ok(Json(ReviewedCard {
        id: rated.card.id,
        state: rated.after.state,
        due: rated.after.due,
        scheduled_days: rated.after.scheduled_days,
    }))
}

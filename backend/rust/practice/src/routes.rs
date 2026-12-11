//! HTTP API (behind the gateway at `/api/practice/**`). Every route needs a signed-in learner.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode, header},
    routing::{get, post},
};
use common::{auth::AuthUser, http::Problem};
use serde::Deserialize;
use sqlx::PgPool;
use utoipa::{OpenApi, ToSchema};
use uuid::Uuid;

use crate::{
    grading::Response,
    peers::Peers,
    sessions::{self, AnswerResult, Question, SessionResult, SessionView, StationRef, StationView},
};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub peers: Peers,
}

pub fn router(state: AppState) -> Router {
    Router::new()
        .route("/sessions", post(start))
        .route("/placements", post(start_placement))
        .route("/sessions/{id}", get(load))
        .route("/sessions/{id}/items/{n}/answer", post(answer))
        .route("/sessions/{id}/items/{n}/skip", post(skip))
        .route("/sessions/{id}/finish", post(finish))
        .route("/sessions/{id}/abandon", post(abandon))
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
    info(title = "Glossodos practice", version = "v1"),
    paths(start, start_placement, load, answer, skip, finish, abandon),
    components(schemas(
        StartRequest,
        PlacementRequest,
        crate::placement::Placement,
        FinishRequest,
        Response,
        SessionView,
        StationView,
        Question,
        AnswerResult,
        SessionResult,
        StationRef
    ))
)]
struct ApiDoc;

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct StartRequest {
    station_id: String,
    /// Whether the browser can recognize speech: without it, no `speak` drills.
    #[serde(default)]
    speech_recognition: bool,
}

#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FinishRequest {
    /// The learner's offset from UTC (`-new Date().getTimezoneOffset()`), for local-day streaks.
    #[serde(default)]
    utc_offset_minutes: i32,
}

/// Starts a lesson or exam at a station, or resumes the learner's running session there.
#[utoipa::path(post, path = "/sessions", request_body = StartRequest,
    responses((status = 200, body = SessionView), (status = 403, description = "locked, not-enrolled or not-on-line"), (status = 404, description = "unknown-station")))]
async fn start(
    user: AuthUser,
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<StartRequest>,
) -> Result<Json<SessionView>, Problem> {
    let language = language(&headers, &user);
    sessions::start(
        &state.pool,
        &state.peers,
        user.id,
        &body.station_id,
        &language,
        body.speech_recognition,
    )
    .await
    .map(Json)
}

#[derive(Debug, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct PlacementRequest {
    course_id: String,
    /// As for a lesson.
    #[serde(default)]
    speech_recognition: bool,
}

/// Starts a placement test for a course the learner just enrolled in, or resumes it. Answer,
/// skip, finish and abandon it like any session; finishing places the learner on the line.
#[utoipa::path(post, path = "/placements", request_body = PlacementRequest,
    responses((status = 200, body = SessionView), (status = 403, description = "not-enrolled or placement-closed (already past the first station)"), (status = 404, description = "unknown-course")))]
async fn start_placement(
    user: AuthUser,
    headers: HeaderMap,
    State(state): State<AppState>,
    Json(body): Json<PlacementRequest>,
) -> Result<Json<SessionView>, Problem> {
    let language = language(&headers, &user);
    sessions::start_placement(
        &state.pool,
        &state.peers,
        user.id,
        &body.course_id,
        &language,
        body.speech_recognition,
    )
    .await
    .map(Json)
}

/// A session with its questions (no answers) and how far the learner got: for reloads.
#[utoipa::path(get, path = "/sessions/{id}", responses((status = 200, body = SessionView), (status = 404)))]
async fn load(
    user: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<SessionView>, Problem> {
    sessions::load(&state.pool, user.id, id).await.map(Json)
}

/// Answers question `n`: `{ "choice": 1 }`, `{ "tokens": [2, 0, 1] }` for build questions, or
/// `{ "transcript": "…" }` for speaking drills.
#[utoipa::path(post, path = "/sessions/{id}/items/{n}/answer", request_body = Response,
    responses((status = 200, body = AnswerResult), (status = 409, description = "out-of-order, already-answered or session-closed"), (status = 422, description = "invalid-response")))]
async fn answer(
    user: AuthUser,
    State(state): State<AppState>,
    Path((id, n)): Path<(Uuid, usize)>,
    Json(response): Json<Response>,
) -> Result<Json<AnswerResult>, Problem> {
    sessions::answer(&state.pool, user.id, id, n, Some(response))
        .await
        .map(Json)
}

/// Skips question `n`: it counts as wrong, and the answer is shown.
#[utoipa::path(post, path = "/sessions/{id}/items/{n}/skip", responses((status = 200, body = AnswerResult)))]
async fn skip(
    user: AuthUser,
    State(state): State<AppState>,
    Path((id, n)): Path<(Uuid, usize)>,
) -> Result<Json<AnswerResult>, Problem> {
    sessions::answer(&state.pool, user.id, id, n, None)
        .await
        .map(Json)
}

/// Ends a session whose questions are all answered, and publishes the result.
#[utoipa::path(post, path = "/sessions/{id}/finish", request_body = FinishRequest,
    responses((status = 200, body = SessionResult), (status = 409, description = "unanswered or session-closed")))]
async fn finish(
    user: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    body: Option<Json<FinishRequest>>,
) -> Result<Json<SessionResult>, Problem> {
    let body = body.map(|Json(b)| b).unwrap_or_default();
    sessions::finish(
        &state.pool,
        &state.peers,
        user.id,
        id,
        body.utc_offset_minutes,
    )
    .await
    .map(Json)
}

/// Leaves a session unfinished (the close button).
#[utoipa::path(post, path = "/sessions/{id}/abandon", responses((status = 204), (status = 409, description = "already finished")))]
async fn abandon(
    user: AuthUser,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, Problem> {
    sessions::abandon(&state.pool, user.id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// The UI language for content: the browser's `Accept-Language` (the app sends its locale),
/// else the account's.
fn language(headers: &HeaderMap, user: &AuthUser) -> String {
    headers
        .get(header::ACCEPT_LANGUAGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split([',', ';', '-']).next())
        .map(|tag| tag.trim().to_ascii_lowercase())
        .filter(|tag| matches!(tag.as_str(), "en" | "vi" | "de"))
        .unwrap_or_else(|| user.locale.clone())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user() -> AuthUser {
        AuthUser {
            id: Uuid::nil(),
            locale: "en".into(),
            name: None,
        }
    }

    #[test]
    fn language_comes_from_the_header_else_the_account() {
        let mut headers = HeaderMap::new();
        assert_eq!(language(&headers, &user()), "en");
        headers.insert(header::ACCEPT_LANGUAGE, "vi-VN,vi;q=0.9".parse().unwrap());
        assert_eq!(language(&headers, &user()), "vi");
        headers.insert(header::ACCEPT_LANGUAGE, "fr".parse().unwrap());
        assert_eq!(language(&headers, &user()), "en");
    }

    #[test]
    fn the_openapi_document_lists_every_route() {
        let doc = serde_json::to_value(ApiDoc::openapi()).unwrap();
        let paths = doc["paths"].as_object().unwrap();
        for path in [
            "/sessions",
            "/sessions/{id}",
            "/sessions/{id}/items/{n}/answer",
            "/sessions/{id}/items/{n}/skip",
            "/sessions/{id}/finish",
            "/sessions/{id}/abandon",
            "/placements",
        ] {
            assert!(paths.contains_key(path), "{path}");
        }
    }
}

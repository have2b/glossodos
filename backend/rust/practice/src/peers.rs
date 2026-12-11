//! What practice asks catalog and learner, over their `/internal/**` endpoints.

use axum::http::StatusCode;
use common::{
    http::Problem,
    internal::{InternalClient, InternalError},
    peers,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Catalog's `InternalStation`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CatalogStation {
    pub id: String,
    pub course_id: String,
    pub zone_id: String,
    /// `lesson` or `exam`.
    pub kind: String,
    /// In the target language ("Am Bahnhof").
    pub title: String,
    pub number: i32,
    pub minutes: i32,
    pub xp: i32,
    /// Share of correct answers an exam needs (0.8); none for lessons.
    pub pass_mark: Option<f64>,
    pub questions: i32,
    #[serde(default)]
    pub word_ids: Vec<String>,
}

impl CatalogStation {
    pub fn is_exam(&self) -> bool {
        self.kind == "exam"
    }
}

/// Catalog's `InternalExercise`: an exercise with its answer, text in the UI language.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Exercise {
    pub id: String,
    pub station_id: String,
    /// `choice`, `gap`, `article`, `build`, `listen` or `speak`.
    pub kind: String,
    pub skill: String,
    pub instruction: String,
    /// The sentence (with `___` for a gap), or what is spoken for `listen`.
    pub text: Option<String>,
    pub hint: Option<String>,
    /// Choices, or for `build` the word bank.
    pub options: Vec<String>,
    pub answer: ExerciseAnswer,
    pub note: Option<String>,
    /// Placement questions only: the zone the question tests (set by practice, not catalog).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub zone_id: Option<String>,
    /// `listen` only: the generated clip of `text`, whose URL doesn't reveal it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio_url: Option<String>,
}

/// The index of the right option, or for `build` the words in order.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ExerciseAnswer {
    pub index: Option<usize>,
    pub tokens: Option<Vec<String>>,
}

/// Catalog's course outline: every stop in order.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Outline {
    pub stations: Vec<OutlineStop>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutlineStop {
    pub id: String,
    #[serde(default)]
    pub zone_id: String,
}

impl Outline {
    /// The stop after `station_id`, if there is one.
    pub fn next_after(&self, station_id: &str) -> Option<&str> {
        let i = self.stations.iter().position(|s| s.id == station_id)?;
        self.stations.get(i + 1).map(|s| s.id.as_str())
    }
}

/// Learner's answer to "may this user start this station?". `reason` is the station's state when
/// allowed (`done`, `now`), else `locked`, `not-enrolled`, `not-on-line` or `unknown-station`.
#[derive(Debug, Clone, Deserialize)]
pub struct StationAccess {
    pub allowed: bool,
    pub reason: String,
}

/// A peer didn't answer usefully; becomes a 503 with `code: <peer>-unavailable`.
#[derive(Debug, thiserror::Error)]
#[error("{peer} is unavailable: {source}")]
pub struct PeerError {
    peer: &'static str,
    #[source]
    source: InternalError,
}

impl From<PeerError> for Problem {
    fn from(error: PeerError) -> Self {
        tracing::warn!(error = %error, "peer call failed");
        Problem::new(
            StatusCode::SERVICE_UNAVAILABLE,
            Some(format!("{} is unavailable right now.", error.peer)),
        )
        .with_code(format!("{}-unavailable", error.peer))
    }
}

/// Clients for catalog and learner.
#[derive(Clone)]
pub struct Peers {
    client: InternalClient,
    catalog: String,
    learner: String,
}

impl Peers {
    pub fn from_env() -> anyhow::Result<Self> {
        Ok(Self {
            client: InternalClient::from_env()?,
            catalog: peers::url("catalog")?,
            learner: peers::url("learner")?,
        })
    }

    /// Peers at fixed addresses (tests).
    #[cfg(test)]
    pub fn at(catalog: &str, learner: &str) -> Self {
        Self {
            client: InternalClient::new("test-secret").expect("client"),
            catalog: catalog.to_owned(),
            learner: learner.to_owned(),
        }
    }

    pub async fn access(&self, user: Uuid, station: &str) -> Result<StationAccess, PeerError> {
        let path = format!("/internal/users/{user}/stations/{station}/access");
        self.client
            .get_json(&self.learner, &path, None)
            .await
            .map_err(|source| PeerError {
                peer: "learner",
                source,
            })
    }

    /// `None` when catalog has no such station.
    pub async fn station(
        &self,
        id: &str,
        language: &str,
    ) -> Result<Option<CatalogStation>, PeerError> {
        self.catalog_optional(&format!("/internal/stations/{id}"), language)
            .await
    }

    /// The station's exercises in authored order.
    pub async fn station_exercises(
        &self,
        id: &str,
        language: &str,
    ) -> Result<Vec<Exercise>, PeerError> {
        let path = format!("/internal/stations/{id}/exercises");
        Ok(self
            .catalog_optional(&path, language)
            .await?
            .unwrap_or_default())
    }

    /// An exam's pool: every exercise of every station in the zone.
    pub async fn zone_exercises(
        &self,
        zone: &str,
        language: &str,
    ) -> Result<Vec<Exercise>, PeerError> {
        let path = format!("/internal/zones/{zone}/exercises");
        Ok(self
            .catalog_optional(&path, language)
            .await?
            .unwrap_or_default())
    }

    pub async fn outline(&self, course: &str) -> Result<Option<Outline>, PeerError> {
        self.catalog_optional(&format!("/internal/courses/{course}/outline"), "en")
            .await
    }

    async fn catalog_optional<T: serde::de::DeserializeOwned>(
        &self,
        path: &str,
        language: &str,
    ) -> Result<Option<T>, PeerError> {
        match self
            .client
            .get_json(&self.catalog, path, Some(language))
            .await
        {
            Ok(value) => Ok(Some(value)),
            Err(e) if e.status() == Some(StatusCode::NOT_FOUND) => Ok(None),
            Err(source) => Err(PeerError {
                peer: "catalog",
                source,
            }),
        }
    }
}

//! Calls to other services' internal endpoints (`/internal/**`).
//!
//! Those endpoints need the `X-Glossodos-Internal` header with the shared `Internal__Secret`; the
//! gateway never forwards them, so only services reach them. This is the Rust side of the .NET
//! `AddInternalSecret()` handler. Calls carry the current `traceparent`, so they join the trace,
//! and the caller's `Accept-Language`, so localized content comes back in the learner's language.

use std::time::Duration;

use reqwest::{StatusCode, header};
use serde::{Serialize, de::DeserializeOwned};

use crate::config::{self, ConfigError};

/// Header that carries the shared secret.
pub const HEADER: &str = "X-Glossodos-Internal";

/// Why an internal call failed.
#[derive(Debug, thiserror::Error)]
pub enum InternalError {
    /// The peer answered with an error status; `code` is the problem's `code`, if any.
    #[error("{url} answered {status}")]
    Status {
        url: String,
        status: StatusCode,
        code: Option<String>,
    },
    /// No answer (connection refused, timeout, TLS...).
    #[error("{url}: {message}")]
    Unavailable { url: String, message: String },
    /// An answer that isn't the expected JSON.
    #[error("{url}: unexpected body: {message}")]
    Decode { url: String, message: String },
}

impl InternalError {
    /// The status the peer answered, if it answered.
    pub fn status(&self) -> Option<StatusCode> {
        match self {
            Self::Status { status, .. } => Some(*status),
            _ => None,
        }
    }
}

/// HTTP client for internal endpoints. Cheap to clone.
#[derive(Clone)]
pub struct InternalClient {
    http: reqwest::Client,
    secret: String,
}

impl InternalClient {
    /// Reads the secret from `Internal__Secret` (or `INTERNAL_SECRET`).
    pub fn from_env() -> anyhow::Result<Self> {
        let secret = config::env("Internal__Secret")
            .or_else(|| config::env("INTERNAL_SECRET"))
            .ok_or_else(|| {
                ConfigError::Missing("internal secret".into(), "Internal__Secret".into())
            })?;
        Self::new(secret)
    }

    pub fn new(secret: impl Into<String>) -> anyhow::Result<Self> {
        // reqwest is built without its own crypto provider (see the workspace Cargo.toml).
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()?;
        Ok(Self {
            http,
            secret: secret.into(),
        })
    }

    /// `GET {base}{path}` → JSON. `language` is passed on as `Accept-Language`.
    #[tracing::instrument(name = "internal GET", skip(self, base), fields(peer = %base))]
    pub async fn get_json<T: DeserializeOwned>(
        &self,
        base: &str,
        path: &str,
        language: Option<&str>,
    ) -> Result<T, InternalError> {
        let url = format!("{base}{path}");
        let request = self.http.get(&url);
        self.send(url, request, language).await
    }

    /// `POST {base}{path}` with a JSON body → JSON. `language` is passed on as `Accept-Language`.
    #[tracing::instrument(name = "internal POST", skip(self, base, body), fields(peer = %base))]
    pub async fn post_json<B: Serialize + ?Sized, T: DeserializeOwned>(
        &self,
        base: &str,
        path: &str,
        body: &B,
        language: Option<&str>,
    ) -> Result<T, InternalError> {
        let url = format!("{base}{path}");
        let request = self.http.post(&url).json(body);
        self.send(url, request, language).await
    }

    /// Adds the secret, language and trace headers, sends, and maps the answer.
    async fn send<T: DeserializeOwned>(
        &self,
        url: String,
        mut request: reqwest::RequestBuilder,
        language: Option<&str>,
    ) -> Result<T, InternalError> {
        request = request.header(HEADER, &self.secret);
        if let Some(language) = language {
            request = request.header(header::ACCEPT_LANGUAGE, language);
        }
        if let Some(traceparent) = crate::events::current_traceparent() {
            request = request.header("traceparent", traceparent);
        }

        let response = request
            .send()
            .await
            .map_err(|e| InternalError::Unavailable {
                url: url.clone(),
                message: e.to_string(),
            })?;
        let status = response.status();
        if !status.is_success() {
            let code = response
                .json::<serde_json::Value>()
                .await
                .ok()
                .and_then(|body| body.get("code")?.as_str().map(str::to_owned));
            return Err(InternalError::Status { url, status, code });
        }
        response.json().await.map_err(|e| InternalError::Decode {
            url,
            message: e.to_string(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::http::Problem;
    use axum::{
        Json, Router,
        http::{HeaderMap, StatusCode as AxumStatus},
        response::IntoResponse,
        routing::{get, post},
    };

    /// A peer that echoes the headers it got, or answers 403 `locked` without the secret.
    async fn spawn_peer() -> String {
        let app = Router::new()
            .route(
                "/internal/echo",
                get(|headers: HeaderMap| async move {
                    if headers.get(HEADER).and_then(|v| v.to_str().ok()) != Some("s3cret") {
                        return Problem::new(AxumStatus::FORBIDDEN, None)
                            .with_code("locked")
                            .into_response();
                    }
                    let language = headers
                        .get("accept-language")
                        .and_then(|v| v.to_str().ok())
                        .map(str::to_owned);
                    Json(serde_json::json!({ "language": language })).into_response()
                }),
            )
            .route(
                "/internal/sum",
                post(
                    |headers: HeaderMap, Json(body): Json<Vec<i64>>| async move {
                        if headers.get(HEADER).and_then(|v| v.to_str().ok()) != Some("s3cret") {
                            return AxumStatus::FORBIDDEN.into_response();
                        }
                        Json(body.iter().sum::<i64>()).into_response()
                    },
                ),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        format!("http://{address}")
    }

    #[tokio::test]
    async fn sends_the_secret_and_the_language() {
        let base = spawn_peer().await;
        let client = InternalClient::new("s3cret").unwrap();
        let body: serde_json::Value = client
            .get_json(&base, "/internal/echo", Some("vi"))
            .await
            .unwrap();
        assert_eq!(body, serde_json::json!({ "language": "vi" }));
    }

    #[tokio::test]
    async fn posts_json_with_the_secret() {
        let base = spawn_peer().await;
        let client = InternalClient::new("s3cret").unwrap();
        let sum: i64 = client
            .post_json(&base, "/internal/sum", &[1, 2, 3], None)
            .await
            .unwrap();
        assert_eq!(sum, 6);
    }

    #[tokio::test]
    async fn surfaces_status_and_problem_code() {
        let base = spawn_peer().await;
        let client = InternalClient::new("wrong").unwrap();
        let err = client
            .get_json::<serde_json::Value>(&base, "/internal/echo", None)
            .await
            .unwrap_err();
        assert_eq!(err.status(), Some(StatusCode::FORBIDDEN));
        assert!(matches!(err, InternalError::Status { code: Some(ref c), .. } if c == "locked"));
    }

    #[tokio::test]
    async fn unreachable_peer_is_unavailable() {
        let client = InternalClient::new("s3cret").unwrap();
        let err = client
            .get_json::<serde_json::Value>("http://127.0.0.1:9", "/internal/echo", None)
            .await
            .unwrap_err();
        assert!(matches!(err, InternalError::Unavailable { .. }), "{err}");
    }
}

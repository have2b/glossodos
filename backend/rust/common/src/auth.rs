//! Validation of identity's access tokens (JWTs signed with RS256, keys published as a JWKS).
//!
//! The gateway forwards `Authorization: Bearer <access token>` on every proxied request. Services
//! add [`layer`] to their router and take an [`AuthUser`] in handlers that need a signed-in user;
//! a missing or invalid token is a 401 problem.
//!
//! Like the .NET services (`AddJwtAuthentication`), the issuer is identity's base URL
//! (`Auth__Issuer`); its discovery document gives the exact `iss` value and the JWKS location.

use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    Extension,
    extract::FromRequestParts,
    http::{StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, jwk::JwkSet};
use serde::Deserialize;
use tokio::sync::RwLock;
use uuid::Uuid;

use crate::http::Problem;

/// Audience of every access token identity issues (same as .NET `JwtAuthExtensions.DefaultAudience`).
pub const DEFAULT_AUDIENCE: &str = "glossodos-api";

/// Keys are refetched after this long, or sooner when a token names an unknown key id.
const KEYS_TTL: Duration = Duration::from_secs(60 * 60);
/// At most one refetch per this interval for unknown key ids, so bad tokens can't hammer identity.
const MIN_REFETCH_INTERVAL: Duration = Duration::from_secs(30);

/// Where to find identity and what audience to expect.
#[derive(Debug, Clone)]
pub struct AuthConfig {
    pub issuer: String,
    pub audience: String,
}

impl AuthConfig {
    /// `Auth__Issuer` (or `AUTH_ISSUER`) and optionally `Auth__Audience` (or `AUTH_AUDIENCE`).
    pub fn from_env() -> Result<Self, crate::config::ConfigError> {
        Self::from_lookup(|k| std::env::var(k).ok().filter(|v| !v.is_empty()))
    }

    fn from_lookup(
        get: impl Fn(&str) -> Option<String>,
    ) -> Result<Self, crate::config::ConfigError> {
        let issuer = get("Auth__Issuer")
            .or_else(|| get("AUTH_ISSUER"))
            .ok_or_else(|| {
                crate::config::ConfigError::Missing(
                    "auth".into(),
                    "Auth__Issuer or AUTH_ISSUER (identity's base URL)".into(),
                )
            })?;
        let audience = get("Auth__Audience")
            .or_else(|| get("AUTH_AUDIENCE"))
            .unwrap_or_else(|| DEFAULT_AUDIENCE.to_owned());
        Ok(Self { issuer, audience })
    }
}

/// Why a token was rejected.
#[derive(Debug, thiserror::Error)]
pub enum AuthError {
    #[error("no bearer token")]
    Missing,
    #[error("invalid token: {0}")]
    Invalid(String),
    #[error("signing keys unavailable: {0}")]
    Keys(String),
}

/// The claims services use. `sub` is the user id; `locale` is the UI language (`vi`, `en`, `de`).
#[derive(Debug, Clone, Deserialize)]
struct Claims {
    sub: Uuid,
    #[serde(default)]
    locale: Option<String>,
    #[serde(default)]
    name: Option<String>,
}

/// The signed-in user of a request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthUser {
    pub id: Uuid,
    /// UI language, `en` when the token has none.
    pub locale: String,
    pub name: Option<String>,
}

struct KeyCache {
    issuer: String,
    keys: HashMap<String, DecodingKey>,
    fetched_at: Instant,
}

/// Validates access tokens with identity's published keys (cached).
pub struct JwtValidator {
    config: AuthConfig,
    http: reqwest::Client,
    cache: RwLock<Option<KeyCache>>,
}

impl JwtValidator {
    pub fn new(config: AuthConfig) -> anyhow::Result<Self> {
        // reqwest is built without its own crypto provider (see the workspace Cargo.toml).
        let _ = rustls::crypto::ring::default_provider().install_default();
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()?;
        Ok(Self {
            config,
            http,
            cache: RwLock::new(None),
        })
    }

    /// Checks signature, expiry, issuer and audience; returns the user.
    pub async fn validate(&self, token: &str) -> Result<AuthUser, AuthError> {
        let header =
            jsonwebtoken::decode_header(token).map_err(|e| AuthError::Invalid(e.to_string()))?;
        if header.alg != Algorithm::RS256 {
            return Err(AuthError::Invalid(format!(
                "unexpected algorithm {:?}",
                header.alg
            )));
        }
        let kid = header
            .kid
            .ok_or_else(|| AuthError::Invalid("no key id".into()))?;
        let (key, issuer) = self.key(&kid).await?;

        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_audience(&[&self.config.audience]);
        validation.set_issuer(&[&issuer]);
        validation.set_required_spec_claims(&["exp", "iss", "aud", "sub"]);
        validation.leeway = 30;

        let data = jsonwebtoken::decode::<Claims>(token, &key, &validation)
            .map_err(|e| AuthError::Invalid(e.to_string()))?;
        Ok(AuthUser {
            id: data.claims.sub,
            locale: data.claims.locale.unwrap_or_else(|| "en".to_owned()),
            name: data.claims.name,
        })
    }

    /// The key for `kid` and the issuer, refetching the JWKS when stale or when `kid` is new
    /// (identity rotated its keys).
    async fn key(&self, kid: &str) -> Result<(DecodingKey, String), AuthError> {
        {
            let cache = self.cache.read().await;
            if let Some(c) = cache.as_ref()
                && c.fetched_at.elapsed() < KEYS_TTL
            {
                if let Some(key) = c.keys.get(kid) {
                    return Ok((key.clone(), c.issuer.clone()));
                }
                if c.fetched_at.elapsed() < MIN_REFETCH_INTERVAL {
                    return Err(AuthError::Invalid(format!("unknown key id {kid}")));
                }
            }
        }

        let mut cache = self.cache.write().await;
        // Another request may have refreshed while we waited for the lock.
        let fresh = cache
            .as_ref()
            .is_some_and(|c| c.fetched_at.elapsed() < MIN_REFETCH_INTERVAL);
        if !fresh {
            *cache = Some(self.fetch().await?);
        }
        let c = cache.as_ref().expect("cache was just filled");
        c.keys
            .get(kid)
            .map(|key| (key.clone(), c.issuer.clone()))
            .ok_or_else(|| AuthError::Invalid(format!("unknown key id {kid}")))
    }

    async fn fetch(&self) -> Result<KeyCache, AuthError> {
        #[derive(Deserialize)]
        struct Discovery {
            issuer: String,
            jwks_uri: String,
        }

        let base = self.config.issuer.trim_end_matches('/');
        let discovery: Discovery = self
            .get_json(&format!("{base}/.well-known/openid-configuration"))
            .await?;
        let jwks: JwkSet = self.get_json(&discovery.jwks_uri).await?;

        let mut keys = HashMap::new();
        for jwk in &jwks.keys {
            let is_signing_key = !matches!(
                jwk.common.public_key_use,
                Some(jsonwebtoken::jwk::PublicKeyUse::Encryption)
            );
            if let (Some(kid), true) = (&jwk.common.key_id, is_signing_key)
                && let Ok(key) = DecodingKey::from_jwk(jwk)
            {
                keys.insert(kid.clone(), key);
            }
        }
        tracing::info!(keys = keys.len(), issuer = %discovery.issuer, "fetched identity signing keys");
        Ok(KeyCache {
            issuer: discovery.issuer,
            keys,
            fetched_at: Instant::now(),
        })
    }

    async fn get_json<T: serde::de::DeserializeOwned>(&self, url: &str) -> Result<T, AuthError> {
        self.http
            .get(url)
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(|e| AuthError::Keys(format!("{url}: {e}")))?
            .json()
            .await
            .map_err(|e| AuthError::Keys(format!("{url}: {e}")))
    }
}

/// Makes the validator available to [`AuthUser`]: `router.layer(auth::layer(validator))`.
pub fn layer(validator: Arc<JwtValidator>) -> Extension<Arc<JwtValidator>> {
    Extension(validator)
}

/// A 401 (or 503 when identity's keys can't be fetched) as problem details.
pub struct AuthRejection(AuthError);

impl IntoResponse for AuthRejection {
    fn into_response(self) -> Response {
        match self.0 {
            AuthError::Keys(reason) => {
                tracing::error!(%reason, "cannot validate tokens");
                Problem::new(StatusCode::SERVICE_UNAVAILABLE, None).into_response()
            }
            error => {
                tracing::debug!(%error, "rejected request");
                let mut response = Problem::new(StatusCode::UNAUTHORIZED, None).into_response();
                response
                    .headers_mut()
                    .insert(header::WWW_AUTHENTICATE, "Bearer".parse().expect("static"));
                response
            }
        }
    }
}

impl<S: Send + Sync> FromRequestParts<S> for AuthUser {
    type Rejection = AuthRejection;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let validator = parts
            .extensions
            .get::<Arc<JwtValidator>>()
            .cloned()
            .expect("auth::layer is missing from the router");
        let token = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| {
                v.strip_prefix("Bearer ")
                    .or_else(|| v.strip_prefix("bearer "))
            })
            .ok_or(AuthRejection(AuthError::Missing))?;
        validator
            .validate(token.trim())
            .await
            .map_err(AuthRejection)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{Json, Router, body::Body, http::Request, routing::get};
    use jsonwebtoken::{EncodingKey, Header};
    use serde_json::json;
    use tower::ServiceExt;

    // A throwaway 2048-bit RSA key, only for these tests.
    const PRIVATE_KEY: &str = include_str!("../testdata/test-rsa.pem");
    // Its modulus and exponent (base64url), as identity's JWKS would publish them.
    const MODULUS: &str = include_str!("../testdata/test-rsa.n");
    const KID: &str = "test-key";

    fn token(claims: serde_json::Value, kid: &str) -> String {
        let mut header = Header::new(Algorithm::RS256);
        header.kid = Some(kid.to_owned());
        jsonwebtoken::encode(
            &header,
            &claims,
            &EncodingKey::from_rsa_pem(PRIVATE_KEY.as_bytes()).unwrap(),
        )
        .unwrap()
    }

    fn now() -> i64 {
        chrono::Utc::now().timestamp()
    }

    /// Serves a discovery document and JWKS like identity; returns its base URL.
    async fn fake_identity() -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let issuer = format!("{base}/");
        let jwks_uri = format!("{base}/.well-known/jwks");
        let app = Router::new()
            .route(
                "/.well-known/openid-configuration",
                get(move || {
                    let (issuer, jwks_uri) = (issuer.clone(), jwks_uri.clone());
                    async move { Json(json!({ "issuer": issuer, "jwks_uri": jwks_uri })) }
                }),
            )
            .route(
                "/.well-known/jwks",
                get(|| async {
                    Json(json!({ "keys": [{
                        "kty": "RSA", "use": "sig", "alg": "RS256", "kid": KID,
                        "n": MODULUS.trim(), "e": "AQAB"
                    }]}))
                }),
            );
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        base
    }

    async fn validator() -> (JwtValidator, String) {
        let base = fake_identity().await;
        let v = JwtValidator::new(AuthConfig {
            issuer: base.clone(),
            audience: DEFAULT_AUDIENCE.into(),
        })
        .unwrap();
        (v, format!("{base}/"))
    }

    fn claims(issuer: &str, user: Uuid) -> serde_json::Value {
        json!({ "iss": issuer, "aud": DEFAULT_AUDIENCE, "sub": user, "exp": now() + 600, "locale": "vi", "name": "Linh" })
    }

    #[tokio::test]
    async fn accepts_a_valid_token() {
        let (v, issuer) = validator().await;
        let user = Uuid::now_v7();
        let got = v
            .validate(&token(claims(&issuer, user), KID))
            .await
            .unwrap();
        assert_eq!(
            got,
            AuthUser {
                id: user,
                locale: "vi".into(),
                name: Some("Linh".into())
            }
        );
    }

    #[tokio::test]
    async fn rejects_expired_wrong_audience_wrong_issuer_and_unknown_key() {
        let (v, issuer) = validator().await;
        let user = Uuid::now_v7();

        let mut expired = claims(&issuer, user);
        expired["exp"] = json!(now() - 3600);
        let mut audience = claims(&issuer, user);
        audience["aud"] = json!("someone-else");
        let other_issuer = claims("https://evil.example/", user);

        for (name, t) in [
            ("expired", token(expired, KID)),
            ("audience", token(audience, KID)),
            ("issuer", token(other_issuer, KID)),
            ("kid", token(claims(&issuer, user), "rotated-away")),
        ] {
            assert!(
                matches!(v.validate(&t).await, Err(AuthError::Invalid(_))),
                "{name}"
            );
        }
        assert!(matches!(
            v.validate("not-a-jwt").await,
            Err(AuthError::Invalid(_))
        ));
    }

    #[tokio::test]
    async fn extractor_answers_401_without_a_token_and_passes_the_user_with_one() {
        let (v, issuer) = validator().await;
        let app = Router::new()
            .route(
                "/me",
                get(|user: AuthUser| async move { user.id.to_string() }),
            )
            .layer(layer(Arc::new(v)));

        let res = app
            .clone()
            .oneshot(Request::get("/me").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(res.headers()[header::WWW_AUTHENTICATE], "Bearer");

        let user = Uuid::now_v7();
        let res = app
            .oneshot(
                Request::get("/me")
                    .header(
                        header::AUTHORIZATION,
                        format!("Bearer {}", token(claims(&issuer, user), KID)),
                    )
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let body = axum::body::to_bytes(res.into_body(), 1024).await.unwrap();
        assert_eq!(body, user.to_string());
    }

    #[test]
    fn config_reads_issuer_and_defaults_audience() {
        let cfg =
            AuthConfig::from_lookup(|k| (k == "Auth__Issuer").then(|| "http://id".into())).unwrap();
        assert_eq!(cfg.issuer, "http://id");
        assert_eq!(cfg.audience, DEFAULT_AUDIENCE);
        assert!(AuthConfig::from_lookup(|_| None).is_err());
    }
}

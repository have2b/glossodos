//! Word content from catalog (`POST /internal/words/batch`), cached in memory.
//!
//! Cards only store a word id; lemma, IPA, translation and example are looked up here, per UI
//! language. Content changes rarely, so a short time to live is enough.

use std::{sync::Arc, time::Duration};

use axum::http::StatusCode;
use common::{
    http::Problem,
    internal::{InternalClient, InternalError},
    peers,
};
use moka::future::Cache;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Catalog's `WordResponse`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Word {
    pub id: String,
    pub language: String,
    pub lemma: String,
    pub article: Option<String>,
    pub part_of_speech: String,
    pub ipa: Option<String>,
    pub audio_url: Option<String>,
    #[serde(default)]
    pub forms: Vec<WordForm>,
    pub translation: Option<String>,
    pub example: Option<WordExample>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, ToSchema)]
pub struct WordForm {
    pub kind: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, ToSchema)]
pub struct WordExample {
    pub text: String,
    pub translation: Option<String>,
}

/// Catalog's `InternalWord`: a word and the zone that introduces it.
#[derive(Debug, Clone, Deserialize)]
struct InternalWord {
    word: Word,
    zone: i32,
}

/// A word with its zone, as cards show it.
#[derive(Debug, Clone, PartialEq)]
pub struct WordInfo {
    pub word: Word,
    pub zone: i32,
}

/// Catalog didn't answer usefully; becomes a 503 `catalog-unavailable`.
#[derive(Debug, thiserror::Error)]
#[error("catalog is unavailable: {0}")]
pub struct CatalogError(#[from] InternalError);

impl From<CatalogError> for Problem {
    fn from(error: CatalogError) -> Self {
        tracing::warn!(error = %error, "catalog call failed");
        Problem::new(
            StatusCode::SERVICE_UNAVAILABLE,
            Some("catalog is unavailable right now.".to_owned()),
        )
        .with_code("catalog-unavailable")
    }
}

#[derive(Clone)]
pub struct Catalog {
    client: InternalClient,
    base: String,
    /// `(language, word id)` → the word, or `None` for ids catalog doesn't know.
    cache: Cache<(String, String), Option<Arc<WordInfo>>>,
}

impl Catalog {
    pub fn from_env() -> anyhow::Result<Self> {
        Ok(Self::new(
            InternalClient::from_env()?,
            peers::url("catalog")?,
        ))
    }

    pub fn new(client: InternalClient, base: String) -> Self {
        Self {
            client,
            base,
            cache: Cache::builder()
                .max_capacity(20_000)
                .time_to_live(Duration::from_secs(10 * 60))
                .build(),
        }
    }

    /// Catalog at a fixed address (tests).
    #[cfg(test)]
    pub fn at(base: &str) -> Self {
        Self::new(
            InternalClient::new("test-secret").expect("client"),
            base.to_owned(),
        )
    }

    /// The words for `ids` in `language`, in the order asked; ids catalog doesn't know are left out.
    pub async fn words(
        &self,
        ids: &[String],
        language: &str,
    ) -> Result<Vec<Arc<WordInfo>>, CatalogError> {
        let mut missing = Vec::new();
        for id in ids {
            if !self
                .cache
                .contains_key(&(language.to_owned(), id.to_owned()))
            {
                missing.push(id.clone());
            }
        }
        missing.sort();
        missing.dedup();

        if !missing.is_empty() {
            let fetched: Vec<InternalWord> = self
                .client
                .post_json(
                    &self.base,
                    "/internal/words/batch",
                    &serde_json::json!({ "ids": missing }),
                    Some(language),
                )
                .await?;
            for w in fetched {
                let key = (language.to_owned(), w.word.id.clone());
                missing.retain(|m| m != &w.word.id);
                self.cache
                    .insert(
                        key,
                        Some(Arc::new(WordInfo {
                            word: w.word,
                            zone: w.zone,
                        })),
                    )
                    .await;
            }
            // Remember unknown ids too, so a stale card doesn't ask again on every queue.
            for id in missing {
                self.cache.insert((language.to_owned(), id), None).await;
            }
        }

        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            if let Some(Some(info)) = self.cache.get(&(language.to_owned(), id.clone())).await {
                out.push(info);
            }
        }
        Ok(out)
    }
}

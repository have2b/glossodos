//! Addresses of other services.
//!
//! The .NET services find each other through service discovery; Rust has none, so it reads the same
//! variables that discovery reads. Aspire sets `services__<name>__http__0` (and `__https__0`) for a
//! `.WithReference(service)`; on Render they are set by hand to the peer's public URL.

use crate::config::{self, ConfigError};

/// Base URL of the service `name` (no trailing slash): `services__<name>__https__0`, else
/// `services__<name>__http__0`.
pub fn url(name: &str) -> Result<String, ConfigError> {
    url_from(name, config::env)
}

fn url_from(name: &str, get: impl Fn(&str) -> Option<String>) -> Result<String, ConfigError> {
    ["https", "http"]
        .iter()
        .find_map(|scheme| get(&format!("services__{name}__{scheme}__0")))
        .map(|u| u.trim_end_matches('/').to_owned())
        .ok_or_else(|| {
            ConfigError::Missing(
                name.into(),
                format!("services__{name}__https__0 or services__{name}__http__0"),
            )
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn lookup(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let map: HashMap<String, String> = pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect();
        move |k| map.get(k).cloned()
    }

    #[test]
    fn prefers_https_and_trims_the_slash() {
        let get = lookup(&[
            ("services__catalog__http__0", "http://localhost:5100"),
            ("services__catalog__https__0", "https://catalog.example/"),
        ]);
        assert_eq!(url_from("catalog", get).unwrap(), "https://catalog.example");
    }

    #[test]
    fn falls_back_to_http() {
        let get = lookup(&[("services__learner__http__0", "http://localhost:5200")]);
        assert_eq!(url_from("learner", get).unwrap(), "http://localhost:5200");
    }

    #[test]
    fn missing_names_the_variables() {
        let err = url_from("catalog", lookup(&[])).unwrap_err().to_string();
        assert!(err.contains("services__catalog__https__0"), "{err}");
    }
}

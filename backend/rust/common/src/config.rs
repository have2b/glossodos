//! Settings read from the environment Aspire sets up for each resource.
//!
//! For a referenced resource `name`, Aspire injects both `ConnectionStrings__<name>` and
//! per-property variables (`<NAME>_HOST`, `<NAME>_PORT`, `<NAME>_URI`, ...). The per-property
//! variables are preferred; the connection string is the fallback (in Npgsql format for Postgres).

use sqlx::postgres::PgConnectOptions;

/// Errors for missing or malformed settings.
#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("no connection details for resource `{0}` (expected {1})")]
    Missing(String, String),
    #[error("invalid value for `{0}`: {1}")]
    Invalid(String, String),
}

/// Basic service settings.
#[derive(Debug, Clone)]
pub struct ServiceConfig {
    pub service_name: String,
    pub port: u16,
}

impl ServiceConfig {
    /// Reads `OTEL_SERVICE_NAME` (falls back to `default_name`) and `PORT` (falls back to 8080).
    pub fn from_env(default_name: &str) -> Result<Self, ConfigError> {
        Self::from_lookup(default_name, env)
    }

    fn from_lookup(
        default_name: &str,
        get: impl Fn(&str) -> Option<String>,
    ) -> Result<Self, ConfigError> {
        let port = match get("PORT") {
            Some(p) => p
                .parse()
                .map_err(|_| ConfigError::Invalid("PORT".into(), p.clone()))?,
            None => 8080,
        };
        Ok(Self {
            service_name: get("OTEL_SERVICE_NAME").unwrap_or_else(|| default_name.to_owned()),
            port,
        })
    }
}

/// Postgres connection options for the Aspire database resource `name` (e.g. `progressdb`).
///
/// Order: `<NAME>_HOST`/`_PORT`/`_USERNAME`/`_PASSWORD`/`_DATABASENAME`, then
/// `ConnectionStrings__<name>` (Npgsql format), then `DATABASE_URL`.
pub fn postgres(name: &str) -> Result<PgConnectOptions, ConfigError> {
    postgres_from(name, env)
}

fn postgres_from(
    name: &str,
    get: impl Fn(&str) -> Option<String>,
) -> Result<PgConnectOptions, ConfigError> {
    let prefix = name.to_uppercase();
    if let Some(host) = get(&format!("{prefix}_HOST")) {
        let mut opts = PgConnectOptions::new_without_pgpass().host(&host);
        if let Some(port) = get(&format!("{prefix}_PORT")) {
            opts = opts.port(parse_port(&format!("{prefix}_PORT"), &port)?);
        }
        if let Some(user) = get(&format!("{prefix}_USERNAME")) {
            opts = opts.username(&user);
        }
        if let Some(password) = get(&format!("{prefix}_PASSWORD")) {
            opts = opts.password(&password);
        }
        if let Some(db) = get(&format!("{prefix}_DATABASENAME")) {
            opts = opts.database(&db);
        }
        return Ok(opts);
    }
    if let Some(cs) = get(&format!("ConnectionStrings__{name}")) {
        return parse_npgsql(&cs);
    }
    if let Some(url) = get("DATABASE_URL") {
        return url
            .parse()
            .map_err(|e: sqlx::Error| ConfigError::Invalid("DATABASE_URL".into(), e.to_string()));
    }
    Err(ConfigError::Missing(
        name.into(),
        format!("{prefix}_HOST, ConnectionStrings__{name} or DATABASE_URL"),
    ))
}

/// Parses an Npgsql connection string (`Host=...;Port=...;Username=...;Password=...;Database=...`).
pub fn parse_npgsql(cs: &str) -> Result<PgConnectOptions, ConfigError> {
    let mut opts = PgConnectOptions::new_without_pgpass();
    for part in cs.split(';').map(str::trim).filter(|p| !p.is_empty()) {
        let (key, value) = part.split_once('=').ok_or_else(|| {
            ConfigError::Invalid(
                "connection string".into(),
                format!("`{part}` is not key=value"),
            )
        })?;
        let value = value.trim();
        match key.trim().to_ascii_lowercase().as_str() {
            "host" | "server" => opts = opts.host(value),
            "port" => opts = opts.port(parse_port("Port", value)?),
            "username" | "user id" | "userid" | "user" => opts = opts.username(value),
            "password" => opts = opts.password(value),
            "database" => opts = opts.database(value),
            _ => {} // other Npgsql settings (pooling, timeouts) don't map 1:1; ignore them
        }
    }
    Ok(opts)
}

/// NATS server URL for the Aspire resource `name` (e.g. `nats`): `<NAME>_URI`, then
/// `ConnectionStrings__<name>`, then `NATS_URL`.
pub fn nats_url(name: &str) -> Result<String, ConfigError> {
    nats_url_from(name, env)
}

fn nats_url_from(name: &str, get: impl Fn(&str) -> Option<String>) -> Result<String, ConfigError> {
    let prefix = name.to_uppercase();
    get(&format!("{prefix}_URI"))
        .or_else(|| get(&format!("ConnectionStrings__{name}")))
        .or_else(|| get("NATS_URL"))
        .ok_or_else(|| {
            ConfigError::Missing(
                name.into(),
                format!("{prefix}_URI, ConnectionStrings__{name} or NATS_URL"),
            )
        })
}

fn parse_port(key: &str, value: &str) -> Result<u16, ConfigError> {
    value
        .parse()
        .map_err(|_| ConfigError::Invalid(key.into(), value.into()))
}

pub(crate) fn env(key: &str) -> Option<String> {
    std::env::var(key).ok().filter(|v| !v.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn lookup(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
        let map: HashMap<String, String> = pairs
            .iter()
            .map(|(k, v)| ((*k).into(), (*v).into()))
            .collect();
        move |k| map.get(k).cloned()
    }

    #[test]
    fn service_config_defaults() {
        let cfg = ServiceConfig::from_lookup("progress", lookup(&[])).unwrap();
        assert_eq!(cfg.service_name, "progress");
        assert_eq!(cfg.port, 8080);
    }

    #[test]
    fn service_config_reads_env() {
        let cfg = ServiceConfig::from_lookup(
            "x",
            lookup(&[("PORT", "5123"), ("OTEL_SERVICE_NAME", "progress")]),
        )
        .unwrap();
        assert_eq!(cfg.service_name, "progress");
        assert_eq!(cfg.port, 5123);
    }

    #[test]
    fn service_config_rejects_bad_port() {
        assert!(ServiceConfig::from_lookup("x", lookup(&[("PORT", "abc")])).is_err());
    }

    #[test]
    fn postgres_prefers_per_property_variables() {
        let opts = postgres_from(
            "progressdb",
            lookup(&[
                ("PROGRESSDB_HOST", "localhost"),
                ("PROGRESSDB_PORT", "34937"),
                ("PROGRESSDB_USERNAME", "postgres"),
                ("PROGRESSDB_PASSWORD", "secret"),
                ("PROGRESSDB_DATABASENAME", "progress"),
                ("ConnectionStrings__progressdb", "Host=other;Database=other"),
            ]),
        )
        .unwrap();
        assert_eq!(opts.get_host(), "localhost");
        assert_eq!(opts.get_port(), 34937);
        assert_eq!(opts.get_username(), "postgres");
        assert_eq!(opts.get_database(), Some("progress"));
    }

    #[test]
    fn postgres_falls_back_to_npgsql_connection_string() {
        let opts = postgres_from(
            "progressdb",
            lookup(&[(
                "ConnectionStrings__progressdb",
                "Host=db.local;Port=5433;Username=app;Password=p=w;Database=progress",
            )]),
        )
        .unwrap();
        assert_eq!(opts.get_host(), "db.local");
        assert_eq!(opts.get_port(), 5433);
        assert_eq!(opts.get_username(), "app");
        assert_eq!(opts.get_database(), Some("progress"));
    }

    #[test]
    fn npgsql_keys_are_case_insensitive_and_aliases_work() {
        let opts = parse_npgsql("server=h; PORT=1; User ID=u; database=d; Pooling=true;").unwrap();
        assert_eq!(opts.get_host(), "h");
        assert_eq!(opts.get_port(), 1);
        assert_eq!(opts.get_username(), "u");
        assert_eq!(opts.get_database(), Some("d"));
    }

    #[test]
    fn npgsql_rejects_garbage() {
        assert!(parse_npgsql("Host=h;nonsense").is_err());
        assert!(parse_npgsql("Port=notanumber").is_err());
    }

    #[test]
    fn postgres_falls_back_to_database_url() {
        let opts = postgres_from(
            "progressdb",
            lookup(&[("DATABASE_URL", "postgres://u:p@h:5434/d")]),
        )
        .unwrap();
        assert_eq!(opts.get_host(), "h");
        assert_eq!(opts.get_port(), 5434);
        assert_eq!(opts.get_database(), Some("d"));
    }

    #[test]
    fn postgres_missing_is_an_error() {
        assert!(matches!(
            postgres_from("progressdb", lookup(&[])),
            Err(ConfigError::Missing(..))
        ));
    }

    #[test]
    fn nats_url_order() {
        let both = lookup(&[
            ("NATS_URI", "nats://a:1"),
            ("ConnectionStrings__nats", "nats://b:2"),
        ]);
        assert_eq!(nats_url_from("nats", both).unwrap(), "nats://a:1");
        let cs = lookup(&[("ConnectionStrings__nats", "nats://b:2")]);
        assert_eq!(nats_url_from("nats", cs).unwrap(), "nats://b:2");
        assert!(nats_url_from("nats", lookup(&[])).is_err());
    }
}

//! Shared building blocks for Glossodos Rust services (config, telemetry, http, db, events).

/// Greeting used by the "hello" services until real endpoints exist.
#[must_use]
pub fn greeting(service: &str) -> String {
    format!("Hello from {service}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn greeting_names_the_service() {
        assert_eq!(greeting("progress"), "Hello from progress");
    }
}

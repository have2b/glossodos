//! NATS connection helper.

use async_nats::{ConnectOptions, ServerAddr};

/// Connects to `url`, applying any `user:password@` in the URL explicitly (Aspire's
/// `NATS_URI` carries the generated credentials there).
pub async fn connect(url: &str, client_name: &str) -> anyhow::Result<async_nats::Client> {
    let addr: ServerAddr = url.parse()?;
    let options = match (addr.username(), addr.password()) {
        (Some(user), Some(password)) => {
            ConnectOptions::with_user_and_password(user.into(), password.into())
        }
        _ => ConnectOptions::new(),
    };
    Ok(options.name(client_name).connect(addr).await?)
}

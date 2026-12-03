//! NATS connection helper.

use async_nats::{ConnectOptions, ServerAddr};

/// Connects to `url`. Credentials come from, in order:
/// - `NATS_CREDS_FILE`: a `.creds` file (hosted NATS such as Synadia Cloud);
/// - any `user:password@` in the URL, applied explicitly (Aspire's `NATS_URI` carries the
///   generated credentials there).
pub async fn connect(url: &str, client_name: &str) -> anyhow::Result<async_nats::Client> {
    let addr: ServerAddr = url.parse()?;
    let options = if let Some(path) = std::env::var_os("NATS_CREDS_FILE").filter(|p| !p.is_empty())
    {
        ConnectOptions::with_credentials_file(path).await?
    } else {
        match (addr.username(), addr.password()) {
            (Some(user), Some(password)) => {
                ConnectOptions::with_user_and_password(user.into(), password.into())
            }
            _ => ConnectOptions::new(),
        }
    };
    Ok(options.name(client_name).connect(addr).await?)
}

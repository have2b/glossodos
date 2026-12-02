use axum::{Router, routing::get};

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);

    let app = Router::new()
        .route("/", get(|| async { common::greeting("progress") }))
        .route("/health", get(|| async { "Healthy" }))
        .route("/alive", get(|| async { "Healthy" }));

    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port)).await?;
    println!("progress listening on {}", listener.local_addr()?);
    axum::serve(listener, app).await
}

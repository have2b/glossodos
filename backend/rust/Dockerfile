# Build context: backend/  (docker build -f rust/Dockerfile --build-arg BIN=progress backend)
# One Dockerfile for every Rust service in the workspace; BIN picks the binary.
FROM rust:1.100-slim-trixie AS build
ARG BIN=progress
WORKDIR /src
COPY rust/ ./
RUN cargo build --release --locked --bin "$BIN" && cp "target/release/$BIN" /service

FROM debian:trixie-slim
# CA roots for TLS to Postgres and NATS
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 app
ENV PORT=8080
EXPOSE 8080
COPY --from=build /service /usr/local/bin/service
USER app
ENTRYPOINT ["/usr/local/bin/service"]

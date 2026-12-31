# Stage 1: Build Frontend
FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Rust Backend
FROM rust:1.86-slim-bookworm AS server
WORKDIR /app/backend
COPY backend/Cargo.toml ./
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src
COPY backend/src ./src
RUN touch src/main.rs && cargo build --release

# Stage 3: Minimal Runtime Image (with ffmpeg for video & HEIC/AVIF thumbnails)
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=server /app/backend/target/release/spacedock-server /usr/local/bin/spacedock-server
COPY --from=web /app/frontend/dist /app/dist

ENV HOMEDRIVE_BIND=0.0.0.0:7420
ENV HOMEDRIVE_DIST=/app/dist
ENV HOMEDRIVE_DATA=/data
ENV HOMEDRIVE_THUMB_WORKERS=3

EXPOSE 7420
VOLUME ["/data"]
CMD ["spacedock-server"]

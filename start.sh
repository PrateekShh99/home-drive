#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

if [[ ! -f "$ROOT/frontend/dist/index.html" ]]; then
  echo "Building frontend..."
  (cd "$ROOT/frontend" && npm ci && npm run build)
fi

export HOMEDRIVE_DIST="$ROOT/frontend/dist"
export HOMEDRIVE_DATA="${HOMEDRIVE_DATA:-$ROOT/.spacedock}"

BIN="$ROOT/backend/target/release/spacedock-server"
if [[ -x "$BIN" ]]; then
  exec "$BIN"
else
  echo "Building & running Rust backend (release mode)..."
  exec cargo run --manifest-path "$ROOT/backend/Cargo.toml" --release
fi

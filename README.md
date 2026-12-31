# SpaceDock — Home Server File Manager

Sleek, phone-optimized web file manager inspired by Spacedrive's dark multi-pane aesthetic, paired with a high-speed **Rust (Axum + Tokio)** backend and a custom Windows-style **This PC** mounted-drives landing page.

> **Clean-room build:** Written from scratch (no FSL/AGPL source copied from Spacedrive), so you can freely modify and self-host it however you like.

## Features
- **Custom "This PC" Landing Page:** Displays every real mounted drive with live capacity bars, disk type/FS badges, total storage summary, pinned folders, recents, and quick-jump top-level folder chips.
- **Windows Explorer Path Flow:** Back / Forward / Up / Refresh navigation, browser-style multi-tabs, and a **dual-mode address bar** (`Ctrl+L` or click blank space to edit raw paths).
- **Spacedrive-Style Multi-View Workspace:**
  - **Grid** (lazy disk-cached image thumbnails)
  - **List / Table** (sortable Name, Modified, Type, Size)
  - **Columns** (cascading Finder / Miller columns)
  - **Media Gallery** (tight photo/video tile wall)
- **Context-Aware Inspector Panel:** Live preview (images, videos, audio, code/text), properties, **on-demand BLAKE3 content hash**, colored tags, pin/unpin, Download (`.zip` streaming for folders!), Rename, Move, Copy, Delete.
- **Spotlight Command Palette (`Ctrl+K`):** Fast bounded search across current folder or all drives with kind filters (`Folders`, `Images`, `Videos`, `Audio`, `Code`, `Large >50MB`).
- **Phone Optimized & Installable PWA:** Thumb-zone bottom navigation bar, mobile drawer sidebar, slide-up bottom-sheet inspector, horizontally scrolling breadcrumbs, and `manifest.webmanifest`.
- **Fast Rust Backend:**
  - HTTP Range streaming (`206 Partial Content`) for instant video/audio scrubbing
  - Streaming multipart uploads with drag-and-drop & live progress
  - Disk-cached thumbnails (`image` crate, pure Rust)
  - Streaming `.zip` folder downloads
  - Atomic JSON state store (`.spacedock/state.json`) for tags, pins, and recents

## Quick Start

### Windows
```powershell
.\start.ps1
```

### Linux / Home Server
```bash
./start.sh
```

### Docker Compose Example
```yaml
services:
  spacedock:
    build: .
    ports:
      - "7420:7420"
    environment:
      HOMEDRIVE_BIND: "0.0.0.0:7420"
      HOMEDRIVE_ROOTS: "/mnt/media,/mnt/data"   # Optional allowlist
      HOMEDRIVE_TOKEN: "change-me-strong-token" # Optional Bearer/cookie lock
    volumes:
      - ./spacedock-data:/data
      - /mnt/media:/mnt/media
      - /mnt/data:/mnt/data
```

## Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOMEDRIVE_BIND` | `0.0.0.0:7420` | Listen address & port |
| `HOMEDRIVE_ROOTS` | *(all mounted drives)* | Comma-separated allowlist of allowed roots |
| `HOMEDRIVE_TOKEN` | *(disabled)* | Optional access token (Bearer header / `?token=` / cookie) |
| `HOMEDRIVE_DIST` | `frontend/dist` | Path to built frontend static files |
| `HOMEDRIVE_DATA` | `.spacedock` | Directory for `state.json`, thumbnail cache, and temp zips |

## Keyboard Shortcuts
- `Ctrl+K` / `⌘K` — Spotlight search & drive switcher
- `Ctrl+L` / `⌘L` — Edit raw Explorer path bar
- `Alt+←` / `Alt+→` — Back / Forward history
- `←` / `→` / `Esc` — Navigate / close media preview lightbox

## Development
```powershell
# Terminal 1 — Rust backend
cd backend; cargo run

# Terminal 2 — Vite frontend (proxies /api -> 127.0.0.1:7420)
cd frontend; npm run dev
```

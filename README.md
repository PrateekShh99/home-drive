<div align="center">

<img src="frontend/public/icon.svg" width="84" alt="Home Drive logo" />

# Home Drive

### The Fast, Minimal, Frosted-Glass File Browser for Home Servers, NAS & Remote Access

A sleek, modern self-hosted web file manager powered by **Rust (Axum + Tokio)** and **React**.  
Browse drives, stream 4K videos with subtitles, read ebooks & comics, mount cloud storage via `rclone`, and manage your entire homelab from desktop or phone — in **~1.5 MB of RAM idle**.

[![Rust](https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![Axum](https://img.shields.io/badge/Axum-Tokio-2B303A?style=flat-square&logo=rust&logoColor=white)](https://github.com/tokio-rs/axum)
[![React](https://img.shields.io/badge/React%2019-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
<br />
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20v4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](https://www.docker.com/)
[![FFmpeg](https://img.shields.io/badge/FFmpeg-Streaming-007808?style=flat-square&logo=ffmpeg&logoColor=white)](https://ffmpeg.org/)
[![PWA](https://img.shields.io/badge/PWA-iOS%20%26%20Android-111827?style=flat-square&logo=pwa&logoColor=white)](#mobile--iphone-pwa)

<br />

<img src="docs/screenshots/home-desktop.png" alt="Home Drive desktop dashboard showing mounted drives, exact free storage, pinned folders, and recents" width="100%" />

</div>

---

## Why Home Drive?

Most self-hosted file managers feel clunky on mobile, slow on large media folders, or bloated with dashboards you never use. **Home Drive** is designed as a single, ultra-fast, distraction-free workspace for **homelab owners, NAS users, readers, and movie lovers**:

- **Instant startup & tiny footprint** — single compiled Rust binary (~1.5 MB idle RAM), zero database required.
- **Beautiful out of the box** — frosted-glass desktop & mobile UI with 8 built-in themes (`Obsidian`, `Graphite`, `Aurora`, `Forest`, `Rosewood`, `Nord`, `Alabaster`, `Frost Light`).
- **Built for real storage** — local drives, USB storage (auto-discovered via `devmon`), and `rclone` cloud mounts side by side.
- **Clean-room build** — written from scratch with no FSL/AGPL UI source copied.

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/bookshelf-desktop.png" alt="Bookshelf folder blueprint showing 2:3 portrait ebook covers with spine bevel and book metadata inspector" />
      <br /><sub><b>Bookshelf Blueprint</b> — 2:3 portrait covers, spine bevel & rich book metadata</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/cinema-desktop.png" alt="Cinema folder view with widescreen video thumbnails and detailed video metadata panel" />
      <br /><sub><b>Cinema & Media</b> — widescreen thumbnails, 4K metadata & folders stay clean</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/settings-blueprints-desktop.png" alt="Settings Look tab with 8 themes, display options, and per-folder Blueprints configuration" />
      <br /><sub><b>Themes & Folder Blueprints</b> — customize any folder layout directly from Settings or the inspector</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/home-mobile.png" alt="Mobile iPhone Home dashboard with floating glass dock and uniform drive cards" width="260" />
      <br /><sub><b>Mobile / iPhone PWA</b> — native-feeling floating glass dock & swipe sheets</sub>
    </td>
  </tr>
</table>

---

## Features

### For Movie & Media Lovers
- **Instant HTTP Range streaming (`206 Partial Content`)** for smooth seeking across large MKV/MP4/WebM files.
- **Subtitle support** (`.srt` / `.vtt` and embedded tracks via `ffmpeg`) with configurable size & default language.
- **Smart playback** — videos stay paused on their poster frame in the preview pane (toggleable autoplay).
- **Rich video metadata** — resolution, frame rate, video/audio codecs, channels, subtitle count, bitrate, and duration.
- **Persistent mini audio player** — keep music or audiobooks playing while browsing folders.

### For Readers & Collectors
- **Dedicated `Bookshelf` blueprint** — renders ebook & comic files (`.epub`, `.cbz`, `.pdf`, `.mobi`) as crisp `2:3` portrait covers with a subtle spine bevel and shadow.
- **Built-in metadata extraction** — title, author, series, page count, chapters, publisher, genre, language, and synopsis right in the Inspector panel.
- **Integrated preview & comic reader** — single-click opens books, comics, PDFs, images, Markdown, and source code cleanly without downloading first.
- **Files-only blueprint rule** — subfolders always stay in a neat `16:10` folder grid so collections never look stretched.

### For Home Servers, NAS & Remote Access
- **Unified drive dashboard** — SSDs, HDDs, USB drives, and `rclone` cloud mounts with live capacity bars and exact free/total storage.
- **Zero-API cloud browsing** — thumbnails are automatically disabled on cloud mounts, and top-level folder pills are cached locally only when you open the drive.
- **USB auto-discovery** — set `HOMEDRIVE_AUTO_ROOTS=/media/devmon` so newly plugged external drives appear automatically without restarting Docker.
- **Cloud connection hub** — supports Google Drive, OneDrive, Dropbox, S3/R2/Backblaze, Nextcloud, and WebDAV icons & quick setup links.
- **Multi-drive operations** — drag-and-drop streaming uploads with progress bar, folder `.zip` streaming downloads, rename, move, copy, delete, `.zip` extraction, and on-demand **BLAKE3 hashing**.
- **Works great over Tailscale, WireGuard, or reverse proxies** (Caddy, Nginx, Cloudflare Tunnel).

### Folder Blueprints
Assign any layout per folder in **Settings → Look → Folder Blueprints** or by **right-clicking any folder → Folder Layout**. Subfolders inherit the nearest parent rule; everything defaults cleanly to **Files**.

| Blueprint | Best For | Layout |
| :--- | :--- | :--- |
| `Files` | General folders | Balanced `16:10` mixed grid |
| `Bookshelf` | Ebooks & comics | `2:3` portrait covers with spine bevel |
| `Movies & Shows (Wide)` | Video libraries (`ffmpeg` frames) | `16:10` widescreen cards |
| `Movies & Shows (Poster)` | Poster-art collections | `2:3` portrait poster cards |
| `Music` | Albums & audio | `1:1` square art with audio play badge |
| `Photos & Gallery` | Camera rolls | Tight frameless square photo grid |
| `Documents` | PDFs, Markdown & spreadsheets | Compact list with colored extension chips |

### Fast Navigation & Interactions
- **Single left-click** opens a file (preview/player) or folder.
- **Right-click** (or `•••`) opens the **Inspector / preview pane** for any file or folder (including folder size, file count, color tint, pin toggle, and layout picker).
- **Ctrl/Cmd + click** (desktop) or **Select** button (phone) for multi-select bulk move, copy, and delete.
- **4 view modes** — Grid, List (sortable), Miller Columns, and Media Gallery.
- **Spotlight search (`Ctrl+K` / `⌘K`)** — instant filtered search across the current folder or all local drives.

### Mobile & iPhone PWA
- Installable to your Home Screen (`manifest.webmanifest` + `apple-touch-icon.png`).
- Full-bleed standalone layout with safe-area-aware floating glass capsule dock.
- Swipe-to-close left navigation drawer and fixed-height slide-up sheets for Settings and Inspector.
- Thumb-friendly sort menu, multi-select bar, and touch momentum scrolling.

---

## Quick Start (Docker Compose)

```yaml
services:
  home-drive:
    build: .
    container_name: home-drive
    restart: unless-stopped
    ports:
      - "7420:7420"
    environment:
      HOMEDRIVE_BIND: "0.0.0.0:7420"
      # Optional: restrict accessible roots & label drives
      HOMEDRIVE_ROOTS: "/DATA,/mnt/media,/mnt/cloud"
      HOMEDRIVE_DRIVE_LABELS: "/DATA:OS SSD"
      # Optional: skip thumbnails & default global search on cloud mounts
      HOMEDRIVE_NO_THUMB_ROOTS: "/mnt/cloud"
      # Optional: auto-discover plugged-in USB drives (e.g. CasaOS devmon)
      HOMEDRIVE_AUTO_ROOTS: "/media/devmon"
      # Strongly recommended if exposed beyond a private VPN/LAN
      # HOMEDRIVE_TOKEN: "replace-with-a-long-random-secret"
    volumes:
      - ./data:/data
      - /DATA:/DATA
      - /mnt/media:/mnt/media
      - /media/devmon:/media/devmon:rslave
      - /mnt/cloud:/mnt/cloud:rslave
```

```bash
docker compose up -d --build
```

Open **`http://localhost:7420`** (or your server's LAN / Tailscale IP).

### Running Without Docker
```bash
# Linux / macOS
./start.sh

# Windows
.\start.ps1
```

---

## Environment Variables

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOMEDRIVE_BIND` | `0.0.0.0:7420` | Listen address & port |
| `HOMEDRIVE_ROOTS` | *(all mounted drives)* | Comma-separated allowlist of accessible drive roots |
| `HOMEDRIVE_DRIVE_LABELS` | *(auto)* | Custom labels as `path:Label,path2:Label2` |
| `HOMEDRIVE_NO_THUMB_ROOTS` | *(auto-detect cloud)* | Comma-separated paths where thumbnail generation is disabled |
| `HOMEDRIVE_AUTO_ROOTS` | *(disabled)* | Parent directories scanned dynamically for USB mounts (`:rslave`) |
| `HOMEDRIVE_THUMB_WORKERS` | `3` | Concurrent thumbnail worker limit |
| `HOMEDRIVE_TOKEN` | *(disabled)* | Optional access token (`Authorization: Bearer`, `?token=`, or cookie) |
| `HOMEDRIVE_DIST` | `frontend/dist` | Path to built frontend assets |
| `HOMEDRIVE_DATA` | `.spacedock` | Directory for `state.json`, disk thumbnail cache & temp zips |

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` / `⌘K` | Spotlight search & drive switcher |
| `Ctrl+L` / `⌘L` | Edit raw path in the address bar |
| `Ctrl+T` / `⌘T` | Open a new explorer tab |
| `Alt+←` / `Alt+→` | Navigate Back / Forward |
| `←` / `→` / `Esc` | Previous / next item or close preview modal |

---

## Roadmap / Planned Features

- [ ] **Auto folder organizer** — automatically sort files into folders by type, extension, or custom rules
- [ ] **Smart self-tagging** — auto-tag media, books, documents, and archives on upload or scan
- [ ] **Online metadata fetcher** — enrich books, movies, shows, and music with descriptions, authors, cast, and ratings
- [ ] **Smart filename parser** — extract clean titles, years, seasons/episodes, and authors from messy filenames
- [ ] **Auto thumbnail pre-warmer** — generate and cache thumbnails in the background for instant browsing
- [ ] **Telegram as unlimited storage** — connect a Telegram channel/bot as a virtual cloud drive
- [ ] **Duplicate file finder** — detect exact duplicates fast using BLAKE3 hashing
- [ ] **Shareable expiring links** — generate password-protected or time-limited download/stream links
- [ ] **Reading & watch progress sync** — remember your last page in EPUB/CBZ and timestamp in videos across devices
- [ ] **Multi-user accounts & permissions** — separate read-only guest access and per-folder visibility
- [ ] **Offline PWA caching** — save favorite ebooks and docs for offline reading on mobile
- [ ] **Full-screen photo slideshow** — smooth keyboard & touch slideshow mode inside gallery folders
- [ ] **Built-in WebDAV endpoint** — mount your server directly from Finder, Windows Explorer, or mobile apps

## Development

```bash
# Terminal 1 — Rust backend
cd backend && cargo run

# Terminal 2 — Vite frontend (proxies /api -> 127.0.0.1:7420)
cd frontend && npm run dev
```

## Security & Remote Access
- Enable `HOMEDRIVE_TOKEN` whenever exposing the service outside a trusted LAN.
- Pair with **Tailscale**, **WireGuard**, or an HTTPS reverse proxy (Caddy/Nginx) for encrypted remote access from anywhere.
- Bind only the host directories you intend to expose inside Docker volumes and `HOMEDRIVE_ROOTS`.

---

<div align="center">
<sub>Built for fast, calm, self-hosted file browsing across every screen.</sub>
</div>

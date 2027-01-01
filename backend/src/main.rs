mod fs_ops;
mod media;
mod metadata;
mod models;
mod paths;
mod state;

use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Multipart, Query, Request, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use models::*;
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use serde::Deserialize;
use state::StateStore;
use std::io::SeekFrom;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Instant;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio_util::io::ReaderStream;
use tower_http::compression::CompressionLayer;
use tower_http::cors::CorsLayer;
use tower_http::services::{ServeDir, ServeFile};

#[derive(Clone)]
struct AppState {
    allowed_roots: Arc<Vec<PathBuf>>,
    no_thumb_roots: Arc<Vec<PathBuf>>,
    auth_token: Option<Arc<String>>,
    store: Arc<StateStore>,
    thumb_cache: Arc<PathBuf>,
    temp_dir: Arc<PathBuf>,
    thumb_sem: Arc<tokio::sync::Semaphore>,
}

type ApiError = (StatusCode, Json<serde_json::Value>);

fn err(code: u16, msg: impl Into<String>) -> ApiError {
    let status = StatusCode::from_u16(code).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    (status, Json(serde_json::json!({ "error": msg.into() })))
}

fn validate_path(app: &AppState, raw: &str) -> Result<PathBuf, ApiError> {
    paths::resolve_and_validate(raw, &app.allowed_roots).map_err(|(c, m)| err(c, m))
}

async fn no_cache_html_middleware(req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    let mut res = next.run(req).await;
    let is_html = res
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|ct| ct.contains("text/html"))
        .unwrap_or(false);
    if is_html || path == "/" || path == "/manifest.webmanifest" {
        res.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-cache, no-store, must-revalidate"),
        );
    } else if path.starts_with("/assets/") {
        res.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        );
    }
    res
}

async fn auth_middleware(
    State(app): State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, Response> {
    let Some(expected) = app.auth_token.as_ref() else {
        return Ok(next.run(req).await);
    };

    let path = req.uri().path();
    if !path.starts_with("/api/") || path == "/api/health" {
        return Ok(next.run(req).await);
    }

    let bearer_ok = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|t| t == expected.as_str())
        .unwrap_or(false);

    let query_ok = req
        .uri()
        .query()
        .map(|q| {
            q.split('&').any(|pair| {
                pair.strip_prefix("token=")
                    .map(|t| t == expected.as_str())
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false);

    let cookie_ok = req
        .headers()
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .map(|cookies| {
            cookies.split(';').any(|c| {
                c.trim()
                    .strip_prefix("spacedock_token=")
                    .map(|t| t == expected.as_str())
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false);

    if bearer_ok || query_ok || cookie_ok {
        Ok(next.run(req).await)
    } else {
        Err((
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "Unauthorized. Provide HOMEDRIVE_TOKEN." })),
        )
            .into_response())
    }
}

async fn health() -> impl IntoResponse {
    Json(serde_json::json!({ "ok": true, "service": "spacedock" }))
}

async fn api_system(State(app): State<AppState>) -> Json<SystemInfo> {
    let drives = paths::list_drives(&app.allowed_roots, &app.no_thumb_roots);
    let total_bytes: u64 = drives.iter().map(|d| d.total_bytes).sum();
    let available_bytes: u64 = drives.iter().map(|d| d.available_bytes).sum();

    let mut sys = System::new_with_specifics(
        RefreshKind::nothing()
            .with_memory(MemoryRefreshKind::everything())
            .with_cpu(CpuRefreshKind::nothing()),
    );
    sys.refresh_memory();

    Json(SystemInfo {
        hostname: System::host_name().unwrap_or_else(|| "home-server".into()),
        os_name: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.into()),
        os_arch: std::env::consts::ARCH.into(),
        separator: if cfg!(windows) { "\\" } else { "/" }.into(),
        is_windows: cfg!(windows),
        drive_count: drives.len(),
        total_bytes,
        used_bytes: total_bytes.saturating_sub(available_bytes),
        available_bytes,
        memory_total_bytes: sys.total_memory(),
        memory_used_bytes: sys.used_memory(),
        uptime_seconds: System::uptime(),
        auth_enabled: app.auth_token.is_some(),
        restricted_roots: !app.allowed_roots.is_empty(),
        version: env!("CARGO_PKG_VERSION").into(),
    })
}

async fn api_drives(State(app): State<AppState>) -> Json<Vec<DriveInfo>> {
    Json(paths::list_drives(&app.allowed_roots, &app.no_thumb_roots))
}

#[derive(Deserialize)]
struct ListQuery {
    path: String,
    sort: Option<String>,
    dir: Option<String>,
    hidden: Option<bool>,
}

async fn api_fs_list(
    State(app): State<AppState>,
    Query(q): Query<ListQuery>,
) -> Result<Json<ListResponse>, ApiError> {
    let start = Instant::now();
    let target = validate_path(&app, &q.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    if !target.is_dir() {
        return Err(err(400, "Path is not a directory"));
    }

    let snapshot = app.store.snapshot().await;
    let allowed = app.allowed_roots.clone();
    let no_thumb = app.no_thumb_roots.clone();
    let show_hidden = q.hidden.unwrap_or(false);
    let sort = q.sort.unwrap_or_else(|| "name".into());
    let dir = q.dir.unwrap_or_else(|| "asc".into());

    let res = tokio::task::spawn_blocking(move || -> Result<ListResponse, (u16, String)> {
        let rd = std::fs::read_dir(&target).map_err(|e| (403, format!("Cannot read folder: {e}")))?;
        let mut entries = Vec::new();
        let mut folder_count = 0usize;
        let mut file_count = 0usize;
        let mut total_size = 0u64;

        for item in rd.flatten() {
            let p = item.path();
            let Ok(entry) = fs_ops::build_entry(&p, &snapshot, false) else {
                continue;
            };
            if !show_hidden && entry.is_hidden {
                continue;
            }
            if entry.is_dir {
                folder_count += 1;
            } else {
                file_count += 1;
                total_size += entry.size_bytes;
            }
            entries.push(entry);
        }

        fs_ops::sort_entries(&mut entries, &sort, &dir);
        let drives = paths::list_drives(&allowed, &no_thumb);
        let drive = paths::find_drive_for_path(&target, &drives);
        let breadcrumbs = paths::build_breadcrumbs(&target, &drives);
        let total_count = entries.len();

        Ok(ListResponse {
            path: paths::display_path(&target),
            parent: paths::parent_path(&target, &allowed),
            drive_id: drive.as_ref().map(|d| d.id.clone()),
            drive_label: drive.as_ref().map(|d| d.label.clone()),
            breadcrumbs,
            entries,
            total_count,
            folder_count,
            file_count,
            total_size_bytes: total_size,
            elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
        })
    })
    .await
    .map_err(|e| err(500, e.to_string()))?
    .map_err(|(c, m)| err(c, m))?;

    Ok(Json(res))
}

#[derive(Deserialize)]
struct PathQuery {
    path: String,
}

async fn api_fs_stat(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Json<EntryInfo>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    let snapshot = app.store.snapshot().await;
    let info = fs_ops::build_entry(&target, &snapshot, true).map_err(|e| err(500, e.to_string()))?;
    Ok(Json(info))
}

async fn api_fs_metadata(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Json<metadata::RichMetadata>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    // Skip heavy metadata reads / recursive walks on Google Drive / cloud mounts
    let target_str = paths::display_path(&target);
    if paths::is_cloud_mount(&target_str, "", &app.no_thumb_roots) {
        return Ok(Json(metadata::RichMetadata {
            category: "none".into(),
            ..Default::default()
        }));
    }
    let is_dir = target.is_dir();
    let meta = tokio::task::spawn_blocking(move || {
        if is_dir {
            metadata::extract_folder_stats(&target)
        } else {
            metadata::extract_metadata(&target)
        }
    })
    .await
    .map_err(|e| err(500, e.to_string()))?;
    Ok(Json(meta))
}

async fn api_fs_hash(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Json<HashResponse>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Hashing is only supported for files"));
    }
    let start = Instant::now();
    let display = paths::display_path(&target);
    let (hash, size_bytes) = tokio::task::spawn_blocking(move || fs_ops::compute_blake3(&target))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(500, format!("Hash error: {e}")))?;

    Ok(Json(HashResponse {
        path: display,
        algorithm: "BLAKE3".into(),
        hash,
        size_bytes,
        elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
    }))
}

#[derive(Deserialize)]
struct TextQuery {
    path: String,
    max: Option<usize>,
}

async fn api_fs_text(
    State(app): State<AppState>,
    Query(q): Query<TextQuery>,
) -> Result<Json<TextPreviewResponse>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    let meta = tokio::fs::metadata(&target)
        .await
        .map_err(|e| err(500, e.to_string()))?;
    let max_bytes = q.max.unwrap_or(200 * 1024).min(1024 * 1024);

    let mut file = tokio::fs::File::open(&target)
        .await
        .map_err(|e| err(403, e.to_string()))?;
    let read_len = meta.len().min(max_bytes as u64) as usize;
    let mut buf = vec![0u8; read_len];
    file.read_exact(&mut buf)
        .await
        .map_err(|e| err(500, e.to_string()))?;

    let content = String::from_utf8_lossy(&buf).into_owned();
    let line_count = content.lines().count();
    let ext = target
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    Ok(Json(TextPreviewResponse {
        path: paths::display_path(&target),
        name: target
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        content,
        truncated: meta.len() > max_bytes as u64,
        size_bytes: meta.len(),
        line_count,
        language: fs_ops::language_for_ext(&ext).into(),
    }))
}

fn parse_single_range(header_val: &str, file_size: u64) -> Option<(u64, u64)> {
    let spec = header_val.strip_prefix("bytes=")?.split(',').next()?.trim();
    let (start_s, end_s) = spec.split_once('-')?;
    if file_size == 0 {
        return None;
    }
    if start_s.is_empty() {
        let suffix: u64 = end_s.parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = file_size.saturating_sub(suffix);
        return Some((start, file_size - 1));
    }
    let start: u64 = start_s.parse().ok()?;
    if start >= file_size {
        return None;
    }
    let end = if end_s.is_empty() {
        file_size - 1
    } else {
        end_s.parse::<u64>().ok()?.min(file_size - 1)
    };
    if end < start {
        return None;
    }
    Some((start, end))
}

async fn stream_file_with_range(
    path: PathBuf,
    req_range: Option<String>,
    attachment: bool,
) -> Result<Response, ApiError> {
    let meta = tokio::fs::metadata(&path)
        .await
        .map_err(|e| err(404, format!("File not accessible: {e}")))?;
    if !meta.is_file() {
        return Err(err(400, "Path is not a file"));
    }

    let file_size = meta.len();
    let mime = mime_guess::from_path(&path)
        .first_or_octet_stream()
        .to_string();
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "download".into());
    let encoded_name = utf8_percent_encode(&file_name, NON_ALPHANUMERIC).to_string();

    let mut file = tokio::fs::File::open(&path)
        .await
        .map_err(|e| err(403, format!("Cannot open file: {e}")))?;

    let (status, content_len, content_range, body) = if let Some(r) = req_range {
        if let Some((start, end)) = parse_single_range(&r, file_size) {
            file.seek(SeekFrom::Start(start))
                .await
                .map_err(|e| err(500, e.to_string()))?;
            let len = end - start + 1;
            let limited = file.take(len);
            let stream = ReaderStream::with_capacity(limited, 64 * 1024);
            (
                StatusCode::PARTIAL_CONTENT,
                len,
                Some(format!("bytes {start}-{end}/{file_size}")),
                Body::from_stream(stream),
            )
        } else {
            return Ok((
                StatusCode::RANGE_NOT_SATISFIABLE,
                [(header::CONTENT_RANGE, format!("bytes */{file_size}"))],
            )
                .into_response());
        }
    } else {
        let stream = ReaderStream::with_capacity(file, 64 * 1024);
        (StatusCode::OK, file_size, None, Body::from_stream(stream))
    };

    let mut resp = Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, content_len.to_string())
        .header(header::CACHE_CONTROL, "private, max-age=60");

    if let Some(cr) = content_range {
        resp = resp.header(header::CONTENT_RANGE, cr);
    }

    if attachment {
        let disp = format!(
            "attachment; filename=\"{}\"; filename*=UTF-8''{}",
            file_name.replace('"', "_"),
            encoded_name
        );
        resp = resp.header(header::CONTENT_DISPOSITION, disp);
    }

    resp.body(body).map_err(|e| err(500, e.to_string()))
}

async fn api_fs_probe(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Json<media::MediaProbe>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    let target_str = paths::display_path(&target);
    if paths::is_cloud_mount(&target_str, "", &app.no_thumb_roots) {
        return Ok(Json(media::cloud_fallback_probe(&target)));
    }
    let probe = tokio::task::spawn_blocking(move || media::probe_media(&target))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(500, e))?;
    Ok(Json(probe))
}

#[derive(Deserialize)]
struct StreamQuery {
    path: String,
    start: Option<f64>,
    quality: Option<String>,
    audio: Option<usize>,
}

async fn api_fs_stream(
    State(app): State<AppState>,
    Query(q): Query<StreamQuery>,
    req: Request,
) -> Result<Response, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    let quality = q.quality.unwrap_or_else(|| "source".into());
    let start_sec = q.start.unwrap_or(0.0).max(0.0);
    let audio_idx = q.audio.unwrap_or(0);

    let target_str = paths::display_path(&target);
    if paths::is_cloud_mount(&target_str, "", &app.no_thumb_roots) {
        let range = req
            .headers()
            .get(header::RANGE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        return stream_file_with_range(target, range, false).await;
    }

    let probe_path = target.clone();
    let probe = tokio::task::spawn_blocking(move || media::probe_media(&probe_path))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .unwrap_or_else(|_| media::cloud_fallback_probe(&target));

    if quality == "source" && start_sec <= 0.1 && audio_idx == 0 && probe.direct_play_safe {
        let range = req
            .headers()
            .get(header::RANGE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);
        return stream_file_with_range(target, range, false).await;
    }

    media::spawn_ffmpeg_stream(&target, start_sec, &quality, audio_idx, &probe)
        .map_err(|e| err(500, e))
}

#[derive(Deserialize)]
struct SubtitleQuery {
    path: Option<String>,
    file: Option<String>,
    track: Option<usize>,
    start: Option<f64>,
    offset: Option<f64>,
}

async fn api_fs_subtitle(
    State(app): State<AppState>,
    Query(q): Query<SubtitleQuery>,
) -> Result<Response, ApiError> {
    let (target, track_idx) = if let Some(file) = q.file {
        (validate_path(&app, &file)?, None)
    } else if let Some(path) = q.path {
        (validate_path(&app, &path)?, Some(q.track.unwrap_or(0)))
    } else {
        return Err(err(400, "Provide file or path"));
    };

    if !target.is_file() {
        return Err(err(404, "Subtitle file not found"));
    }

    let start_sec = q.start.unwrap_or(0.0).max(0.0);
    let offset_sec = q.offset.unwrap_or(0.0).clamp(-300.0, 300.0);
    let shift = offset_sec - start_sec;

    let vtt = tokio::task::spawn_blocking(move || {
        let raw = media::extract_subtitle_vtt(&target, track_idx)?;
        Ok::<String, String>(media::shift_vtt_timestamps(&raw, shift))
    })
    .await
    .map_err(|e| err(500, e.to_string()))?
    .map_err(|e| err(500, e))?;

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/vtt; charset=utf-8")
        .header(header::CACHE_CONTROL, "private, max-age=300")
        .body(Body::from(vtt))
        .map_err(|e| err(500, e.to_string()))
}

async fn api_fs_preview(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
    req: Request,
) -> Result<Response, ApiError> {
    let target = validate_path(&app, &q.path)?;
    let range = req
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    stream_file_with_range(target, range, false).await
}

#[derive(Deserialize)]
struct ThumbQuery {
    path: String,
    w: Option<u32>,
}

async fn api_fs_thumb(
    State(app): State<AppState>,
    Query(q): Query<ThumbQuery>,
) -> Result<Response, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }

    // Never trigger remote downloads / ffmpeg probes on Google Drive / rclone / FUSE cloud mounts
    // (pure prefix/name check so thumbnail requests never call statfs on slow FUSE mounts)
    let target_str = paths::display_path(&target);
    if paths::is_cloud_mount(&target_str, "", &app.no_thumb_roots) {
        return Err(err(404, "Thumbnails disabled for cloud/remote mount"));
    }

    let ext = target
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if ext == "svg" || ext == "ico" {
        return stream_file_with_range(target, None, false).await;
    }

    // Bound concurrent thumbnail decodes so scrolling large folders stays snappy
    let _permit = app
        .thumb_sem
        .clone()
        .acquire_owned()
        .await
        .map_err(|_| err(503, "Thumbnail queue busy"))?;

    let cache = app.thumb_cache.as_ref().clone();
    let width = q.w.unwrap_or(320);
    let src = target.clone();
    let thumb_res = tokio::task::spawn_blocking(move || fs_ops::get_or_create_thumbnail(&src, &cache, width))
        .await
        .map_err(|e| err(500, e.to_string()))?;

    match thumb_res {
        Ok((thumb_path, mime)) => {
            let mut resp = stream_file_with_range(thumb_path, None, false).await?;
            resp.headers_mut().insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static(mime),
            );
            resp.headers_mut().insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static("public, max-age=86400, immutable"),
            );
            Ok(resp)
        }
        Err(_) => {
            // Only fall back to streaming raw bytes for browser-renderable images
            if fs_ops::is_browser_safe_image(&ext) {
                stream_file_with_range(target, None, false).await
            } else {
                Err(err(404, "Thumbnail unavailable"))
            }
        }
    }
}

async fn api_fs_download(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Response, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    if target.is_file() {
        return stream_file_with_range(target, None, true).await;
    }

    // Stream folder as a zip archive built into a temporary file, cleaned up after reading
    let folder_name = target
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "archive".into());
    let temp_dir = app.temp_dir.as_ref().clone();
    let _ = tokio::fs::create_dir_all(&temp_dir).await;
    let tmp_zip = temp_dir.join(format!("{}.zip", uuid::Uuid::new_v4()));
    let zip_clone = tmp_zip.clone();
    let src = target.clone();

    tokio::task::spawn_blocking(move || fs_ops::build_zip_file(&src, &zip_clone))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(500, format!("Zip error: {e}")))?;

    let meta = tokio::fs::metadata(&tmp_zip)
        .await
        .map_err(|e| err(500, e.to_string()))?;
    let file = tokio::fs::File::open(&tmp_zip)
        .await
        .map_err(|e| err(500, e.to_string()))?;

    let cleanup_path = tmp_zip.clone();
    let reader = ReaderStream::with_capacity(file, 64 * 1024);
    let stream = futures_util::StreamExt::chain(
        reader,
        futures_util::stream::once(async move {
            let _ = tokio::fs::remove_file(cleanup_path).await;
            Ok::<_, std::io::Error>(axum::body::Bytes::new())
        }),
    );

    let zip_name = format!("{folder_name}.zip");
    let encoded_name = utf8_percent_encode(&zip_name, NON_ALPHANUMERIC).to_string();
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/zip")
        .header(header::CONTENT_LENGTH, meta.len().to_string())
        .header(
            header::CONTENT_DISPOSITION,
            format!(
                "attachment; filename=\"{}\"; filename*=UTF-8''{}",
                zip_name.replace('"', "_"),
                encoded_name
            ),
        )
        .body(Body::from_stream(stream))
        .map_err(|e| err(500, e.to_string()))
}

#[derive(Deserialize)]
struct UploadQuery {
    dir: String,
    overwrite: Option<bool>,
}

async fn api_fs_upload(
    State(app): State<AppState>,
    Query(q): Query<UploadQuery>,
    mut multipart: Multipart,
) -> Result<Json<UploadResult>, ApiError> {
    let dir = validate_path(&app, &q.dir)?;
    if !dir.is_dir() {
        return Err(err(400, "Destination must be an existing directory"));
    }
    let overwrite = q.overwrite.unwrap_or(false);
    let mut uploaded = Vec::new();
    let snapshot = app.store.snapshot().await;

    while let Some(mut field) = multipart
        .next_field()
        .await
        .map_err(|e| err(400, format!("Upload error: {e}")))?
    {
        let raw_name = field.file_name().unwrap_or("upload.bin").to_string();
        let base_name = Path::new(&raw_name)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| "upload.bin".into());
        let Some(safe_name) = fs_ops::sanitize_filename(&base_name) else {
            return Err(err(400, "Invalid filename"));
        };

        let dest = if overwrite {
            dir.join(&safe_name)
        } else {
            fs_ops::unique_destination(&dir, &safe_name)
        };

        let mut out = tokio::fs::File::create(&dest)
            .await
            .map_err(|e| err(500, format!("Cannot create file: {e}")))?;

        while let Some(chunk) = field
            .chunk()
            .await
            .map_err(|e| err(500, format!("Chunk error: {e}")))?
        {
            out.write_all(&chunk)
                .await
                .map_err(|e| err(500, format!("Write error: {e}")))?;
        }
        out.flush().await.map_err(|e| err(500, e.to_string()))?;

        if let Ok(entry) = fs_ops::build_entry(&dest, &snapshot, false) {
            uploaded.push(entry);
        }
    }

    Ok(Json(UploadResult {
        count: uploaded.len(),
        uploaded,
    }))
}

async fn api_fs_mkdir(
    State(app): State<AppState>,
    Json(body): Json<MkdirBody>,
) -> Result<Json<EntryInfo>, ApiError> {
    let parent = validate_path(&app, &body.parent)?;
    if !parent.is_dir() {
        return Err(err(400, "Parent directory does not exist"));
    }
    let Some(name) = fs_ops::sanitize_filename(&body.name) else {
        return Err(err(400, "Invalid folder name"));
    };
    let dest = parent.join(name);
    if dest.exists() {
        return Err(err(409, "A file or folder with that name already exists"));
    }
    tokio::fs::create_dir(&dest)
        .await
        .map_err(|e| err(500, format!("Cannot create folder: {e}")))?;
    let snapshot = app.store.snapshot().await;
    let info = fs_ops::build_entry(&dest, &snapshot, false).map_err(|e| err(500, e.to_string()))?;
    Ok(Json(info))
}

async fn api_fs_rename(
    State(app): State<AppState>,
    Json(body): Json<RenameBody>,
) -> Result<Json<EntryInfo>, ApiError> {
    let src = validate_path(&app, &body.path)?;
    if !src.exists() {
        return Err(err(404, "Source does not exist"));
    }
    let dst = if let Some(new_path) = body.new_path {
        validate_path(&app, &new_path)?
    } else if let Some(new_name) = body.new_name {
        let Some(safe) = fs_ops::sanitize_filename(&new_name) else {
            return Err(err(400, "Invalid name"));
        };
        let parent = src.parent().ok_or_else(|| err(400, "Cannot rename root"))?;
        parent.join(safe)
    } else {
        return Err(err(400, "Provide newName or newPath"));
    };

    if dst.exists() && paths::normalize_key(&src) != paths::normalize_key(&dst) {
        return Err(err(409, "Target already exists"));
    }
    let src_clone = src.clone();
    let dst_clone = dst.clone();
    tokio::task::spawn_blocking(move || fs_ops::move_path(&src_clone, &dst_clone))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(500, format!("Rename failed: {e}")))?;

    let snapshot = app.store.snapshot().await;
    let info = fs_ops::build_entry(&dst, &snapshot, false).map_err(|e| err(500, e.to_string()))?;
    Ok(Json(info))
}

async fn api_fs_copy(
    State(app): State<AppState>,
    Json(body): Json<CopyBody>,
) -> Result<Json<Vec<EntryInfo>>, ApiError> {
    let dest_dir = validate_path(&app, &body.destination)?;
    if !dest_dir.is_dir() {
        return Err(err(400, "Destination must be a directory"));
    }
    let mut validated = Vec::new();
    for s in &body.sources {
        let p = validate_path(&app, s)?;
        if !p.exists() {
            return Err(err(404, format!("Not found: {s}")));
        }
        if p.is_dir() && paths::path_is_within(&dest_dir, &p) {
            return Err(err(400, "Cannot copy a folder into itself"));
        }
        validated.push(p);
    }

    let snapshot = app.store.snapshot().await;
    let out = tokio::task::spawn_blocking(move || -> Result<Vec<EntryInfo>, (u16, String)> {
        let mut created = Vec::new();
        for src in validated {
            let name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "copy".into());
            let dst = fs_ops::unique_destination(&dest_dir, &name);
            fs_ops::copy_recursive(&src, &dst)
                .map_err(|e| (500, format!("Copy failed: {e}")))?;
            if let Ok(info) = fs_ops::build_entry(&dst, &snapshot, false) {
                created.push(info);
            }
        }
        Ok(created)
    })
    .await
    .map_err(|e| err(500, e.to_string()))?
    .map_err(|(c, m)| err(c, m))?;

    Ok(Json(out))
}

async fn api_fs_move(
    State(app): State<AppState>,
    Json(body): Json<MoveBody>,
) -> Result<Json<Vec<EntryInfo>>, ApiError> {
    let dest_dir = validate_path(&app, &body.destination)?;
    if !dest_dir.is_dir() {
        return Err(err(400, "Destination must be a directory"));
    }
    let mut validated = Vec::new();
    for s in &body.sources {
        let p = validate_path(&app, s)?;
        if !p.exists() {
            return Err(err(404, format!("Not found: {s}")));
        }
        if p.is_dir() && paths::path_is_within(&dest_dir, &p) {
            return Err(err(400, "Cannot move a folder into itself"));
        }
        validated.push(p);
    }

    let snapshot = app.store.snapshot().await;
    let out = tokio::task::spawn_blocking(move || -> Result<Vec<EntryInfo>, (u16, String)> {
        let mut moved = Vec::new();
        for src in validated {
            let name = src
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| "moved".into());
            let dst = fs_ops::unique_destination(&dest_dir, &name);
            fs_ops::move_path(&src, &dst).map_err(|e| (500, format!("Move failed: {e}")))?;
            if let Ok(info) = fs_ops::build_entry(&dst, &snapshot, false) {
                moved.push(info);
            }
        }
        Ok(moved)
    })
    .await
    .map_err(|e| err(500, e.to_string()))?
    .map_err(|(c, m)| err(c, m))?;

    Ok(Json(out))
}

async fn api_fs_delete(
    State(app): State<AppState>,
    Json(body): Json<DeleteBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let mut deleted = Vec::new();
    for raw in &body.paths {
        let target = validate_path(&app, raw)?;
        if !target.exists() {
            continue;
        }
        // Prevent deleting a drive root
        if target.parent().is_none() {
            return Err(err(400, "Cannot delete a drive root"));
        }
        if target.is_dir() {
            tokio::fs::remove_dir_all(&target)
                .await
                .map_err(|e| err(500, format!("Delete failed: {e}")))?;
        } else {
            tokio::fs::remove_file(&target)
                .await
                .map_err(|e| err(500, format!("Delete failed: {e}")))?;
        }
        app.store.remove_path_refs(&target).await;
        deleted.push(paths::display_path(&target));
    }
    Ok(Json(serde_json::json!({ "deleted": deleted })))
}

#[derive(Deserialize)]
struct SearchQuery {
    q: Option<String>,
    root: Option<String>,
    kind: Option<String>,
    limit: Option<usize>,
    hidden: Option<bool>,
    use_media_roots: Option<bool>,
}

async fn api_fs_search(
    State(app): State<AppState>,
    Query(q): Query<SearchQuery>,
) -> Result<Json<SearchResponse>, ApiError> {
    let start = Instant::now();
    let snapshot = app.store.snapshot().await;
    let root_path = if let Some(ref r) = q.root {
        if r.trim().is_empty() {
            None
        } else {
            Some(validate_path(&app, r)?)
        }
    } else {
        None
    };

    let search_roots: Vec<PathBuf> = match root_path {
        Some(p) => vec![p],
        None => {
            if q.use_media_roots.unwrap_or(false) && !snapshot.settings.media_roots.is_empty() {
                let mut valid = Vec::new();
                for mr in &snapshot.settings.media_roots {
                    if let Ok(p) = validate_path(&app, mr) {
                        if p.is_dir() && !paths::is_cloud_mount(&paths::display_path(&p), "", &app.no_thumb_roots) {
                            valid.push(p);
                        }
                    }
                }
                if valid.is_empty() {
                    paths::list_drives(&app.allowed_roots, &app.no_thumb_roots)
                        .into_iter()
                        .filter(|d| !d.is_cloud)
                        .map(|d| PathBuf::from(d.mount_point))
                        .collect()
                } else {
                    valid
                }
            } else {
                // Skip Google Drive / rclone / cloud mounts during default "All Drives" searches
                paths::list_drives(&app.allowed_roots, &app.no_thumb_roots)
                    .into_iter()
                    .filter(|d| !d.is_cloud)
                    .map(|d| PathBuf::from(d.mount_point))
                    .collect()
            }
        }
    };

    let query_str = q.q.unwrap_or_default();
    let query_echo = query_str.clone();
    let kind = q.kind;
    let limit = q.limit.unwrap_or(100).clamp(1, 300);
    let hidden = q.hidden.unwrap_or(false);
    let root_label = if search_roots.len() == 1 {
        paths::display_path(&search_roots[0])
    } else {
        "All Drives".into()
    };

    let skip_roots: Vec<PathBuf> = app
        .allowed_roots
        .iter()
        .chain(app.no_thumb_roots.iter())
        .cloned()
        .collect();

    let (results, scanned, truncated) = tokio::task::spawn_blocking(move || {
        let mut all = Vec::new();
        let mut seen = std::collections::HashSet::new();
        let mut total_scanned = 0usize;
        let mut any_trunc = false;
        let per_root_budget = 3000u64 / (search_roots.len().max(1) as u64);

        for root in &search_roots {
            let (mut res, sc, tr) = fs_ops::search_files(
                root,
                &query_str,
                kind.as_deref(),
                hidden,
                limit,
                &snapshot,
                per_root_budget.max(800),
                &skip_roots,
            );
            for item in res.drain(..) {
                if seen.insert(paths::normalize_key(Path::new(&item.path))) {
                    all.push(item);
                }
            }
            total_scanned += sc;
            if tr {
                any_trunc = true;
            }
        }
        if matches!(kind.as_deref(), Some("large")) {
            all.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        } else if matches!(
            kind.as_deref(),
            Some("media") | Some("image") | Some("video") | Some("audio") | Some("ebook")
        ) {
            all.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
        }
        if all.len() > limit {
            all.truncate(limit);
            any_trunc = true;
        }
        (all, total_scanned, any_trunc)
    })
    .await
    .map_err(|e| err(500, e.to_string()))?;

    Ok(Json(SearchResponse {
        query: query_echo,
        root: root_label,
        results,
        scanned,
        truncated,
        elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
    }))
}

async fn api_get_state(State(app): State<AppState>) -> Json<StateData> {
    Json(app.store.snapshot().await)
}

async fn api_create_tag(
    State(app): State<AppState>,
    Json(body): Json<CreateTagBody>,
) -> Result<Json<TagDef>, ApiError> {
    if body.name.trim().is_empty() {
        return Err(err(400, "Tag name cannot be empty"));
    }
    let tag = app
        .store
        .create_tag(body.name, body.color)
        .await
        .map_err(|e| err(500, e))?;
    Ok(Json(tag))
}

#[derive(Deserialize)]
struct TagIdQuery {
    id: String,
}

async fn api_delete_tag(
    State(app): State<AppState>,
    Query(q): Query<TagIdQuery>,
) -> Result<Json<StateData>, ApiError> {
    let data = app.store.delete_tag(&q.id).await.map_err(|e| err(500, e))?;
    Ok(Json(data))
}

async fn api_assign_tag(
    State(app): State<AppState>,
    Json(body): Json<AssignTagBody>,
) -> Result<Json<Vec<String>>, ApiError> {
    let target = validate_path(&app, &body.path)?;
    let tags = app
        .store
        .assign_tag(&target, &body.tag_id, body.assigned)
        .await
        .map_err(|e| err(400, e))?;
    Ok(Json(tags))
}

async fn api_tagged_entries(
    State(app): State<AppState>,
    Query(q): Query<TagIdQuery>,
) -> Result<Json<TaggedEntriesResponse>, ApiError> {
    let snapshot = app.store.snapshot().await;
    let tag = snapshot
        .tags
        .iter()
        .find(|t| t.id == q.id)
        .cloned()
        .ok_or_else(|| err(404, "Tag not found"))?;

    let mut entries = Vec::new();
    for (path_key, assigned) in &snapshot.tag_assignments {
        if !assigned.iter().any(|id| id == &q.id) {
            continue;
        }
        let p = Path::new(path_key);
        if p.exists() {
            if let Ok(info) = fs_ops::build_entry(p, &snapshot, false) {
                entries.push(info);
            }
        }
    }
    fs_ops::sort_entries(&mut entries, "name", "asc");
    Ok(Json(TaggedEntriesResponse { tag, entries }))
}

async fn api_add_pin(
    State(app): State<AppState>,
    Json(body): Json<AddPinBody>,
) -> Result<Json<Vec<PinItem>>, ApiError> {
    let target = validate_path(&app, &body.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    let display = paths::display_path(&target);
    let label = body.label.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| {
        target
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| display.clone())
    });
    let pins = app
        .store
        .add_pin(display, &target, label, body.icon)
        .await
        .map_err(|e| err(500, e))?;
    Ok(Json(pins))
}

async fn api_remove_pin(
    State(app): State<AppState>,
    Json(body): Json<PathBody>,
) -> Result<Json<Vec<PinItem>>, ApiError> {
    let target = PathBuf::from(&body.path);
    let pins = app.store.remove_pin(&target).await.map_err(|e| err(500, e))?;
    Ok(Json(pins))
}

async fn api_add_recent(
    State(app): State<AppState>,
    Json(body): Json<AddRecentBody>,
) -> Result<Json<Vec<RecentItem>>, ApiError> {
    let target = validate_path(&app, &body.path)?;
    if !target.exists() {
        return Err(err(404, "Path does not exist"));
    }
    let snapshot = app.store.snapshot().await;
    let info = fs_ops::build_entry(&target, &snapshot, false).map_err(|e| err(500, e.to_string()))?;
    let recents = app
        .store
        .push_recent(info.path, &target, info.name, info.kind, info.is_dir)
        .await
        .map_err(|e| err(500, e))?;
    Ok(Json(recents))
}

async fn api_set_folder_color(
    State(app): State<AppState>,
    Json(body): Json<FolderColorBody>,
) -> Result<Json<std::collections::HashMap<String, String>>, ApiError> {
    let target = validate_path(&app, &body.path)?;
    if !target.is_dir() {
        return Err(err(400, "Not a folder"));
    }
    let colors = app
        .store
        .set_folder_color(&target, body.color)
        .await
        .map_err(|e| err(500, e))?;
    Ok(Json(colors))
}

async fn api_save_settings(
    State(app): State<AppState>,
    Json(body): Json<AppSettings>,
) -> Result<Json<AppSettings>, ApiError> {
    let saved = app
        .store
        .update_settings(body)
        .await
        .map_err(|e| err(500, e))?;
    Ok(Json(saved))
}

async fn api_clear_recents(State(app): State<AppState>) -> Result<Json<Vec<RecentItem>>, ApiError> {
    let recents = app.store.clear_recents().await.map_err(|e| err(500, e))?;
    Ok(Json(recents))
}

async fn api_cache_stats(State(app): State<AppState>) -> Result<Json<CacheStatsResponse>, ApiError> {
    let dir = app.thumb_cache.as_ref().clone();
    let (thumb_files, thumb_bytes) = tokio::task::spawn_blocking(move || {
        let mut count = 0usize;
        let mut bytes = 0u64;
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                if let Ok(m) = e.metadata() {
                    if m.is_file() {
                        count += 1;
                        bytes = bytes.saturating_add(m.len());
                    }
                }
            }
        }
        (count, bytes)
    })
    .await
    .map_err(|e| err(500, e.to_string()))?;
    Ok(Json(CacheStatsResponse {
        thumb_files,
        thumb_bytes,
    }))
}

async fn api_cache_clear(State(app): State<AppState>) -> Result<Json<CacheStatsResponse>, ApiError> {
    let dir = app.thumb_cache.as_ref().clone();
    tokio::task::spawn_blocking(move || {
        if let Ok(rd) = std::fs::read_dir(&dir) {
            for e in rd.flatten() {
                let _ = std::fs::remove_file(e.path());
            }
        }
    })
    .await
    .map_err(|e| err(500, e.to_string()))?;
    Ok(Json(CacheStatsResponse {
        thumb_files: 0,
        thumb_bytes: 0,
    }))
}

async fn api_archive_list(
    State(app): State<AppState>,
    Query(q): Query<PathQuery>,
) -> Result<Json<ArchiveListResponse>, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    if paths::is_cloud_mount(&paths::display_path(&target), "", &app.no_thumb_roots) {
        return Err(err(400, "Archive inspection disabled for cloud mounts"));
    }
    let res = tokio::task::spawn_blocking(move || fs_ops::list_archive_entries(&target))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(400, format!("Could not read archive: {e}")))?;
    Ok(Json(res))
}

#[derive(Deserialize)]
struct ArchiveEntryQuery {
    path: String,
    index: usize,
}

async fn api_archive_entry(
    State(app): State<AppState>,
    Query(q): Query<ArchiveEntryQuery>,
) -> Result<Response, ApiError> {
    let target = validate_path(&app, &q.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    if paths::is_cloud_mount(&paths::display_path(&target), "", &app.no_thumb_roots) {
        return Err(err(404, "Disabled for cloud mounts"));
    }
    let idx = q.index;
    let (bytes, mime) = tokio::task::spawn_blocking(move || fs_ops::read_archive_entry_bytes(&target, idx))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(404, e.to_string()))?;

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CACHE_CONTROL, "public, max-age=86400")
        .body(Body::from(bytes))
        .map_err(|e| err(500, e.to_string()))
}

async fn api_archive_extract(
    State(app): State<AppState>,
    Json(body): Json<ExtractArchiveBody>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let target = validate_path(&app, &body.path)?;
    if !target.is_file() {
        return Err(err(400, "Not a file"));
    }
    let (dest, count) = tokio::task::spawn_blocking(move || fs_ops::extract_zip_safe(&target))
        .await
        .map_err(|e| err(500, e.to_string()))?
        .map_err(|e| err(500, format!("Extract failed: {e}")))?;
    Ok(Json(serde_json::json!({
        "destination": paths::display_path(&dest),
        "extractedFiles": count
    })))
}

fn detect_lan_ip() -> Option<String> {
    let sock = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    sock.connect("8.8.8.8:80").ok()?;
    Some(sock.local_addr().ok()?.ip().to_string())
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "spacedock_server=info".into()),
        )
        .init();

    let allowed_roots = paths::parse_allowed_roots();
    let no_thumb_roots = paths::parse_no_thumb_roots();
    let thumb_workers = std::env::var("HOMEDRIVE_THUMB_WORKERS")
        .ok()
        .and_then(|v| v.parse::<usize>().ok())
        .map(|n| n.clamp(1, 16))
        .unwrap_or(6);
    let auth_token = std::env::var("HOMEDRIVE_TOKEN")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .map(|s| Arc::new(s.trim().to_string()));

    let data_dir = std::env::var("HOMEDRIVE_DATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            std::env::current_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join(".spacedock")
        });

    let store = Arc::new(StateStore::load(&data_dir));
    let thumb_cache = Arc::new(data_dir.join("thumbs"));
    let temp_dir = Arc::new(data_dir.join("tmp"));

    let app_state = AppState {
        allowed_roots: Arc::new(allowed_roots.clone()),
        no_thumb_roots: Arc::new(no_thumb_roots.clone()),
        auth_token: auth_token.clone(),
        store,
        thumb_cache,
        temp_dir,
        thumb_sem: Arc::new(tokio::sync::Semaphore::new(thumb_workers)),
    };

    let dist_dir = std::env::var("HOMEDRIVE_DIST")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            let candidates = [
                PathBuf::from("frontend/dist"),
                PathBuf::from("../frontend/dist"),
                PathBuf::from("dist"),
            ];
            candidates
                .into_iter()
                .find(|p| p.join("index.html").exists())
                .unwrap_or_else(|| PathBuf::from("../frontend/dist"))
        });

    let api_json = Router::new()
        .route("/health", get(health))
        .route("/system", get(api_system))
        .route("/drives", get(api_drives))
        .route("/fs/list", get(api_fs_list))
        .route("/fs/stat", get(api_fs_stat))
        .route("/fs/metadata", get(api_fs_metadata))
        .route("/fs/hash", get(api_fs_hash))
        .route("/fs/text", get(api_fs_text))
        .route("/fs/archive/list", get(api_archive_list))
        .route("/fs/archive/extract", post(api_archive_extract))
        .route("/fs/upload", post(api_fs_upload))
        .route("/fs/mkdir", post(api_fs_mkdir))
        .route("/fs/rename", post(api_fs_rename))
        .route("/fs/copy", post(api_fs_copy))
        .route("/fs/move", post(api_fs_move))
        .route("/fs/delete", delete(api_fs_delete))
        .route("/fs/search", get(api_fs_search))
        .route("/state", get(api_get_state))
        .route("/tags", post(api_create_tag).delete(api_delete_tag))
        .route("/tags/assign", post(api_assign_tag))
        .route("/tags/entries", get(api_tagged_entries))
        .route("/pins", post(api_add_pin).delete(api_remove_pin))
        .route("/recents", post(api_add_recent))
        .route("/recents/clear", post(api_clear_recents))
        .route("/folders/color", post(api_set_folder_color))
        .route("/settings", post(api_save_settings))
        .route("/cache/stats", get(api_cache_stats))
        .route("/cache/clear", post(api_cache_clear))
        .layer(CompressionLayer::new());

    // Keep binary streaming endpoints uncompressed so Content-Length & Range seeking stay exact.
    let api = Router::new()
        .merge(api_json)
        .route("/fs/preview", get(api_fs_preview))
        .route("/fs/probe", get(api_fs_probe))
        .route("/fs/stream", get(api_fs_stream))
        .route("/fs/subtitle", get(api_fs_subtitle))
        .route("/fs/thumb", get(api_fs_thumb))
        .route("/fs/archive/entry", get(api_archive_entry))
        .route("/fs/download", get(api_fs_download))
        .layer(DefaultBodyLimit::disable());

    let index_file = dist_dir.join("index.html");
    let spa_service = ServeDir::new(&dist_dir).not_found_service(ServeFile::new(index_file));
    let spa_compressed = Router::new()
        .fallback_service(spa_service)
        .layer(middleware::from_fn(no_cache_html_middleware))
        .layer(CompressionLayer::new());

    let router = Router::new()
        .nest("/api", api)
        .fallback_service(spa_compressed)
        .layer(middleware::from_fn_with_state(
            app_state.clone(),
            auth_middleware,
        ))
        .layer(CorsLayer::permissive())
        .with_state(app_state);

    let bind_addr = std::env::var("HOMEDRIVE_BIND").unwrap_or_else(|_| "0.0.0.0:7420".into());
    let addr: SocketAddr = bind_addr.parse().expect("Invalid HOMEDRIVE_BIND address");

    println!();
    println!("  ╔══════════════════════════════════════════════════════╗");
    println!("  ║  SpaceDock Rust Server v{}                       ║", env!("CARGO_PKG_VERSION"));
    println!("  ╠══════════════════════════════════════════════════════╣");
    println!("  ║  Local :  http://127.0.0.1:{}                      ║", addr.port());
    if let Some(ip) = detect_lan_ip() {
        println!("  ║  Phone :  http://{}:{:<24} ║", ip, addr.port());
    }
    println!("  ║  Static:  {}  ", paths::display_path(&dist_dir));
    if allowed_roots.is_empty() {
        println!("  ║  Roots :  All mounted drives (set HOMEDRIVE_ROOTS)   ║");
    } else {
        println!("  ║  Roots :  {} configured allowlist root(s)            ║", allowed_roots.len());
    }
    if auth_token.is_none() {
        println!("  ║  Auth  :  OPEN on LAN (set HOMEDRIVE_TOKEN to lock)  ║");
    } else {
        println!("  ║  Auth  :  Token protection ENABLED                   ║");
    }
    println!("  ╚══════════════════════════════════════════════════════╝");
    println!();

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind port");
    axum::serve(listener, router).await.expect("Server error");
}

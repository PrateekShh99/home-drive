use crate::models::{EntryInfo, StateData};
use crate::paths::{display_path, normalize_key};
use chrono::{DateTime, Utc};
use std::collections::HashSet;
use std::fs::{self, Metadata};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::CompressionMethod;

pub fn classify_kind(ext: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    match ext {
        "jpg" | "jpeg" | "png" | "gif" | "webp" | "bmp" | "svg" | "ico" | "avif" | "heic"
        | "tiff" | "tif" => "image",
        "mp4" | "mkv" | "mov" | "avi" | "webm" | "m4v" | "wmv" | "flv" | "m2ts" => "video",
        "mp3" | "wav" | "flac" | "aac" | "ogg" | "opus" | "m4a" | "wma" => "audio",
        "pdf" => "pdf",
        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "zst" | "cbz" | "cbr" | "iso" => {
            "archive"
        }
        "rs" | "go" | "py" | "js" | "jsx" | "ts" | "tsx" | "mjs" | "cjs" | "json" | "toml"
        | "yaml" | "yml" | "xml" | "html" | "css" | "scss" | "sql" | "sh" | "ps1" | "bat"
        | "c" | "cpp" | "h" | "hpp" | "java" | "kt" | "swift" | "rb" | "php" | "vue" | "svelte"
        | "dockerfile" | "ini" | "env" => "code",
        "txt" | "md" | "mdx" | "log" | "csv" | "tsv" | "cfg" | "conf" | "gitignore"
        | "license" => "text",
        "doc" | "docx" | "odt" | "rtf" | "epub" | "mobi" | "azw3" => "document",
        "xls" | "xlsx" | "ods" => "spreadsheet",
        "ppt" | "pptx" | "odp" => "presentation",
        "exe" | "msi" | "dmg" | "appimage" | "deb" | "rpm" | "apk" | "bin" | "dll" => {
            "executable"
        }
        _ => "other",
    }
}

pub fn language_for_ext(ext: &str) -> &'static str {
    match ext {
        "rs" => "rust",
        "go" => "go",
        "py" => "python",
        "js" | "jsx" | "mjs" | "cjs" => "javascript",
        "ts" | "tsx" => "typescript",
        "json" => "json",
        "toml" => "toml",
        "yaml" | "yml" => "yaml",
        "xml" | "html" | "svg" => "markup",
        "css" | "scss" => "css",
        "md" | "mdx" => "markdown",
        "sql" => "sql",
        "sh" => "bash",
        "ps1" => "powershell",
        "c" | "h" => "c",
        "cpp" | "hpp" => "cpp",
        "java" => "java",
        "vue" => "vue",
        "svelte" => "svelte",
        _ => "plaintext",
    }
}

pub fn system_time_iso(t: io::Result<SystemTime>) -> (Option<String>, i64) {
    match t {
        Ok(st) => {
            let dt: DateTime<Utc> = st.into();
            (Some(dt.to_rfc3339()), dt.timestamp_millis())
        }
        Err(_) => (None, 0),
    }
}

pub fn is_hidden_entry(name: &str, _meta: &Metadata) -> bool {
    if name.starts_with('.') {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        const FILE_ATTRIBUTE_SYSTEM: u32 = 0x4;
        let attrs = _meta.file_attributes();
        if (attrs & FILE_ATTRIBUTE_HIDDEN) != 0 || (attrs & FILE_ATTRIBUTE_SYSTEM) != 0 {
            return true;
        }
    }
    false
}

pub fn build_entry(path: &Path, state: &StateData, count_children: bool) -> io::Result<EntryInfo> {
    let sym_meta = fs::symlink_metadata(path)?;
    let is_symlink = sym_meta.file_type().is_symlink();
    let meta = if is_symlink {
        fs::metadata(path).unwrap_or(sym_meta.clone())
    } else {
        sym_meta
    };

    let is_dir = meta.is_dir();
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| display_path(path));

    let extension = if is_dir {
        String::new()
    } else {
        path.extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default()
    };

    let (modified_at, modified_ms) = system_time_iso(meta.modified());
    let (created_at, _) = system_time_iso(meta.created());
    let kind = classify_kind(&extension, is_dir).to_string();
    let mime = if is_dir {
        "inode/directory".into()
    } else {
        mime_guess::from_path(path)
            .first_or_octet_stream()
            .essence_str()
            .to_string()
    };

    let key = normalize_key(path);
    let tags = state
        .tag_assignments
        .get(&key)
        .cloned()
        .unwrap_or_default();
    let is_pinned = state
        .pins
        .iter()
        .any(|p| normalize_key(Path::new(&p.path)) == key);

    let child_count = if is_dir && count_children {
        fs::read_dir(path).ok().map(|rd| rd.take(1000).count())
    } else {
        None
    };

    let disp = display_path(path);
    let parent = path.parent().map(display_path).unwrap_or_default();

    Ok(EntryInfo {
        name: name.clone(),
        path: disp,
        parent,
        extension,
        is_dir,
        is_symlink,
        is_hidden: is_hidden_entry(&name, &meta),
        size_bytes: if is_dir { 0 } else { meta.len() },
        child_count,
        modified_at,
        created_at,
        modified_ms,
        mime,
        kind,
        tags,
        is_pinned,
        readonly: meta.permissions().readonly(),
    })
}

pub fn sort_entries(entries: &mut [EntryInfo], sort: &str, dir: &str) {
    let asc = dir != "desc";
    entries.sort_by(|a, b| {
        // Folders always first for Explorer feel
        if a.is_dir != b.is_dir {
            return b.is_dir.cmp(&a.is_dir);
        }
        let ord = match sort {
            "size" => a.size_bytes.cmp(&b.size_bytes),
            "modified" => a.modified_ms.cmp(&b.modified_ms),
            "kind" => a.kind.cmp(&b.kind).then_with(|| a.extension.cmp(&b.extension)),
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        };
        if asc {
            ord.then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        } else {
            ord.reverse()
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        }
    });
}

pub fn search_files(
    root: &Path,
    query: &str,
    kind_filter: Option<&str>,
    include_hidden: bool,
    limit: usize,
    state: &StateData,
    max_millis: u64,
    skip_roots: &[PathBuf],
) -> (Vec<EntryInfo>, usize, bool) {
    let q = query.trim().to_lowercase();
    let start = Instant::now();
    let mut results = Vec::new();
    let mut scanned = 0usize;
    let mut truncated = false;
    let root_key = normalize_key(root);
    let skip_keys: HashSet<String> = skip_roots
        .iter()
        .map(|p| normalize_key(p))
        .filter(|k| k != &root_key)
        .collect();
    let is_media_scan = matches!(
        kind_filter,
        Some("media") | Some("image") | Some("video") | Some("audio") | Some("ebook")
    );

    for entry in WalkDir::new(root)
        .follow_links(false)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| {
            if e.depth() == 0 {
                return true;
            }
            if !skip_keys.is_empty() && skip_keys.contains(&normalize_key(e.path())) {
                return false;
            }
            let name = e.file_name().to_string_lossy();
            if matches!(
                name.as_ref(),
                "$RECYCLE.BIN"
                    | "System Volume Information"
                    | "node_modules"
                    | ".git"
                    | "target"
                    | ".spacedock"
                    | "__pycache__"
            ) {
                return false;
            }
            if is_media_scan && matches!(name.as_ref(), "Docker" | "AppData" | "thumbs" | "spacedock") {
                return false;
            }
            if !include_hidden && name.starts_with('.') {
                return false;
            }
            true
        })
        .flatten()
    {
        if entry.depth() == 0 {
            continue;
        }
        scanned += 1;
        if scanned > 60_000 || start.elapsed().as_millis() as u64 > max_millis {
            truncated = true;
            break;
        }

        let name = entry.file_name().to_string_lossy().to_lowercase();
        if !q.is_empty() && !name.contains(&q) {
            continue;
        }

        let Ok(info) = build_entry(entry.path(), state, false) else {
            continue;
        };

        if let Some(kf) = kind_filter {
            match kf {
                "all" | "" => {}
                "large" => {
                    if info.is_dir || info.size_bytes < 50 * 1024 * 1024 {
                        continue;
                    }
                }
                "media" => {
                    if !matches!(info.kind.as_str(), "image" | "video" | "audio") {
                        continue;
                    }
                }
                "ebook" => {
                    let ext_l = info.extension.to_lowercase();
                    if !matches!(ext_l.as_str(), "epub" | "cbz" | "pdf" | "mobi" | "azw3" | "cbr") {
                        continue;
                    }
                }
                other => {
                    if info.kind != other {
                        continue;
                    }
                }
            }
        }

        results.push(info);
        // For media/ebook/large browsing, keep scanning until budget so we return the truly newest/largest
        // instead of stopping at the first N items in an early folder.
        let keep_scanning = matches!(
            kind_filter,
            Some("media") | Some("image") | Some("video") | Some("audio") | Some("large") | Some("ebook")
        ) && q.is_empty();
        if keep_scanning {
            if results.len() >= limit * 4 {
                if matches!(kind_filter, Some("large")) {
                    results.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
                } else {
                    results.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
                }
                results.truncate(limit);
                truncated = true;
            }
        } else if results.len() >= limit {
            truncated = true;
            break;
        }
    }

    if matches!(kind_filter, Some("large")) {
        results.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        results.truncate(limit);
    } else if matches!(
        kind_filter,
        Some("media") | Some("image") | Some("video") | Some("audio") | Some("ebook")
    ) {
        results.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));
        results.truncate(limit);
    }

    (results, scanned, truncated)
}

pub fn unique_destination(dir: &Path, file_name: &str) -> PathBuf {
    let target = dir.join(file_name);
    if !target.exists() {
        return target;
    }
    let p = Path::new(file_name);
    let stem = p
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| file_name.to_string());
    let ext = p
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    for i in 1..10_000 {
        let candidate = dir.join(format!("{stem} ({i}){ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{stem}-{}{ext}", uuid::Uuid::new_v4()))
}

pub fn sanitize_filename(name: &str) -> Option<String> {
    let clean = name.trim();
    if clean.is_empty() || clean == "." || clean == ".." {
        return None;
    }
    if clean.contains('/') || clean.contains('\\') || clean.contains('\0') {
        return None;
    }
    #[cfg(windows)]
    {
        if clean
            .chars()
            .any(|c| matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*'))
        {
            return None;
        }
    }
    Some(clean.to_string())
}

pub fn copy_recursive(src: &Path, dst: &Path) -> io::Result<()> {
    if src.is_dir() {
        fs::create_dir_all(dst)?;
        for entry in fs::read_dir(src)? {
            let entry = entry?;
            let child_dst = dst.join(entry.file_name());
            copy_recursive(&entry.path(), &child_dst)?;
        }
    } else {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(src, dst)?;
    }
    Ok(())
}

pub fn move_path(src: &Path, dst: &Path) -> io::Result<()> {
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }
    // Cross-device fallback: copy then remove
    copy_recursive(src, dst)?;
    if src.is_dir() {
        fs::remove_dir_all(src)?;
    } else {
        fs::remove_file(src)?;
    }
    Ok(())
}

pub fn compute_blake3(path: &Path) -> io::Result<(String, u64)> {
    let mut file = fs::File::open(path)?;
    let mut hasher = blake3::Hasher::new();
    let mut buf = vec![0u8; 256 * 1024];
    let mut total = 0u64;
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        total += n as u64;
        hasher.update(&buf[..n]);
    }
    Ok((hasher.finalize().to_hex().to_string(), total))
}

pub fn build_zip_file(folder: &Path, out_path: &Path) -> io::Result<()> {
    let file = fs::File::create(out_path)?;
    let mut zip = zip::ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let mut visited_files = 0usize;
    let mut seen = HashSet::new();
    let mut buf = vec![0u8; 64 * 1024];

    for entry in WalkDir::new(folder).follow_links(false).into_iter().flatten() {
        let path = entry.path();
        if path == folder {
            continue;
        }
        let Ok(rel) = path.strip_prefix(folder) else {
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        if !seen.insert(rel_str.clone()) {
            continue;
        }
        if path.is_dir() {
            let _ = zip.add_directory(format!("{rel_str}/"), options);
        } else if path.is_file() {
            visited_files += 1;
            if visited_files > 10_000 {
                break;
            }
            zip.start_file(&rel_str, options)?;
            let mut f = fs::File::open(path)?;
            loop {
                let n = f.read(&mut buf)?;
                if n == 0 {
                    break;
                }
                zip.write_all(&buf[..n])?;
            }
        }
    }
    zip.finish()?;
    Ok(())
}

fn write_thumbnail_atomic(
    img: image::DynamicImage,
    cache_dir: &Path,
    stem: &str,
    width: u32,
) -> io::Result<(PathBuf, &'static str)> {
    let w = width.clamp(96, 640);
    let thumb = img.thumbnail(w, w);
    let has_alpha = matches!(
        thumb.color(),
        image::ColorType::La8
            | image::ColorType::Rgba8
            | image::ColorType::La16
            | image::ColorType::Rgba16
            | image::ColorType::Rgba32F
    );

    let (ext, fmt, mime) = if has_alpha {
        ("png", image::ImageFormat::Png, "image/png")
    } else {
        ("jpg", image::ImageFormat::Jpeg, "image/jpeg")
    };

    let out_path = cache_dir.join(format!("{stem}.{ext}"));
    let tmp_path = cache_dir.join(format!("{stem}.{}.tmp", uuid::Uuid::new_v4()));
    {
        let f = fs::File::create(&tmp_path)?;
        let mut writer = io::BufWriter::new(f);
        let to_save = if has_alpha {
            thumb
        } else {
            image::DynamicImage::ImageRgb8(thumb.to_rgb8())
        };
        to_save
            .write_to(&mut writer, fmt)
            .map_err(|e| io::Error::new(io::ErrorKind::Other, e))?;
        writer.flush()?;
    }
    if fs::rename(&tmp_path, &out_path).is_err() {
        let _ = fs::remove_file(&tmp_path);
        if !out_path.exists() {
            return Err(io::Error::new(io::ErrorKind::Other, "Failed to save thumbnail"));
        }
    }
    Ok((out_path, mime))
}

fn find_cached_thumb(cache_dir: &Path, stem: &str) -> Option<(PathBuf, &'static str)> {
    let jpg = cache_dir.join(format!("{stem}.jpg"));
    if jpg.exists() {
        return Some((jpg, "image/jpeg"));
    }
    let png = cache_dir.join(format!("{stem}.png"));
    if png.exists() {
        return Some((png, "image/png"));
    }
    None
}

fn decode_image_with_orientation(bytes_or_path: ImageSource<'_>) -> io::Result<image::DynamicImage> {
    use image::ImageDecoder;
    match bytes_or_path {
        ImageSource::Path(src) => {
            let mut decoder = image::ImageReader::open(src)
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?
                .with_guessed_format()
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?
                .into_decoder()
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
            let orientation = decoder.orientation().ok();
            let mut img = image::DynamicImage::from_decoder(decoder)
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
            if let Some(o) = orientation {
                img.apply_orientation(o);
            }
            Ok(img)
        }
        ImageSource::Bytes(buf) => {
            let mut decoder = image::ImageReader::new(io::Cursor::new(buf))
                .with_guessed_format()
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?
                .into_decoder()
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
            let orientation = decoder.orientation().ok();
            let mut img = image::DynamicImage::from_decoder(decoder)
                .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
            if let Some(o) = orientation {
                img.apply_orientation(o);
            }
            Ok(img)
        }
    }
}

enum ImageSource<'a> {
    Path(&'a Path),
    Bytes(&'a [u8]),
}

fn generate_ffmpeg_thumbnail(
    src: &Path,
    cache_dir: &Path,
    stem: &str,
    width: u32,
    is_video: bool,
    file_size: u64,
) -> io::Result<(PathBuf, &'static str)> {
    use std::process::{Command, Stdio};

    let w = width.clamp(96, 640);
    let out_path = cache_dir.join(format!("{stem}.jpg"));
    let tmp_path = cache_dir.join(format!("{stem}.{}.tmp.jpg", uuid::Uuid::new_v4()));

    // For large videos (movies/shows), jump past dark studio intros first
    let seek_candidates: &[&str] = if is_video {
        if file_size > 150 * 1024 * 1024 {
            &["180", "30", "2", "0"]
        } else if file_size > 10 * 1024 * 1024 {
            &["15", "2", "0"]
        } else {
            &["1", "0"]
        }
    } else {
        &["0"]
    };

    for ss in seek_candidates {
        let mut cmd = Command::new("ffmpeg");
        cmd.arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-y");
        if is_video && *ss != "0" {
            cmd.arg("-ss").arg(ss);
        }
        cmd.arg("-i")
            .arg(src)
            .arg("-frames:v")
            .arg("1")
            .arg("-vf")
            .arg(format!("scale='min({w},iw)':-2"))
            .arg("-q:v")
            .arg("4")
            .arg(&tmp_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        if let Ok(status) = cmd.status() {
            if status.success() {
                if let Ok(m) = fs::metadata(&tmp_path) {
                    if m.len() > 256 {
                        if fs::rename(&tmp_path, &out_path).is_ok() {
                            return Ok((out_path, "image/jpeg"));
                        }
                        let _ = fs::remove_file(&tmp_path);
                        if out_path.exists() {
                            return Ok((out_path, "image/jpeg"));
                        }
                    }
                }
            }
        }
        let _ = fs::remove_file(&tmp_path);
    }

    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "ffmpeg could not generate thumbnail",
    ))
}

fn generate_zip_cover_thumbnail(
    src: &Path,
    cache_dir: &Path,
    stem: &str,
    width: u32,
    prefer_cover: bool,
) -> io::Result<(PathBuf, &'static str)> {
    let f = fs::File::open(src)?;
    let mut archive = zip::ZipArchive::new(f)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;

    let mut candidates: Vec<(i32, String)> = Vec::new();
    for i in 0..archive.len().min(600) {
        let Ok(file) = archive.by_index(i) else {
            continue;
        };
        if file.is_dir() || file.size() == 0 || file.size() > 15 * 1024 * 1024 {
            continue;
        }
        let name = file.name().to_string();
        if name.starts_with("__MACOSX/") {
            continue;
        }
        let lower = name.to_lowercase();
        let is_img = lower.ends_with(".jpg")
            || lower.ends_with(".jpeg")
            || lower.ends_with(".png")
            || lower.ends_with(".webp")
            || lower.ends_with(".gif");
        if !is_img {
            continue;
        }
        let priority = if prefer_cover && lower.contains("cover") {
            0
        } else {
            1
        };
        candidates.push((priority, name));
    }

    candidates.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let Some((_, entry_name)) = candidates.first() else {
        return Err(io::Error::new(io::ErrorKind::NotFound, "No cover image"));
    };

    let mut entry = archive
        .by_name(entry_name)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let mut buf = Vec::with_capacity(entry.size().min(4 * 1024 * 1024) as usize);
    entry.read_to_end(&mut buf)?;

    let img = decode_image_with_orientation(ImageSource::Bytes(&buf))?;
    write_thumbnail_atomic(img, cache_dir, stem, width)
}

pub fn is_browser_safe_image(ext: &str) -> bool {
    matches!(
        ext,
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "svg" | "ico" | "bmp" | "avif"
    )
}

pub fn get_or_create_thumbnail(
    src: &Path,
    cache_dir: &Path,
    width: u32,
) -> io::Result<(PathBuf, &'static str)> {
    let meta = fs::metadata(src)?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|m| m.duration_since(SystemTime::UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let ext = src
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let kind = classify_kind(&ext, false);

    // Bucket width to avoid duplicate cache files for near-identical sizes
    let bucket = if width <= 128 {
        128
    } else if width <= 280 {
        260
    } else if width <= 420 {
        400
    } else {
        560
    };

    let key = format!("v2|{}|{}|{}|{}", normalize_key(src), meta.len(), modified, bucket);
    let hash = blake3::hash(key.as_bytes()).to_hex();
    let stem = &hash[..24];
    fs::create_dir_all(cache_dir)?;

    if let Some(cached) = find_cached_thumb(cache_dir, stem) {
        return Ok(cached);
    }

    match kind {
        "image" => {
            if let Ok(img) = decode_image_with_orientation(ImageSource::Path(src)) {
                return write_thumbnail_atomic(img, cache_dir, stem, bucket);
            }
            // Fallback to ffmpeg for HEIC/HEIF/AVIF/RAW or unusual image variants
            generate_ffmpeg_thumbnail(src, cache_dir, stem, bucket, false, meta.len())
        }
        "video" => generate_ffmpeg_thumbnail(src, cache_dir, stem, bucket, true, meta.len()),
        "audio" => generate_ffmpeg_thumbnail(src, cache_dir, stem, bucket, false, meta.len()),
        _ if ext == "cbz" => generate_zip_cover_thumbnail(src, cache_dir, stem, bucket, false),
        _ if ext == "epub" => generate_zip_cover_thumbnail(src, cache_dir, stem, bucket, true),
        _ => Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "No thumbnail generator for this file type",
        )),
    }
}

pub fn list_archive_entries(src: &Path) -> io::Result<crate::models::ArchiveListResponse> {
    let f = fs::File::open(src)?;
    let mut archive = zip::ZipArchive::new(f)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let total_count = archive.len();
    let max_list = 500usize;
    let mut total_uncompressed_bytes = 0u64;
    let mut entries = Vec::with_capacity(total_count.min(max_list));

    for i in 0..total_count {
        let Ok(file) = archive.by_index(i) else {
            continue;
        };
        let name = file.name().to_string();
        if name.starts_with("__MACOSX/") {
            continue;
        }
        let size_bytes = file.size();
        let is_dir = file.is_dir();
        if !is_dir {
            total_uncompressed_bytes = total_uncompressed_bytes.saturating_add(size_bytes);
        }
        let lower = name.to_lowercase();
        let is_image = !is_dir
            && (lower.ends_with(".jpg")
                || lower.ends_with(".jpeg")
                || lower.ends_with(".png")
                || lower.ends_with(".webp")
                || lower.ends_with(".gif"));
        if entries.len() < max_list {
            entries.push(crate::models::ArchiveEntry {
                index: i,
                name,
                size_bytes,
                is_dir,
                is_image,
            });
        }
    }

    Ok(crate::models::ArchiveListResponse {
        path: display_path(src),
        total_count,
        total_uncompressed_bytes,
        truncated: total_count > max_list,
        entries,
    })
}

pub fn read_archive_entry_bytes(src: &Path, index: usize) -> io::Result<(Vec<u8>, &'static str)> {
    let f = fs::File::open(src)?;
    let mut archive = zip::ZipArchive::new(f)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let mut entry = archive
        .by_index(index)
        .map_err(|e| io::Error::new(io::ErrorKind::NotFound, e))?;
    if entry.is_dir() || entry.size() > 30 * 1024 * 1024 {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "Entry not readable"));
    }
    let lower = entry.name().to_lowercase();
    let mime = if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else {
        "application/octet-stream"
    };
    let mut buf = Vec::with_capacity(entry.size().min(8 * 1024 * 1024) as usize);
    entry.read_to_end(&mut buf)?;
    Ok((buf, mime))
}

/// Extracts a `.zip`/`.cbz` safely into a sibling folder with zip-slip protection.
pub fn extract_zip_safe(src: &Path) -> io::Result<(PathBuf, usize)> {
    let parent = src
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "No parent directory"))?;
    let stem = src
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "extracted".into());
    let dest_root = unique_destination(parent, &stem);
    fs::create_dir_all(&dest_root)?;

    let f = fs::File::open(src)?;
    let mut archive = zip::ZipArchive::new(f)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    let mut extracted = 0usize;

    for i in 0..archive.len().min(5000) {
        let Ok(mut file) = archive.by_index(i) else {
            continue;
        };
        let Some(rel_path) = file.enclosed_name() else {
            // Skip any zip-slip traversal path
            continue;
        };
        if rel_path.to_string_lossy().starts_with("__MACOSX") {
            continue;
        }
        let out_path = dest_root.join(rel_path);
        if file.is_dir() {
            let _ = fs::create_dir_all(&out_path);
        } else {
            if let Some(p) = out_path.parent() {
                fs::create_dir_all(p)?;
            }
            let mut out_file = fs::File::create(&out_path)?;
            io::copy(&mut file, &mut out_file)?;
            extracted += 1;
        }
    }

    Ok((dest_root, extracted))
}

use serde::Serialize;
use serde_json::Value;
use std::fs::{self, File};
use std::io::{BufReader, Read};
use std::path::Path;
use std::process::Stdio;

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RichMetadata {
    /// "ebook" | "video" | "audio" | "image" | "archive" | "code" | "folder" | "none"
    pub category: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub publisher: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub year: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub language: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub genre: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub series: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub isbn: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pages: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chapters: Option<u32>,

    // Video / Audio
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_seconds: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_codec: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_codec: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_channels: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_track_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtitle_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fps: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bit_rate: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_rate: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artist: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub track: Option<String>,

    // Image / EXIF
    #[serde(skip_serializing_if = "Option::is_none")]
    pub camera: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lens: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub iso: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aperture: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shutter_speed: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub focal_length: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub date_taken: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gps: Option<String>,

    // Archive / Code
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uncompressed_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word_count: Option<usize>,

    // Folder
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_bytes: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub truncated: Option<bool>,
}

fn non_empty(s: Option<String>) -> Option<String> {
    s.map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn extract_year(raw: &str) -> Option<String> {
    let bytes = raw.as_bytes();
    for i in 0..bytes.len().saturating_sub(3) {
        if bytes[i..i + 4].iter().all(|b| b.is_ascii_digit()) {
            let y = &raw[i..i + 4];
            if let Ok(n) = y.parse::<u32>() {
                if (1800..=2199).contains(&n) {
                    return Some(y.to_string());
                }
            }
        }
    }
    None
}

fn strip_html(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                if !out.ends_with(' ') && !out.ends_with('\n') {
                    out.push(' ');
                }
            }
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    let decoded = out
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
        .replace("&#160;", " ");
    let collapsed: Vec<&str> = decoded.split_whitespace().collect();
    collapsed.join(" ")
}

/// Lightweight case-insensitive XML element extractor (supports attributes like `<dc:creator opf:role="aut">...</dc:creator>`).
fn xml_tag_text(xml: &str, tag: &str) -> Option<String> {
    let lower = xml.to_lowercase();
    let needle = format!("<{}", tag.to_lowercase());
    let mut search_from = 0;
    while let Some(rel) = lower[search_from..].find(&needle) {
        let start = search_from + rel;
        let after_name = start + needle.len();
        let next_ch = xml.as_bytes().get(after_name).copied().unwrap_or(b' ');
        if !matches!(next_ch, b'>' | b' ' | b'\t' | b'\r' | b'\n' | b'/') {
            search_from = after_name;
            continue;
        }
        let Some(open_end_rel) = xml[after_name..].find('>') else {
            return None;
        };
        let open_end = after_name + open_end_rel;
        if xml.as_bytes().get(open_end.saturating_sub(1)) == Some(&b'/') {
            search_from = open_end + 1;
            continue;
        }
        let close_needle = format!("</{}", tag.to_lowercase());
        let Some(close_rel) = lower[open_end + 1..].find(&close_needle) else {
            return None;
        };
        let raw = &xml[open_end + 1..open_end + 1 + close_rel];
        let cleaned = strip_html(raw);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
        search_from = open_end + 1 + close_rel;
    }
    None
}

fn xml_meta_content(xml: &str, name_attr: &str) -> Option<String> {
    let lower = xml.to_ascii_lowercase();
    let target = name_attr.to_ascii_lowercase();
    let mut from = 0;
    while let Some(rel) = lower[from..].find("<meta") {
        let start = from + rel + 5;
        let end = lower[start..].find('>').map(|e| start + e).unwrap_or(lower.len());
        let tag_lower = &lower[start..end];
        let tag_orig = &xml[start..end];
        if tag_lower.contains(&format!("name=\"{target}\""))
            || tag_lower.contains(&format!("name='{target}'"))
        {
            if let Some(pos) = tag_lower.find("content=") {
                let rest = &tag_orig[pos + 8..];
                let quote = rest.chars().next()?;
                if quote == '"' || quote == '\'' {
                    let val = rest[1..].split(quote).next()?;
                    if !val.trim().is_empty() {
                        return Some(val.trim().to_string());
                    }
                }
            }
        }
        from = end;
    }
    None
}

fn extract_epub(path: &Path) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "ebook".into(),
        ..Default::default()
    };
    let Ok(f) = File::open(path) else { return meta };
    let Ok(mut archive) = zip::ZipArchive::new(f) else { return meta };

    // Locate OPF via META-INF/container.xml, fallback to first .opf entry
    let mut opf_name: Option<String> = None;
    if let Ok(mut container) = archive.by_name("META-INF/container.xml") {
        let mut s = String::new();
        if container.read_to_string(&mut s).is_ok() {
            if let Some(pos) = s.find("full-path=") {
                let rest = &s[pos + 10..];
                if let Some(q) = rest.chars().next() {
                    if q == '"' || q == '\'' {
                        opf_name = rest[1..].split(q).next().map(|v| v.to_string());
                    }
                }
            }
        }
    }

    if opf_name.is_none() {
        for i in 0..archive.len() {
            if let Ok(e) = archive.by_index(i) {
                if e.name().to_lowercase().ends_with(".opf") {
                    opf_name = Some(e.name().to_string());
                    break;
                }
            }
        }
    }

    // Count chapters & estimate page count from XHTML/HTML word size (approx 280 words / ~1800 chars text per page)
    let mut html_count = 0u32;
    let mut est_text_bytes = 0u64;
    for i in 0..archive.len().min(2000) {
        if let Ok(e) = archive.by_index(i) {
            let n = e.name().to_lowercase();
            if n.ends_with(".xhtml") || n.ends_with(".html") || n.ends_with(".htm") {
                if !n.contains("nav.") && !n.contains("toc.") {
                    html_count += 1;
                    // HTML markup roughly 2x visible text -> ~3600 bytes HTML ~ 1 paperback page
                    est_text_bytes += e.size();
                }
            }
        }
    }
    if html_count > 0 {
        meta.chapters = Some(html_count);
        let est_pages = ((est_text_bytes as f64) / 3600.0).round() as u32;
        if est_pages >= 5 {
            meta.pages = Some(est_pages);
        }
    }

    if let Some(opf_path) = opf_name {
        if let Ok(mut opf_file) = archive.by_name(&opf_path) {
            let mut xml = String::new();
            if opf_file.read_to_string(&mut xml).is_ok() {
                meta.title = xml_tag_text(&xml, "dc:title");
                meta.author = xml_tag_text(&xml, "dc:creator");
                meta.description = xml_tag_text(&xml, "dc:description").map(|d| {
                    if d.len() > 600 {
                        format!("{}…", d.chars().take(600).collect::<String>())
                    } else {
                        d
                    }
                });
                meta.publisher = xml_tag_text(&xml, "dc:publisher");
                meta.language = xml_tag_text(&xml, "dc:language").map(|l| l.to_uppercase());
                meta.year = xml_tag_text(&xml, "dc:date").and_then(|d| extract_year(&d));
                meta.genre = xml_tag_text(&xml, "dc:subject");

                // Look for ISBN inside dc:identifier
                let lower = xml.to_lowercase();
                if let Some(id_text) = xml_tag_text(&xml, "dc:identifier") {
                    if id_text.to_lowercase().contains("isbn")
                        || lower.contains("scheme=\"isbn\"")
                        || (id_text.len() >= 10 && id_text.chars().all(|c| c.is_ascii_digit() || c == '-' || c == 'X'))
                    {
                        meta.isbn = Some(id_text.replace("urn:isbn:", "").replace("ISBN:", "").trim().to_string());
                    }
                }

                // Calibre series metadata
                if let Some(series) = xml_meta_content(&xml, "calibre:series") {
                    let idx = xml_meta_content(&xml, "calibre:series_index")
                        .map(|n| n.strip_suffix(".0").unwrap_or(&n).to_string());
                    meta.series = Some(match idx {
                        Some(n) if !n.is_empty() => format!("{series} #{n}"),
                        _ => series,
                    });
                }
            }
        }
    }

    meta
}

fn extract_cbz(path: &Path) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "ebook".into(),
        ..Default::default()
    };
    let Ok(f) = File::open(path) else { return meta };
    let Ok(mut archive) = zip::ZipArchive::new(f) else { return meta };

    let mut pages = 0u32;
    let mut comic_xml: Option<String> = None;

    for i in 0..archive.len().min(5000) {
        let Ok(mut e) = archive.by_index(i) else { continue };
        let name = e.name().to_lowercase();
        if name.starts_with("__macosx/") || e.is_dir() {
            continue;
        }
        if name.ends_with(".jpg")
            || name.ends_with(".jpeg")
            || name.ends_with(".png")
            || name.ends_with(".webp")
            || name.ends_with(".gif")
        {
            pages += 1;
        } else if name.ends_with("comicinfo.xml") && e.size() < 256 * 1024 {
            let mut s = String::new();
            if e.read_to_string(&mut s).is_ok() {
                comic_xml = Some(s);
            }
        }
    }
    if pages > 0 {
        meta.pages = Some(pages);
    }
    if let Some(xml) = comic_xml {
        meta.title = xml_tag_text(&xml, "Title");
        meta.author = xml_tag_text(&xml, "Writer").or_else(|| xml_tag_text(&xml, "Penciller"));
        meta.publisher = xml_tag_text(&xml, "Publisher");
        meta.description = xml_tag_text(&xml, "Summary");
        meta.genre = xml_tag_text(&xml, "Genre");
        meta.year = xml_tag_text(&xml, "Year");
        if let Some(series) = xml_tag_text(&xml, "Series") {
            let num = xml_tag_text(&xml, "Number");
            meta.series = Some(match num {
                Some(n) => format!("{series} #{n}"),
                None => series,
            });
        }
    }
    meta
}

fn extract_pdf(path: &Path) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "ebook".into(),
        ..Default::default()
    };
    let Ok(mut f) = File::open(path) else { return meta };
    let Ok(file_meta) = f.metadata() else { return meta };
    // Cap scan to 24 MB so huge scanned PDFs stay instant
    let read_cap = file_meta.len().min(24 * 1024 * 1024) as usize;
    let mut buf = vec![0u8; read_cap];
    let n = f.read(&mut buf).unwrap_or(0);
    let data = String::from_utf8_lossy(&buf[..n]);

    // Count `/Type /Page` (excluding `/Type /Pages`)
    let mut pages = 0u32;
    let bytes = data.as_bytes();
    let needle = b"/Type";
    let mut i = 0;
    while i + 12 < bytes.len() {
        if &bytes[i..i + 5] == needle {
            let tail = &data[i + 5..(i + 20).min(data.len())];
            let trimmed = tail.trim_start();
            if let Some(after) = trimmed.strip_prefix("/Page") {
                let c = after.chars().next().unwrap_or(' ');
                if c != 's' && !c.is_ascii_alphanumeric() {
                    pages += 1;
                }
            }
            i += 5;
        } else {
            i += 1;
        }
    }
    if pages > 0 {
        meta.pages = Some(pages);
    }

    // Extract common PDF Info dict strings like `/Title (My Book)`
    let extract_pdf_field = |field: &str| -> Option<String> {
        let key = format!("/{field}");
        let pos = data.find(&key)?;
        let rest = data[pos + key.len()..].trim_start();
        if let Some(inner) = rest.strip_prefix('(') {
            let mut out = String::new();
            let mut escaped = false;
            for ch in inner.chars() {
                if escaped {
                    out.push(ch);
                    escaped = false;
                } else if ch == '\\' {
                    escaped = true;
                } else if ch == ')' {
                    break;
                } else {
                    out.push(ch);
                }
                if out.len() > 400 {
                    break;
                }
            }
            let cleaned = out.trim().to_string();
            if !cleaned.is_empty() && !cleaned.starts_with('\u{feff}') {
                return Some(cleaned);
            }
        }
        None
    };

    meta.title = extract_pdf_field("Title");
    meta.author = extract_pdf_field("Author");
    meta.description = extract_pdf_field("Subject");
    meta.publisher = extract_pdf_field("Creator")
        .filter(|p| !p.starts_with("Mozilla/") && !p.contains("AppleWebKit"));
    if let Some(cd) = extract_pdf_field("CreationDate") {
        meta.year = extract_year(&cd);
    }
    meta
}

fn extract_ffprobe_media(path: &Path, category: &str) -> RichMetadata {
    let mut meta = RichMetadata {
        category: category.into(),
        ..Default::default()
    };

    let Ok(output) = std::process::Command::new("ffprobe")
        .arg("-v")
        .arg("quiet")
        .arg("-print_format")
        .arg("json")
        .arg("-show_format")
        .arg("-show_streams")
        .arg(path)
        .stdin(Stdio::null())
        .output()
    else {
        return meta;
    };
    if !output.status.success() {
        return meta;
    }
    let Ok(json): Result<Value, _> = serde_json::from_slice(&output.stdout) else {
        return meta;
    };

    meta.duration_seconds = json
        .pointer("/format/duration")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok());
    meta.bit_rate = json
        .pointer("/format/bit_rate")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok());

    let fmt_tag = |k: &str| -> Option<String> {
        let tags = json.pointer("/format/tags")?;
        tags.get(k)
            .or_else(|| tags.get(&k.to_uppercase()))
            .or_else(|| tags.get(&format!("{}{}", k[..1].to_uppercase(), &k[1..])))
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };

    meta.title = fmt_tag("title");
    meta.artist = fmt_tag("artist").or_else(|| fmt_tag("album_artist"));
    meta.album = fmt_tag("album");
    meta.genre = fmt_tag("genre");
    meta.track = fmt_tag("track");
    meta.description = fmt_tag("description")
        .or_else(|| fmt_tag("comment"))
        .or_else(|| fmt_tag("synopsis"));
    meta.year = fmt_tag("date")
        .or_else(|| fmt_tag("year"))
        .and_then(|d| extract_year(&d));
    meta.author = fmt_tag("director").or_else(|| meta.artist.clone());

    let mut audio_count = 0usize;
    let mut sub_count = 0usize;

    if let Some(streams) = json.get("streams").and_then(|v| v.as_array()) {
        for s in streams {
            let ct = s.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            let codec = s
                .get("codec_name")
                .and_then(|v| v.as_str())
                .map(|c| c.to_uppercase());
            match ct {
                "video" if meta.video_codec.is_none() => {
                    let attached = s
                        .pointer("/disposition/attached_pic")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0);
                    if attached == 0 {
                        meta.video_codec = codec;
                        meta.width = s.get("width").and_then(|v| v.as_u64()).map(|n| n as u32);
                        meta.height = s.get("height").and_then(|v| v.as_u64()).map(|n| n as u32);
                        if let Some(rfr) = s.get("avg_frame_rate").and_then(|v| v.as_str()) {
                            if let Some((num_s, den_s)) = rfr.split_once('/') {
                                if let (Ok(num), Ok(den)) = (num_s.parse::<f64>(), den_s.parse::<f64>()) {
                                    if den > 0.0 && num > 0.0 {
                                        let fps = num / den;
                                        meta.fps = Some(if (fps.round() - fps).abs() < 0.05 {
                                            format!("{:.0} fps", fps.round())
                                        } else {
                                            format!("{fps:.2} fps")
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
                "audio" => {
                    if audio_count == 0 {
                        meta.audio_codec = codec;
                        meta.audio_channels =
                            s.get("channels").and_then(|v| v.as_u64()).map(|n| n as u32);
                        meta.sample_rate = s
                            .get("sample_rate")
                            .and_then(|v| v.as_str())
                            .and_then(|r| r.parse::<u32>().ok());
                    }
                    audio_count += 1;
                }
                "subtitle" => sub_count += 1,
                _ => {}
            }
        }
    }

    if audio_count > 0 {
        meta.audio_track_count = Some(audio_count);
    }
    if sub_count > 0 {
        meta.subtitle_count = Some(sub_count);
    }

    meta
}

fn extract_image(path: &Path) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "image".into(),
        ..Default::default()
    };

    if let Ok((w, h)) = image::image_dimensions(path) {
        meta.width = Some(w);
        meta.height = Some(h);
    }

    let Ok(f) = File::open(path) else { return meta };
    let mut reader = BufReader::new(f);
    let Ok(exif) = exif::Reader::new().read_from_container(&mut reader) else {
        return meta;
    };

    let get_str = |tag: exif::Tag| -> Option<String> {
        exif.get_field(tag, exif::In::PRIMARY)
            .map(|f| f.display_value().with_unit(&exif).to_string())
            .map(|s| s.trim_matches('"').trim().to_string())
            .filter(|s| !s.is_empty())
    };

    let make = get_str(exif::Tag::Make);
    let model = get_str(exif::Tag::Model);
    meta.camera = match (make, model) {
        (Some(mk), Some(md)) => {
            if md.to_lowercase().starts_with(&mk.to_lowercase()) {
                Some(md)
            } else {
                Some(format!("{mk} {md}"))
            }
        }
        (None, Some(md)) => Some(md),
        (Some(mk), None) => Some(mk),
        _ => None,
    };

    meta.lens = non_empty(get_str(exif::Tag::LensModel));
    meta.iso = get_str(exif::Tag::PhotographicSensitivity).map(|s| format!("ISO {s}"));
    meta.aperture = get_str(exif::Tag::FNumber).map(|s| s.replace("f/", "ƒ/"));
    meta.shutter_speed = non_empty(get_str(exif::Tag::ExposureTime));
    meta.focal_length = non_empty(get_str(exif::Tag::FocalLength));
    meta.date_taken = non_empty(get_str(exif::Tag::DateTimeOriginal));

    // Simple GPS decimal degrees if present
    let gps_coord = |tag: exif::Tag, ref_tag: exif::Tag| -> Option<f64> {
        let field = exif.get_field(tag, exif::In::PRIMARY)?;
        let ref_field = exif.get_field(ref_tag, exif::In::PRIMARY)?;
        if let exif::Value::Rational(vals) = &field.value {
            if vals.len() >= 3 {
                let d = vals[0].to_f64();
                let m = vals[1].to_f64();
                let s = vals[2].to_f64();
                let mut dec = d + m / 60.0 + s / 3600.0;
                let r = ref_field.display_value().to_string();
                if r.contains('S') || r.contains('W') {
                    dec = -dec;
                }
                return Some(dec);
            }
        }
        None
    };

    if let (Some(lat), Some(lon)) = (
        gps_coord(exif::Tag::GPSLatitude, exif::Tag::GPSLatitudeRef),
        gps_coord(exif::Tag::GPSLongitude, exif::Tag::GPSLongitudeRef),
    ) {
        meta.gps = Some(format!("{lat:.5}, {lon:.5}"));
    }

    meta
}

fn extract_archive(path: &Path) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "archive".into(),
        ..Default::default()
    };
    let Ok(f) = File::open(path) else { return meta };
    let Ok(mut archive) = zip::ZipArchive::new(f) else { return meta };
    let mut total_uncompressed = 0u64;
    let count = archive.len();
    for i in 0..count.min(5000) {
        if let Ok(e) = archive.by_index(i) {
            total_uncompressed += e.size();
        }
    }
    meta.item_count = Some(count);
    meta.uncompressed_bytes = Some(total_uncompressed);
    meta
}

fn extract_code(path: &Path, ext: &str) -> RichMetadata {
    let mut meta = RichMetadata {
        category: "code".into(),
        language: Some(crate::fs_ops::language_for_ext(ext).to_uppercase()),
        ..Default::default()
    };
    let Ok(file_meta) = fs::metadata(path) else { return meta };
    if file_meta.len() > 2 * 1024 * 1024 {
        return meta;
    }
    if let Ok(content) = fs::read_to_string(path) {
        meta.line_count = Some(content.lines().count());
        meta.word_count = Some(content.split_whitespace().count());
    }
    meta
}

pub fn extract_folder_stats(path: &Path) -> RichMetadata {
    const MAX_ENTRIES: u64 = 100_000;
    let deadline = std::time::Instant::now() + std::time::Duration::from_millis(2500);

    let mut total_bytes: u64 = 0;
    let mut file_count: u64 = 0;
    let mut folder_count: u64 = 0;
    let mut visited: u64 = 0;
    let mut truncated = false;

    for entry in walkdir::WalkDir::new(path).follow_links(false).min_depth(1) {
        let Ok(e) = entry else { continue };
        visited += 1;
        if visited > MAX_ENTRIES || (visited % 1024 == 0 && std::time::Instant::now() >= deadline) {
            truncated = true;
            break;
        }
        let ft = e.file_type();
        if ft.is_dir() {
            folder_count += 1;
        } else if ft.is_file() {
            file_count += 1;
            if let Ok(m) = e.metadata() {
                total_bytes = total_bytes.saturating_add(m.len());
            }
        }
    }

    RichMetadata {
        category: "folder".into(),
        total_bytes: Some(total_bytes),
        file_count: Some(file_count),
        folder_count: Some(folder_count),
        truncated: if truncated { Some(true) } else { None },
        ..Default::default()
    }
}

pub fn extract_metadata(path: &Path) -> RichMetadata {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let kind = crate::fs_ops::classify_kind(&ext, false);

    match ext.as_str() {
        "epub" => extract_epub(path),
        "cbz" => extract_cbz(path),
        "pdf" => extract_pdf(path),
        "zip" => extract_archive(path),
        _ => match kind {
            "video" => extract_ffprobe_media(path, "video"),
            "audio" => extract_ffprobe_media(path, "audio"),
            "image" => extract_image(path),
            "code" | "text" => extract_code(path, &ext),
            _ => RichMetadata {
                category: "none".into(),
                ..Default::default()
            },
        },
    }
}

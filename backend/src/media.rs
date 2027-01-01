use axum::body::Body;
use axum::http::{header, StatusCode};
use axum::response::Response;
use futures_util::Stream;
use serde::Serialize;
use serde_json::Value;
use std::path::Path;
use std::pin::Pin;
use std::process::Stdio;
use std::task::{Context, Poll};
use tokio::process::{Child, ChildStdout, Command};
use tokio_util::io::ReaderStream;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrack {
    pub index: usize,
    pub stream_index: usize,
    pub codec: String,
    pub language: String,
    pub title: String,
    pub channels: u32,
    pub browser_safe: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    pub id: String,
    pub label: String,
    pub language: String,
    pub kind: String, // "embedded" | "external"
    pub track_index: Option<usize>,
    pub file_path: Option<String>,
    pub codec: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbe {
    pub duration_seconds: f64,
    pub width: u32,
    pub height: u32,
    pub container: String,
    pub video_codec: String,
    pub audio_codec: String,
    pub bit_rate: u64,
    pub direct_play_safe: bool,
    pub video_browser_safe: bool,
    pub audio_browser_safe: bool,
    /// "direct" | "remux" | "transcode-audio" | "transcode"
    pub recommended_mode: String,
    pub audio_tracks: Vec<AudioTrack>,
    pub subtitles: Vec<SubtitleTrack>,
}

fn is_video_codec_safe(codec: &str) -> bool {
    matches!(codec, "h264" | "avc1" | "vp8" | "vp9" | "av1")
}

fn is_audio_codec_safe(codec: &str) -> bool {
    codec.is_empty() || matches!(codec, "aac" | "mp3" | "opus" | "vorbis" | "flac")
}

fn is_container_safe(ext: &str) -> bool {
    matches!(ext, "mp4" | "m4v" | "webm" | "mov")
}

fn is_text_subtitle_codec(codec: &str) -> bool {
    matches!(
        codec,
        "subrip" | "srt" | "ass" | "ssa" | "webvtt" | "mov_text" | "text"
    )
}

pub fn cloud_fallback_probe(path: &Path) -> MediaProbe {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    let safe_container = is_container_safe(&ext);
    MediaProbe {
        duration_seconds: 0.0,
        width: 0,
        height: 0,
        container: ext,
        video_codec: "unknown".into(),
        audio_codec: String::new(),
        bit_rate: 0,
        direct_play_safe: safe_container,
        video_browser_safe: safe_container,
        audio_browser_safe: true,
        recommended_mode: "direct".into(),
        audio_tracks: Vec::new(),
        subtitles: Vec::new(),
    }
}

fn scan_subtitle_dir(dir: &Path, stem: &str, subs: &mut Vec<SubtitleTrack>, is_subdir: bool) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in rd.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let ext = p
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if ext != "srt" && ext != "vtt" && ext != "ass" {
            continue;
        }
        let file_stem = p
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        let file_stem_l = file_stem.to_lowercase();
        let matches = is_subdir
            || file_stem_l == stem
            || file_stem_l.starts_with(&format!("{stem}."));
        if !matches {
            continue;
        }
        let lang_suffix = if file_stem_l.starts_with(stem) {
            file_stem
                .get(stem.len()..)
                .unwrap_or("")
                .trim_start_matches('.')
                .to_string()
        } else {
            file_stem.clone()
        };
        let label = if lang_suffix.is_empty() {
            format!("External ({})", ext.to_uppercase())
        } else {
            format!("{} ({})", lang_suffix.to_uppercase(), ext.to_uppercase())
        };
        let full = crate::paths::display_path(&p);
        subs.push(SubtitleTrack {
            id: format!("ext-{}", subs.len()),
            label,
            language: if lang_suffix.is_empty() {
                "und".into()
            } else {
                lang_suffix.to_lowercase()
            },
            kind: "external".into(),
            track_index: None,
            file_path: Some(full),
            codec: ext,
        });
    }
}

fn find_external_subtitles(video_path: &Path) -> Vec<SubtitleTrack> {
    let Some(parent) = video_path.parent() else {
        return Vec::new();
    };
    let stem = video_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    if stem.is_empty() {
        return Vec::new();
    }

    let mut subs = Vec::new();
    scan_subtitle_dir(parent, &stem, &mut subs, false);
    for sub_dir_name in ["Subs", "subs", "Subtitles", "subtitles"] {
        let sub_dir = parent.join(sub_dir_name);
        if sub_dir.is_dir() {
            scan_subtitle_dir(&sub_dir, &stem, &mut subs, true);
        }
    }
    subs
}

pub fn probe_media(path: &Path) -> Result<MediaProbe, String> {
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();

    let output = std::process::Command::new("ffprobe")
        .arg("-v")
        .arg("quiet")
        .arg("-print_format")
        .arg("json")
        .arg("-show_format")
        .arg("-show_streams")
        .arg(path)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("ffprobe failed: {e}"))?;

    if !output.status.success() {
        return Err("ffprobe could not inspect media".into());
    }

    let json: Value =
        serde_json::from_slice(&output.stdout).map_err(|e| format!("ffprobe JSON error: {e}"))?;

    let duration_seconds = json
        .pointer("/format/duration")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .unwrap_or(0.0);

    let bit_rate = json
        .pointer("/format/bit_rate")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);

    let mut width = 0u32;
    let mut height = 0u32;
    let mut video_codec = String::new();
    let mut audio_tracks = Vec::new();
    let mut subtitles = find_external_subtitles(path);

    let mut audio_rel_idx = 0usize;
    let mut sub_rel_idx = 0usize;

    if let Some(streams) = json.get("streams").and_then(|v| v.as_array()) {
        for s in streams {
            let codec_type = s.get("codec_type").and_then(|v| v.as_str()).unwrap_or("");
            let codec = s
                .get("codec_name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_lowercase();
            let stream_index = s.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let lang = s
                .pointer("/tags/language")
                .and_then(|v| v.as_str())
                .unwrap_or("und")
                .to_string();
            let title = s
                .pointer("/tags/title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            match codec_type {
                "video" if video_codec.is_empty() => {
                    let attached = s
                        .pointer("/disposition/attached_pic")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0);
                    if attached == 0 {
                        video_codec = codec;
                        width = s.get("width").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                        height = s.get("height").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    }
                }
                "audio" => {
                    let channels = s.get("channels").and_then(|v| v.as_u64()).unwrap_or(2) as u32;
                    let safe = is_audio_codec_safe(&codec);
                    let display_title = if !title.is_empty() {
                        title
                    } else {
                        format!(
                            "Track {} · {} · {} ({}ch)",
                            audio_rel_idx + 1,
                            lang.to_uppercase(),
                            codec.to_uppercase(),
                            channels
                        )
                    };
                    audio_tracks.push(AudioTrack {
                        index: audio_rel_idx,
                        stream_index,
                        codec,
                        language: lang,
                        title: display_title,
                        channels,
                        browser_safe: safe,
                    });
                    audio_rel_idx += 1;
                }
                "subtitle" => {
                    if is_text_subtitle_codec(&codec) {
                        let label = if !title.is_empty() {
                            format!("{title} ({})", lang.to_uppercase())
                        } else {
                            format!("{} · Track {}", lang.to_uppercase(), sub_rel_idx + 1)
                        };
                        subtitles.push(SubtitleTrack {
                            id: format!("emb-{sub_rel_idx}"),
                            label,
                            language: lang,
                            kind: "embedded".into(),
                            track_index: Some(sub_rel_idx),
                            file_path: None,
                            codec,
                        });
                    }
                    sub_rel_idx += 1;
                }
                _ => {}
            }
        }
    }

    let audio_codec = audio_tracks
        .first()
        .map(|t| t.codec.clone())
        .unwrap_or_default();

    let video_browser_safe = is_video_codec_safe(&video_codec);
    let audio_browser_safe = is_audio_codec_safe(&audio_codec);
    let container_safe = is_container_safe(&ext);
    let direct_play_safe = container_safe && video_browser_safe && audio_browser_safe;

    let recommended_mode = if direct_play_safe {
        "direct"
    } else if video_browser_safe && audio_browser_safe {
        "remux"
    } else if video_browser_safe {
        "transcode-audio"
    } else {
        "transcode"
    }
    .to_string();

    Ok(MediaProbe {
        duration_seconds,
        width,
        height,
        container: ext,
        video_codec,
        audio_codec,
        bit_rate,
        direct_play_safe,
        video_browser_safe,
        audio_browser_safe,
        recommended_mode,
        audio_tracks,
        subtitles,
    })
}

/// Ensures `ffmpeg` is immediately killed when the HTTP client disconnects, scrubs, or switches quality.
struct ChildStream {
    inner: ReaderStream<ChildStdout>,
    child: Child,
}

impl Stream for ChildStream {
    type Item = Result<axum::body::Bytes, std::io::Error>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        Pin::new(&mut self.inner).poll_next(cx)
    }
}

impl Drop for ChildStream {
    fn drop(&mut self) {
        let _ = self.child.start_kill();
    }
}

pub fn spawn_ffmpeg_stream(
    path: &Path,
    start_sec: f64,
    quality: &str,
    audio_idx: usize,
    probe: &MediaProbe,
) -> Result<Response, String> {
    let selected_audio_safe = probe
        .audio_tracks
        .get(audio_idx)
        .map(|a| a.browser_safe)
        .unwrap_or(true);

    let copy_video = quality == "source" && probe.video_browser_safe;
    let copy_audio = quality == "source" && selected_audio_safe && quality != "compat";

    let mode_label = match (copy_video, copy_audio) {
        (true, true) => "remux",
        (true, false) => "transcode-audio",
        _ => "transcode",
    };

    let mut cmd = Command::new("ffmpeg");
    cmd.arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-nostdin");

    if start_sec > 0.5 {
        cmd.arg("-ss").arg(format!("{start_sec:.2}"));
    }

    cmd.arg("-i")
        .arg(path)
        .arg("-map")
        .arg("0:v:0")
        .arg("-map")
        .arg(format!("0:a:{audio_idx}?"))
        .arg("-sn");

    if copy_video {
        cmd.arg("-c:v").arg("copy");
    } else {
        cmd.arg("-c:v")
            .arg("libx264")
            .arg("-preset")
            .arg("veryfast")
            .arg("-tune")
            .arg("zerolatency")
            .arg("-crf")
            .arg("22")
            .arg("-pix_fmt")
            .arg("yuv420p")
            .arg("-profile:v")
            .arg("high")
            .arg("-level")
            .arg("4.1")
            .arg("-g")
            .arg("48")
            .arg("-keyint_min")
            .arg("48")
            .arg("-sc_threshold")
            .arg("0");

        let scale_filter = match quality {
            "1080p" => Some("scale='min(1920,iw)':-2"),
            "720p" | "compat" => Some("scale='min(1280,iw)':-2"),
            "480p" => Some("scale='min(854,iw)':-2"),
            _ => None,
        };
        if let Some(vf) = scale_filter {
            cmd.arg("-vf").arg(vf);
        }
    }

    if copy_audio {
        cmd.arg("-c:a").arg("copy");
    } else {
        cmd.arg("-c:a")
            .arg("aac")
            .arg("-ac")
            .arg("2")
            .arg("-b:a")
            .arg("192k");
    }

    cmd.arg("-avoid_negative_ts")
        .arg("make_zero")
        .arg("-movflags")
        .arg("frag_keyframe+empty_moov+default_base_moof")
        .arg("-f")
        .arg("mp4")
        .arg("pipe:1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);

    let mut child = cmd.spawn().map_err(|e| format!("ffmpeg spawn failed: {e}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Failed to capture ffmpeg stdout".to_string())?;

    let stream = ChildStream {
        inner: ReaderStream::with_capacity(stdout, 64 * 1024),
        child,
    };

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "video/mp4")
        .header(header::ACCEPT_RANGES, "none")
        .header(header::CACHE_CONTROL, "no-store")
        .header("x-stream-mode", mode_label)
        .body(Body::from_stream(stream))
        .map_err(|e| e.to_string())
}

pub fn extract_subtitle_vtt(path: &Path, track_idx: Option<usize>) -> Result<String, String> {
    if track_idx.is_none() {
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        if ext == "vtt" {
            return std::fs::read_to_string(path).map_err(|e| e.to_string());
        }
    }

    let mut cmd = std::process::Command::new("ffmpeg");
    cmd.arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-i")
        .arg(path);
    if let Some(idx) = track_idx {
        cmd.arg("-map").arg(format!("0:s:{idx}"));
    }
    cmd.arg("-f")
        .arg("webvtt")
        .arg("pipe:1")
        .stdin(Stdio::null());

    let output = cmd.output().map_err(|e| format!("ffmpeg subtitle error: {e}"))?;
    if !output.status.success() {
        return Err("Could not convert subtitle track to WebVTT".into());
    }
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn parse_vtt_ts(ts: &str) -> Option<f64> {
    let clean = ts.trim().replace(',', ".");
    let parts: Vec<&str> = clean.split(':').collect();
    match parts.as_slice() {
        [h, m, s] => {
            Some(h.parse::<f64>().ok()? * 3600.0 + m.parse::<f64>().ok()? * 60.0 + s.parse::<f64>().ok()?)
        }
        [m, s] => Some(m.parse::<f64>().ok()? * 60.0 + s.parse::<f64>().ok()?),
        _ => None,
    }
}

fn format_vtt_ts(sec: f64) -> String {
    let clamped = sec.max(0.0);
    let total_ms = (clamped * 1000.0).round() as u64;
    let h = total_ms / 3_600_000;
    let m = (total_ms % 3_600_000) / 60_000;
    let s = (total_ms % 60_000) / 1000;
    let ms = total_ms % 1000;
    format!("{h:02}:{m:02}:{s:02}.{ms:03}")
}

/// Shifts WebVTT cue timestamps by `shift_sec` (e.g. `user_offset - stream_start`).
/// Drops cues that end at or before `0.0` and clamps active mid-cue starts to `00:00:00.000`.
pub fn shift_vtt_timestamps(vtt: &str, shift_sec: f64) -> String {
    if shift_sec.abs() < 0.001 {
        return vtt.to_string();
    }
    let normalized = vtt.replace("\r\n", "\n").replace('\r', "\n");
    let mut out = String::from("WEBVTT\n\n");
    let mut first_body = true;

    for block in normalized.split("\n\n") {
        let trimmed = block.trim();
        if trimmed.is_empty() || trimmed.starts_with("WEBVTT") || trimmed.starts_with("NOTE") {
            continue;
        }
        let lines: Vec<&str> = trimmed.lines().collect();
        let Some(arrow_pos) = lines.iter().position(|l| l.contains("-->")) else {
            continue;
        };
        let timing_line = lines[arrow_pos];
        let Some((lhs, rhs_all)) = timing_line.split_once("-->") else {
            continue;
        };
        let mut rhs_parts = rhs_all.trim().splitn(2, char::is_whitespace);
        let Some(rhs_ts) = rhs_parts.next() else {
            continue;
        };
        let settings = rhs_parts.next().unwrap_or("");
        let (Some(start), Some(end)) = (parse_vtt_ts(lhs), parse_vtt_ts(rhs_ts)) else {
            continue;
        };
        let new_start = start + shift_sec;
        let new_end = end + shift_sec;
        if new_end <= 0.0 {
            continue;
        }
        if !first_body {
            out.push('\n');
        }
        first_body = false;
        if arrow_pos > 0 {
            for header_line in &lines[..arrow_pos] {
                out.push_str(header_line);
                out.push('\n');
            }
        }
        out.push_str(&format_vtt_ts(new_start));
        out.push_str(" --> ");
        out.push_str(&format_vtt_ts(new_end));
        if !settings.is_empty() {
            out.push(' ');
            out.push_str(settings);
        }
        out.push('\n');
        for text_line in &lines[arrow_pos + 1..] {
            out.push_str(text_line);
            out.push('\n');
        }
    }
    out
}

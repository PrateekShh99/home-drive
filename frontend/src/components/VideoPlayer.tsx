import {
  ArrowCounterClockwise,
  ArrowClockwise,
  Copy,
  Pause,
  Play,
  Sliders,
  SpeakerHigh,
  Subtitles,
  UploadSimple,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { EntryInfo, MediaProbe } from '../lib/types';

interface VideoPlayerProps {
  entry: EntryInfo;
  thumbnailsEnabled?: boolean;
  autoplay?: boolean;
  autoSubLang?: string | null;
}

type QualityOpt = 'source' | '1080p' | '720p' | '480p';
type SubSize = 'sm' | 'md' | 'lg';

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function parseSrtOrVttTs(ts: string): number | null {
  const clean = ts.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    return Number.isFinite(h + m + s) ? h * 3600 + m * 60 + s : null;
  }
  if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    return Number.isFinite(m + s) ? m * 60 + s : null;
  }
  return null;
}

function fmtVttTs(sec: number): string {
  const msTotal = Math.round(Math.max(0, sec) * 1000);
  const h = Math.floor(msTotal / 3_600_000);
  const m = Math.floor((msTotal % 3_600_000) / 60_000);
  const s = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function convertLocalSubtitleToVtt(raw: string, shiftSec: number): string {
  const norm = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = norm.split(/\n{2,}/);
  const out: string[] = ['WEBVTT', ''];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith('WEBVTT') || trimmed.startsWith('NOTE')) continue;
    const lines = trimmed.split('\n');
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;
    const [lhs, rhsAll] = lines[arrowIdx].split('-->');
    if (!lhs || !rhsAll) continue;
    const rhsTrim = rhsAll.trim();
    const spaceIdx = rhsTrim.search(/\s/);
    const rhsTs = spaceIdx === -1 ? rhsTrim : rhsTrim.slice(0, spaceIdx);
    const settings = spaceIdx === -1 ? '' : rhsTrim.slice(spaceIdx);
    const start = parseSrtOrVttTs(lhs);
    const end = parseSrtOrVttTs(rhsTs);
    if (start === null || end === null) continue;
    const ns = start + shiftSec;
    const ne = end + shiftSec;
    if (ne <= 0) continue;
    out.push(`${fmtVttTs(ns)} --> ${fmtVttTs(ne)}${settings}`);
    out.push(...lines.slice(arrowIdx + 1));
    out.push('');
  }
  return out.join('\n');
}

export function VideoPlayer({
  entry,
  thumbnailsEnabled = true,
  autoplay = false,
  autoSubLang = 'off',
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const shouldResumeRef = useRef(autoplay);
  const lastSubIdRef = useRef<string | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'mid' | 'right' }>({ time: 0, side: 'mid' });
  const seekFlashTimerRef = useRef<number | null>(null);
  const resumeKey = `spacedock_resume_${entry.path}`;

  const [probe, setProbe] = useState<MediaProbe | null>(null);
  const [probing, setProbing] = useState(true);
  const [quality, setQuality] = useState<QualityOpt>('source');
  const [audioIdx, setAudioIdx] = useState(0);
  const [activeSubId, setActiveSubId] = useState<string>('off');
  const [localSub, setLocalSub] = useState<{ label: string; raw: string } | null>(null);
  const [subOffset, setSubOffset] = useState(0);
  const [subSize, setSubSize] = useState<SubSize>(() => {
    const saved = localStorage.getItem('spacedock_sub_size');
    return saved === 'sm' || saved === 'md' || saved === 'lg' ? saved : 'md';
  });
  const [speed, setSpeed] = useState(1);
  const [streamStart, setStreamStart] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [paused, setPaused] = useState(true);
  const [resumePrompt, setResumePrompt] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState<'none' | 'quality' | 'audio' | 'subs'>('none');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [seekFlash, setSeekFlash] = useState<'-10s' | '+10s' | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('spacedock_sub_size', subSize);
    } catch {
      // ignore storage errors
    }
  }, [subSize]);

  useEffect(() => {
    if (menuOpen === 'none') return;
    const onDocClick = (e: MouseEvent) => {
      if (controlsRef.current && !controlsRef.current.contains(e.target as Node)) {
        setMenuOpen('none');
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  useEffect(() => {
    let active = true;
    shouldResumeRef.current = Boolean(autoplay);
    lastSubIdRef.current = null;
    setProbing(true);
    setProbe(null);
    setQuality('source');
    setAudioIdx(0);
    setActiveSubId('off');
    setLocalSub(null);
    setSubOffset(0);
    setStreamStart(0);
    setCurrentTime(0);
    setPaused(true);
    setMenuOpen('none');

    try {
      const saved = Number(localStorage.getItem(resumeKey) || 0);
      setResumePrompt(saved > 15 ? saved : null);
    } catch {
      setResumePrompt(null);
    }

    api
      .probeMedia(entry.path)
      .then((p) => {
        if (!active) return;
        setProbe(p);
        // Apply auto subtitle language preference from Settings
        const pref = (autoSubLang ?? 'off').toLowerCase();
        if (pref !== 'off' && p.subtitles.length > 0) {
          let chosen = null;
          if (pref === 'first') {
            chosen = p.subtitles.find((s) => s.kind === 'external') ?? p.subtitles[0];
          } else {
            const matchLang = (s: { language: string; label: string }) => {
              const l = s.language.toLowerCase();
              const lb = s.label.toLowerCase();
              return l.startsWith(pref) || (pref === 'eng' && (l === 'en' || lb.includes('english')));
            };
            chosen =
              p.subtitles.find((s) => s.kind === 'external' && matchLang(s)) ??
              p.subtitles.find(matchLang) ??
              null;
          }
          if (chosen) {
            lastSubIdRef.current = chosen.id;
            setActiveSubId(chosen.id);
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setProbe(null);
      })
      .finally(() => {
        if (active) setProbing(false);
      });

    return () => {
      active = false;
    };
  }, [entry.path, resumeKey, autoplay, autoSubLang]);

  const useDirect = useMemo(() => {
    if (!probe) return true;
    return quality === 'source' && audioIdx === 0 && probe.directPlaySafe && streamStart === 0;
  }, [probe, quality, audioIdx, streamStart]);

  const videoSrc = useMemo(() => {
    if (probing) return '';
    if (useDirect) return api.previewUrl(entry.path);
    return api.streamUrl(entry.path, {
      start: streamStart,
      quality,
      audio: audioIdx,
    });
  }, [probing, useDirect, entry.path, streamStart, quality, audioIdx]);

  const activeServerSub = probe?.subtitles.find((s) => s.id === activeSubId) ?? null;

  const localBlobUrl = useMemo(() => {
    if (!localSub || activeSubId !== 'local') return null;
    const shift = subOffset - (useDirect ? 0 : streamStart);
    const vtt = convertLocalSubtitleToVtt(localSub.raw, shift);
    return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
  }, [localSub, activeSubId, subOffset, useDirect, streamStart]);

  useEffect(() => {
    return () => {
      if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    };
  }, [localBlobUrl]);

  const subSrc = useMemo(() => {
    if (activeSubId === 'off') return null;
    if (activeSubId === 'local') return localBlobUrl;
    if (!activeServerSub) return null;
    const startParam = useDirect ? 0 : streamStart;
    if (activeServerSub.kind === 'external' && activeServerSub.filePath) {
      return api.subtitleUrl({
        file: activeServerSub.filePath,
        start: startParam,
        offset: subOffset,
      });
    }
    if (activeServerSub.kind === 'embedded' && activeServerSub.trackIndex !== null) {
      return api.subtitleUrl({
        path: entry.path,
        track: activeServerSub.trackIndex,
        start: startParam,
        offset: subOffset,
      });
    }
    return null;
  }, [activeSubId, localBlobUrl, activeServerSub, entry.path, useDirect, streamStart, subOffset]);

  const activeSubLabel =
    activeSubId === 'local' ? localSub?.label ?? 'Local' : activeServerSub?.label ?? 'Subtitles';
  const activeSubLang = activeSubId === 'local' ? 'en' : activeServerSub?.language ?? 'und';

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const applyMode = () => {
      for (let i = 0; i < v.textTracks.length; i++) {
        v.textTracks[i].mode = subSrc ? 'showing' : 'disabled';
      }
    };
    applyMode();
    const timer = setTimeout(applyMode, 120);
    return () => clearTimeout(timer);
  }, [subSrc, videoSrc]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  }, [speed, videoSrc]);

  const totalDuration = useMemo(() => {
    if (probe && probe.durationSeconds > 0) return probe.durationSeconds;
    return videoRef.current?.duration || 0;
  }, [probe, currentTime]);

  const absoluteTime = useDirect ? currentTime : streamStart + currentTime;

  const seekTo = (targetSec: number, resumeIfPaused = false) => {
    const clamped = Math.max(0, totalDuration > 0 ? Math.min(totalDuration - 1, targetSec) : targetSec);
    if (useDirect && videoRef.current) {
      videoRef.current.currentTime = clamped;
      setCurrentTime(clamped);
      if (resumeIfPaused && videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
      }
    } else {
      shouldResumeRef.current = resumeIfPaused || (videoRef.current ? !videoRef.current.paused : false);
      setCurrentTime(0);
      setStreamStart(clamped);
    }
  };

  const flashSeek = (label: '-10s' | '+10s') => {
    setSeekFlash(label);
    if (seekFlashTimerRef.current) window.clearTimeout(seekFlashTimerRef.current);
    seekFlashTimerRef.current = window.setTimeout(() => setSeekFlash(null), 520);
  };

  const skipBy = (delta: number) => {
    seekTo(absoluteTime + delta);
    if (delta < 0) flashSeek('-10s');
    else if (delta > 0) flashSeek('+10s');
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const handleVideoTap = (e: React.TouchEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.changedTouches[0]?.clientX ?? rect.left + rect.width / 2;
    const ratio = (x - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'mid' | 'right' = ratio < 0.3 ? 'left' : ratio > 0.7 ? 'right' : 'mid';
    const now = Date.now();
    const last = lastTapRef.current;

    if (now - last.time < 280 && last.side === side && (side === 'left' || side === 'right')) {
      skipBy(side === 'left' ? -10 : 10);
      lastTapRef.current = { time: 0, side: 'mid' };
      return;
    }
    lastTapRef.current = { time: now, side };
    // Only single-tap toggle play/pause when custom controls are active (native controls handle direct play)
    if (!useDirect && side === 'mid') {
      togglePlay();
    }
  };

  const selectSub = (id: string) => {
    if (id !== 'off') lastSubIdRef.current = id;
    setActiveSubId(id);
  };

  const toggleSubtitlesShortcut = () => {
    if (activeSubId !== 'off') {
      setActiveSubId('off');
      return;
    }
    const candidate =
      lastSubIdRef.current ??
      (localSub ? 'local' : null) ??
      probe?.subtitles.find((s) => s.kind === 'external')?.id ??
      probe?.subtitles[0]?.id ??
      null;
    if (candidate) setActiveSubId(candidate);
    else setMenuOpen('subs');
  };

  const handleLoadLocalSub = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      setLocalSub({ label: file.name, raw });
      selectSub('local');
      setSubOffset(0);
    } catch {
      // ignore read errors
    }
  };

  useEffect(() => {
    if (absoluteTime < 10) return;
    try {
      if (totalDuration > 0 && absoluteTime > totalDuration - 30) {
        localStorage.removeItem(resumeKey);
      } else {
        localStorage.setItem(resumeKey, String(Math.floor(absoluteTime)));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [Math.floor(absoluteTime / 5), totalDuration, resumeKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'j') {
        skipBy(-10);
      } else if (e.key.toLowerCase() === 'l') {
        skipBy(10);
      } else if (e.key.toLowerCase() === 'c') {
        toggleSubtitlesShortcut();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const streamBadge = useMemo(() => {
    if (!probe) return 'Direct';
    if (useDirect) return 'Direct Play';
    if (quality !== 'source') return `Transcode · ${quality}`;
    if (probe.recommendedMode === 'remux') return 'Smart Remux';
    if (probe.recommendedMode === 'transcode-audio') return 'Audio Transcode';
    return 'H.264 Stream';
  }, [probe, useDirect, quality]);

  const copyStreamLink = async () => {
    const abs = new URL(api.previewUrl(entry.path), window.location.origin).toString();
    try {
      await navigator.clipboard.writeText(abs);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const displayedTime = scrubValue ?? absoluteTime;
  const progressPct = totalDuration > 0 ? Math.min(100, (displayedTime / totalDuration) * 100) : 0;

  return (
    <div className="relative flex h-full w-full max-w-6xl flex-col items-center justify-center gap-2.5 sm:gap-3">
      <input
        ref={subInputRef}
        type="file"
        accept=".srt,.vtt,.txt"
        className="hidden"
        onChange={handleLoadLocalSub}
      />

      {/* Resume prompt pill */}
      {resumePrompt !== null && (
        <div className="glass-dock z-20 flex items-center gap-3 rounded-full px-4 py-1.5 text-xs">
          <span className="text-ink">Resume from {fmtTime(resumePrompt)}?</span>
          <button
            onClick={() => {
              seekTo(resumePrompt, true);
              setResumePrompt(null);
            }}
            className="bg-accent hover:bg-accent-deep rounded-full px-2.5 py-0.5 font-medium text-white"
          >
            Resume
          </button>
          <button
            onClick={() => {
              localStorage.removeItem(resumeKey);
              setResumePrompt(null);
            }}
            className="text-ink-dull hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Video surface */}
      <div
        onTouchEnd={handleVideoTap}
        className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-[22px] sm:rounded-[24px] border border-white/10 bg-black/95 shadow-[0_24px_70px_rgba(0,0,0,0.55)]"
      >
        {probing ? (
          <div className="flex flex-col items-center gap-2 text-xs text-white/70">
            <div className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-sky-400" />
            <span>Inspecting video stream…</span>
          </div>
        ) : (
          <video
            key={videoSrc}
            ref={videoRef}
            src={videoSrc}
            poster={thumbnailsEnabled ? api.thumbUrl(entry.path, 560) : undefined}
            controls={useDirect}
            preload="metadata"
            playsInline
            crossOrigin="anonymous"
            data-sub-size={subSize}
            onLoadedData={(e) => {
              if (shouldResumeRef.current) {
                shouldResumeRef.current = false;
                e.currentTarget.play().catch(() => {});
              }
            }}
            onPlay={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            className="h-full w-full object-contain"
          >
            {subSrc && (
              <track
                key={subSrc}
                kind="subtitles"
                src={subSrc}
                srcLang={activeSubLang}
                label={activeSubLabel}
                default
              />
            )}
          </video>
        )}

        {/* Double-tap ±10s indicator */}
        {seekFlash && (
          <div
            className={clsx(
              'pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-black/65 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md ring-1 ring-white/20',
              seekFlash === '-10s' ? 'left-6' : 'right-6',
            )}
          >
            {seekFlash}
          </div>
        )}

        {/* Floating stream mode & codec pill */}
        {!probing && probe && (
          <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-1.5 text-[10.5px]">
            <span className="rounded-full bg-black/65 px-2.5 py-0.5 font-medium text-white backdrop-blur-md ring-1 ring-white/15">
              {streamBadge}
            </span>
            {probe.videoCodec && probe.videoCodec !== 'unknown' && (
              <span className="hidden sm:inline rounded-full bg-black/55 px-2 py-0.5 font-mono uppercase text-white/75 backdrop-blur-md">
                {probe.videoCodec}
                {probe.height > 0 ? ` ${probe.height}p` : ''}
                {probe.audioCodec ? ` · ${probe.audioCodec}` : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Floating frosted Streaming Controls Deck */}
      <div ref={controlsRef} className="glass-dock relative w-full rounded-[22px] px-3 sm:px-3.5 py-2.5">
        {!useDirect && totalDuration > 0 && (
          <div className="mb-2.5 flex items-center gap-2.5 text-[11px] font-mono text-ink-dull tabular-nums">
            <span>{fmtTime(displayedTime)}</span>
            <input
              type="range"
              min={0}
              max={totalDuration}
              step={1}
              value={displayedTime}
              onChange={(e) => setScrubValue(Number(e.target.value))}
              onMouseUp={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                setScrubValue(null);
                seekTo(v);
              }}
              onTouchEnd={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                setScrubValue(null);
                seekTo(v);
              }}
              className="accent-sky-400 h-2 sm:h-1.5 flex-1 cursor-pointer rounded-full bg-white/15"
              style={{
                background: `linear-gradient(to right, var(--color-accent) ${progressPct}%, rgba(255,255,255,0.14) ${progressPct}%)`,
              }}
            />
            <span>{fmtTime(totalDuration)}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Playback transport */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => skipBy(-10)}
              className="glass-card text-ink flex size-9 sm:size-8 items-center justify-center rounded-full"
              title="Back 10s (J)"
              aria-label="Back 10 seconds"
            >
              <ArrowCounterClockwise size={15} weight="bold" />
            </button>
            <button
              onClick={togglePlay}
              className="bg-accent hover:bg-accent-deep flex size-9 sm:size-8 items-center justify-center rounded-full text-white"
              title="Play / Pause (Space)"
              aria-label={paused ? 'Play' : 'Pause'}
            >
              {paused ? <Play size={15} weight="fill" /> : <Pause size={15} weight="fill" />}
            </button>
            <button
              onClick={() => skipBy(10)}
              className="glass-card text-ink flex size-9 sm:size-8 items-center justify-center rounded-full"
              title="Forward 10s (L)"
              aria-label="Forward 10 seconds"
            >
              <ArrowClockwise size={15} weight="bold" />
            </button>
            <button
              onClick={() => setSpeed((s) => (s >= 2 ? 1 : Number((s + 0.25).toFixed(2))))}
              className="glass-card text-ink h-9 sm:h-8 rounded-full px-2.5 text-[11px] font-semibold tabular-nums"
              title="Playback speed"
            >
              {speed}×
            </button>
          </div>

          {/* Quality / Audio / Subtitles / VLC */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <button
                onClick={() => setMenuOpen((m) => (m === 'quality' ? 'none' : 'quality'))}
                className={clsx(
                  'flex h-9 sm:h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
                  quality !== 'source'
                    ? 'bg-accent/20 text-accent border border-accent/40'
                    : 'glass-card text-ink-dull hover:text-ink',
                )}
              >
                <Sliders size={13} weight="bold" />
                {quality === 'source' ? 'Source' : quality}
              </button>
              {menuOpen === 'quality' && (
                <div className="glass-panel absolute bottom-11 right-0 z-30 w-40 space-y-0.5 rounded-2xl p-1.5">
                  {(['source', '1080p', '720p', '480p'] as QualityOpt[]).map((qOpt) => (
                    <button
                      key={qOpt}
                      onClick={() => {
                        const prevAbs = absoluteTime;
                        shouldResumeRef.current = videoRef.current ? !videoRef.current.paused : false;
                        setQuality(qOpt);
                        if (qOpt !== 'source' || !probe?.directPlaySafe) {
                          setStreamStart(prevAbs);
                          setCurrentTime(0);
                        }
                        setMenuOpen('none');
                      }}
                      className={clsx(
                        'flex w-full items-center justify-between rounded-xl px-2.5 py-2 sm:py-1.5 text-xs font-medium capitalize',
                        quality === qOpt
                          ? 'bg-accent text-white'
                          : 'text-ink hover:bg-white/[0.08] light:hover:bg-black/[0.05]',
                      )}
                    >
                      <span>{qOpt === 'source' ? 'Source (Auto)' : qOpt}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {probe && probe.audioTracks.length > 1 && (
              <div className="relative">
                <button
                  onClick={() => setMenuOpen((m) => (m === 'audio' ? 'none' : 'audio'))}
                  className="glass-card text-ink-dull hover:text-ink flex h-9 sm:h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium"
                >
                  <SpeakerHigh size={13} weight="bold" />
                  Audio
                </button>
                {menuOpen === 'audio' && (
                  <div className="glass-panel no-scrollbar absolute bottom-11 right-0 z-30 max-h-60 w-56 max-w-[calc(100vw-2rem)] space-y-0.5 overflow-y-auto rounded-2xl p-1.5">
                    {probe.audioTracks.map((t) => (
                      <button
                        key={t.index}
                        onClick={() => {
                          shouldResumeRef.current = videoRef.current ? !videoRef.current.paused : false;
                          setStreamStart(absoluteTime);
                          setCurrentTime(0);
                          setAudioIdx(t.index);
                          setMenuOpen('none');
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between rounded-xl px-2.5 py-2 sm:py-1.5 text-left text-xs',
                          audioIdx === t.index
                            ? 'bg-accent text-white'
                            : 'text-ink hover:bg-white/[0.08] light:hover:bg-black/[0.05]',
                        )}
                      >
                        <span className="truncate">{t.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              <button
                onClick={() => setMenuOpen((m) => (m === 'subs' ? 'none' : 'subs'))}
                className={clsx(
                  'flex h-9 sm:h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors',
                  activeSubId !== 'off'
                    ? 'bg-accent/20 text-accent border border-accent/40'
                    : 'glass-card text-ink-dull hover:text-ink',
                )}
                title="Subtitles (C)"
              >
                <Subtitles size={13} weight="bold" />
                Subs
                {subOffset !== 0 && activeSubId !== 'off' && (
                  <span className="font-mono text-[10px] opacity-80">
                    {subOffset > 0 ? `+${subOffset.toFixed(1)}` : subOffset.toFixed(1)}s
                  </span>
                )}
              </button>
              {menuOpen === 'subs' && (
                <div className="glass-panel absolute bottom-11 right-0 z-30 w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-2 space-y-2">
                  <div className="no-scrollbar max-h-48 space-y-0.5 overflow-y-auto">
                    <button
                      onClick={() => {
                        selectSub('off');
                        setMenuOpen('none');
                      }}
                      className={clsx(
                        'w-full rounded-xl px-2.5 py-2 sm:py-1.5 text-left text-xs font-medium',
                        activeSubId === 'off'
                          ? 'bg-accent text-white'
                          : 'text-ink hover:bg-white/[0.08] light:hover:bg-black/[0.05]',
                      )}
                    >
                      Off
                    </button>

                    {localSub && (
                      <button
                        onClick={() => {
                          selectSub('local');
                          setMenuOpen('none');
                        }}
                        className={clsx(
                          'w-full truncate rounded-xl px-2.5 py-2 sm:py-1.5 text-left text-xs',
                          activeSubId === 'local'
                            ? 'bg-accent text-white'
                            : 'text-ink hover:bg-white/[0.08] light:hover:bg-black/[0.05]',
                        )}
                      >
                        Local · {localSub.label}
                      </button>
                    )}

                    {probe?.subtitles.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          selectSub(s.id);
                          setMenuOpen('none');
                        }}
                        className={clsx(
                          'w-full truncate rounded-xl px-2.5 py-2 sm:py-1.5 text-left text-xs',
                          activeSubId === s.id
                            ? 'bg-accent text-white'
                            : 'text-ink hover:bg-white/[0.08] light:hover:bg-black/[0.05]',
                        )}
                      >
                        {s.label}
                      </button>
                    ))}

                    {!localSub && (!probe || probe.subtitles.length === 0) && (
                      <div className="text-ink-faint px-2.5 py-1.5 text-[11px]">
                        No embedded or sidecar subtitles found.
                      </div>
                    )}
                  </div>

                  <div className="glass-divider-t pt-2 space-y-2">
                    <button
                      type="button"
                      onClick={() => subInputRef.current?.click()}
                      className="flex h-9 sm:h-8 w-full items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] light:bg-black/[0.05] text-ink hover:bg-white/[0.11] text-[11.5px] font-medium transition-colors"
                    >
                      <UploadSimple size={13} weight="bold" />
                      Load .srt / .vtt file
                    </button>

                    <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
                      <span className="text-ink-faint">Sync</span>
                      <div className="flex items-center gap-1 tabular-nums">
                        <button
                          type="button"
                          onClick={() => setSubOffset((v) => Number((v - 0.5).toFixed(1)))}
                          className="rounded-lg bg-white/[0.06] light:bg-black/[0.05] hover:bg-white/[0.12] px-2 py-1 sm:py-0.5 text-ink font-medium"
                        >
                          −0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubOffset(0)}
                          className="min-w-[40px] text-center font-mono text-ink-dull hover:text-ink"
                          title="Reset timing"
                        >
                          {subOffset > 0 ? `+${subOffset.toFixed(1)}` : subOffset.toFixed(1)}s
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubOffset((v) => Number((v + 0.5).toFixed(1)))}
                          className="rounded-lg bg-white/[0.06] light:bg-black/[0.05] hover:bg-white/[0.12] px-2 py-1 sm:py-0.5 text-ink font-medium"
                        >
                          +0.5s
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
                      <span className="text-ink-faint">Size</span>
                      <div className="flex items-center gap-1">
                        {(['sm', 'md', 'lg'] as SubSize[]).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setSubSize(sz)}
                            className={clsx(
                              'w-8 sm:w-7 rounded-lg py-1 sm:py-0.5 text-[11px] font-semibold uppercase transition-colors',
                              subSize === sz
                                ? 'bg-accent text-white'
                                : 'bg-white/[0.06] light:bg-black/[0.05] text-ink-dull hover:text-ink',
                            )}
                          >
                            {sz === 'sm' ? 'S' : sz === 'md' ? 'M' : 'L'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={copyStreamLink}
              className="glass-card text-ink-dull hover:text-ink flex h-9 sm:h-8 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium"
              title="Copy direct stream URL for VLC / mpv / Infuse"
            >
              <Copy size={12} weight="bold" />
              <span className="hidden sm:inline">{copiedUrl ? 'Copied' : 'Stream URL'}</span>
              <span className="sm:hidden">{copiedUrl ? 'Copied' : 'URL'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

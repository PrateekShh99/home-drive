import {
  Archive,
  ArrowSquareOut,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  DownloadSimple,
  Export,
  Eye,
  File,
  Folder,
  SpeakerHigh,
  SpinnerGap,
  TextAlignLeft,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getEntryDisplayName } from '../lib/settings';
import type { AppSettings, ArchiveEntry, DriveInfo, EntryInfo, TextPreviewResponse } from '../lib/types';
import { FileIcon } from './FileIcon';
import { VideoPlayer } from './VideoPlayer';

interface PreviewModalProps {
  entry: EntryInfo | null;
  siblings: EntryInfo[];
  drives?: DriveInfo[];
  thumbnailsEnabled?: boolean;
  settings?: AppSettings;
  onClose: () => void;
  onChangeEntry: (entry: EntryInfo) => void;
  onPlayMiniAudio?: (entry: EntryInfo) => void;
  onRefresh?: () => void;
  onToast?: (msg: string) => void;
}

/** Lightweight safe inline Markdown renderer (no raw HTML injection). */
function renderInlineMd(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      tokens.push(<Fragment key={`${keyPrefix}-t${idx++}`}>{text.slice(last, match.index)}</Fragment>);
    }
    const raw = match[0];
    if (raw.startsWith('`')) {
      tokens.push(<code key={`${keyPrefix}-c${idx++}`}>{raw.slice(1, -1)}</code>);
    } else if (raw.startsWith('**')) {
      tokens.push(<strong key={`${keyPrefix}-b${idx++}`}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('*')) {
      tokens.push(<em key={`${keyPrefix}-i${idx++}`}>{raw.slice(1, -1)}</em>);
    } else if (raw.startsWith('[')) {
      const m = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m) {
        tokens.push(
          <a key={`${keyPrefix}-a${idx++}`} href={m[2]} target="_blank" rel="noopener noreferrer">
            {m[1]}
          </a>,
        );
      } else {
        tokens.push(<Fragment key={`${keyPrefix}-f${idx++}`}>{raw}</Fragment>);
      }
    }
    last = match.index + raw.length;
  }
  if (last < text.length) {
    tokens.push(<Fragment key={`${keyPrefix}-end`}>{text.slice(last)}</Fragment>);
  }
  return tokens;
}

function SafeMarkdown({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    const out: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        out.push(
          <pre key={`b-${key++}`}>
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      if (/^---+$|^\*\*\*+$/.test(line.trim())) {
        out.push(<hr key={`b-${key++}`} />);
        i++;
        continue;
      }

      const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        const inner = renderInlineMd(hMatch[2], `h-${key}`);
        if (lvl === 1) out.push(<h1 key={`b-${key++}`}>{inner}</h1>);
        else if (lvl === 2) out.push(<h2 key={`b-${key++}`}>{inner}</h2>);
        else out.push(<h3 key={`b-${key++}`}>{inner}</h3>);
        i++;
        continue;
      }

      if (line.trim().startsWith('> ')) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('> ')) {
          qLines.push(lines[i].trim().slice(2));
          i++;
        }
        out.push(
          <blockquote key={`b-${key++}`}>
            <p>{renderInlineMd(qLines.join(' '), `q-${key}`)}</p>
          </blockquote>,
        );
        continue;
      }

      if (/^[-*]\s+/.test(line.trim())) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
          i++;
        }
        out.push(
          <ul key={`b-${key++}`}>
            {items.map((it, idx) => (
              <li key={idx}>{renderInlineMd(it, `ul-${key}-${idx}`)}</li>
            ))}
          </ul>,
        );
        continue;
      }

      if (/^\d+\.\s+/.test(line.trim())) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i++;
        }
        out.push(
          <ol key={`b-${key++}`}>
            {items.map((it, idx) => (
              <li key={idx}>{renderInlineMd(it, `ol-${key}-${idx}`)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      // Simple GFM table block
      if (line.includes('|') && i + 1 < lines.length && /^\|?[\s:-]+\|[\s|:-]+$/.test(lines[i + 1].trim())) {
        const parseRow = (r: string) =>
          r
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());
        const headers = parseRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
          rows.push(parseRow(lines[i]));
          i++;
        }
        out.push(
          <div key={`b-${key++}`} className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {headers.map((h, idx) => (
                    <th key={idx}>{renderInlineMd(h, `th-${key}-${idx}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, rIdx) => (
                  <tr key={rIdx}>
                    {r.map((c, cIdx) => (
                      <td key={cIdx}>{renderInlineMd(c, `td-${key}-${rIdx}-${cIdx}`)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !lines[i].trim().startsWith('```') &&
        !/^(#{1,3})\s+/.test(lines[i]) &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith('> ')
      ) {
        para.push(lines[i]);
        i++;
      }
      out.push(<p key={`b-${key++}`}>{renderInlineMd(para.join(' '), `p-${key}`)}</p>);
    }

    return out;
  }, [content]);

  return <div className="md-preview">{blocks}</div>;
}

function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const maxRows = 200;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"' && raw[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && raw[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      if (rows.length >= maxRows) break;
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function PreviewModal({
  entry,
  siblings,
  drives = [],
  thumbnailsEnabled = true,
  settings,
  onClose,
  onChangeEntry,
  onPlayMiniAudio,
  onRefresh,
  onToast,
}: PreviewModalProps) {
  const [renderedEntry, setRenderedEntry] = useState<EntryInfo | null>(entry);
  const [shown, setShown] = useState(false);
  const [textData, setTextData] = useState<TextPreviewResponse | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [confirmedCodePath, setConfirmedCodePath] = useState<string | null>(null);
  const [renderRich, setRenderRich] = useState(true);
  const [wrapLines, setWrapLines] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Image zoom & swipe
  const [zoomed, setZoomed] = useState(false);
  const lastTapRef = useRef<number>(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Audio thumbnail fallback
  const [audioThumbFailed, setAudioThumbFailed] = useState<string | null>(null);

  // Archive (CBZ comic reader & ZIP peek)
  const [archiveItems, setArchiveItems] = useState<ArchiveEntry[] | null>(null);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [comicPageIdx, setComicPageIdx] = useState(0);
  const [extracting, setExtracting] = useState(false);

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Smooth Quick Look open/close transition
  useEffect(() => {
    if (entry) {
      setRenderedEntry(entry);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    const t = setTimeout(() => setRenderedEntry(null), 250);
    return () => clearTimeout(t);
  }, [entry]);

  const active = renderedEntry;
  const activeExt = (active?.extension ?? '').toLowerCase();
  const isCbz = !!active && activeExt === 'cbz';
  const isZip = !!active && activeExt === 'zip';
  const isMarkdown = !!active && (activeExt === 'md' || activeExt === 'markdown');
  const isCsv = !!active && activeExt === 'csv';

  const navList = siblings.filter(
    (e) =>
      !e.isDir &&
      (['image', 'video', 'audio', 'pdf', 'code', 'text'].includes(e.kind) ||
        ['cbz', 'zip'].includes((e.extension ?? '').toLowerCase())),
  );
  const currentIdx = active ? navList.findIndex((e) => e.path === active.path) : -1;

  const comicPages = useMemo(
    () => (archiveItems ?? []).filter((it) => it.isImage),
    [archiveItems],
  );

  const goPrev = () => {
    if (currentIdx > 0) onChangeEntry(navList[currentIdx - 1]);
  };
  const goNext = () => {
    if (currentIdx >= 0 && currentIdx < navList.length - 1) onChangeEntry(navList[currentIdx + 1]);
  };

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (isCbz && comicPages.length > 0) {
        if (e.key === 'ArrowLeft') setComicPageIdx((i) => Math.max(0, i - 1));
        if (e.key === 'ArrowRight') setComicPageIdx((i) => Math.min(comicPages.length - 1, i + 1));
        return;
      }
      if (e.key === 'ArrowLeft') goPrev();
      if (e.key === 'ArrowRight') goNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    setTextData(null);
    setLoadingText(false);
    setConfirmedCodePath(null);
    setZoomed(false);
    setCopiedCode(false);
    setRenderRich(true);
    setArchiveItems(null);
    setArchiveError(null);
    setComicPageIdx(0);
    setExtracting(false);
  }, [entry?.path]);

  // Auto-load CBZ pages immediately when opened
  useEffect(() => {
    if (!entry || (entry.extension ?? '').toLowerCase() !== 'cbz') return;
    let activeReq = true;
    setArchiveLoading(true);
    setArchiveError(null);
    api
      .listArchive(entry.path)
      .then((res) => {
        if (activeReq) setArchiveItems(res.entries);
      })
      .catch((err) => {
        if (activeReq) setArchiveError(err instanceof Error ? err.message : 'Failed to open comic');
      })
      .finally(() => {
        if (activeReq) setArchiveLoading(false);
      });
    return () => {
      activeReq = false;
    };
  }, [entry?.path, entry?.extension]);

  const codeConfirmed = !!active && confirmedCodePath === active.path;

  useEffect(() => {
    if (!entry || !['code', 'text'].includes(entry.kind) || confirmedCodePath !== entry.path) return;
    setLoadingText(true);
    let activeReq = true;
    api
      .textPreview(entry.path)
      .then((res) => {
        if (activeReq) setTextData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (activeReq) setLoadingText(false);
      });
    return () => {
      activeReq = false;
    };
  }, [entry?.path, confirmedCodePath]);

  const loadZipContents = async () => {
    if (!active) return;
    setArchiveLoading(true);
    setArchiveError(null);
    try {
      const res = await api.listArchive(active.path);
      setArchiveItems(res.entries);
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Failed to read archive');
    } finally {
      setArchiveLoading(false);
    }
  };

  const handleExtractZip = async () => {
    if (!active) return;
    setExtracting(true);
    try {
      const res = await api.extractArchive(active.path);
      onToast?.(`Extracted ${res.extractedFiles} ${res.extractedFiles === 1 ? 'file' : 'files'}`);
      onRefresh?.();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Extract failed');
    } finally {
      setExtracting(false);
    }
  };

  const handleShare = async () => {
    if (!active || !canShare) return;
    const url = new URL(api.previewUrl(active.path), window.location.origin).toString();
    try {
      await navigator.share({ title: active.name, url });
    } catch {
      // user cancelled or unsupported file share
    }
  };

  const handleCopyText = async () => {
    if (!textData?.content) return;
    try {
      await navigator.clipboard.writeText(textData.content);
      setCopiedCode(true);
      onToast?.('Copied contents');
      setTimeout(() => setCopiedCode(false), 1400);
    } catch {
      onToast?.('Could not copy');
    }
  };

  const onStageTouchStart = (e: React.TouchEvent) => {
    if (zoomed || active?.kind === 'video') return;
    const t = e.touches[0];
    if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const onStageTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || zoomed || active?.kind === 'video') {
      swipeStartRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - swipeStartRef.current.x;
    const dy = t.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (isCbz && comicPages.length > 0) {
        if (dx < 0) setComicPageIdx((i) => Math.min(comicPages.length - 1, i + 1));
        else setComicPageIdx((i) => Math.max(0, i - 1));
      } else {
        if (dx < 0) goNext();
        else goPrev();
      }
    }
  };

  const onImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      setZoomed((z) => !z);
    }
    lastTapRef.current = now;
  };

  const csvRows = useMemo(() => {
    if (!isCsv || !textData?.content) return [];
    return parseCsvRows(textData.content);
  }, [isCsv, textData?.content]);

  if (!active) return null;

  const displayName = settings ? getEntryDisplayName(active.path, active.name, drives, settings) : active.name;

  return (
    <div
      className={clsx(
        'preview-backdrop fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 px-2.5 sm:px-5 pt-[max(1.5rem,calc(env(safe-area-inset-top)+1.5rem))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-5 bg-black/84 light:bg-slate-900/45',
        shown ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
      onClick={onClose}
    >
      {/* Floating frosted top pill */}
      <div
        className={clsx(
          'preview-header glass-dock z-20 flex w-full max-w-4xl shrink-0 items-center justify-between gap-2 rounded-full px-2 py-1.5 pl-3.5',
          shown ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          transform: shown ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, -10px, 0) scale(0.96)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <FileIcon kind={active.kind} extension={active.extension} size={22} />
          <div className="min-w-0">
            <div className="text-ink truncate text-[13.5px] font-semibold tracking-[-0.01em] leading-tight">
              {displayName}
            </div>
            <div className="text-ink-faint text-[11px] tabular-nums leading-tight">
              {formatBytes(active.sizeBytes)}
              {isCbz && comicPages.length > 0
                ? ` · Page ${comicPageIdx + 1} / ${comicPages.length}`
                : currentIdx >= 0
                  ? ` · ${currentIdx + 1} / ${navList.length}`
                  : ''}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {canShare && (
            <button
              type="button"
              onClick={handleShare}
              className="text-ink-dull hover:bg-white/[0.1] light:hover:bg-black/[0.06] hover:text-ink flex size-9 sm:size-8 items-center justify-center rounded-full transition-colors"
              aria-label="Share"
              title="Share"
            >
              <Export size={16} weight="bold" />
            </button>
          )}
          <a
            href={api.downloadUrl(active.path)}
            className="text-ink hover:bg-white/[0.1] light:hover:bg-black/[0.06] flex h-9 sm:h-8 items-center gap-1.5 rounded-full px-2.5 sm:px-3 text-xs font-medium transition-colors"
            title="Download"
          >
            <DownloadSimple size={16} weight="bold" />
            <span className="hidden sm:inline">Download</span>
          </a>
          <button
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.1] light:hover:bg-black/[0.06] hover:text-ink flex size-9 sm:size-8 items-center justify-center rounded-full transition-colors"
            aria-label="Close preview"
          >
            <X size={16} weight="bold" />
          </button>
        </div>
      </div>

      {/* Floating preview stage */}
      <div
        className={clsx(
          'preview-stage relative flex min-h-0 w-full flex-1 items-center justify-center px-0 sm:px-14',
          shown ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          transform: shown ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 14px, 0) scale(0.94)',
        }}
        onTouchStart={onStageTouchStart}
        onTouchEnd={onStageTouchEnd}
      >
        {!isCbz && currentIdx > 0 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="glass-dock text-ink hover:scale-105 active:scale-95 hidden sm:flex absolute left-0 z-20 size-10 items-center justify-center rounded-full transition-transform"
            aria-label="Previous item"
          >
            <CaretLeft size={18} weight="bold" />
          </button>
        )}

        {active.kind === 'image' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className={clsx(
              'flex h-full w-full items-center justify-center',
              zoomed ? 'overflow-auto' : 'overflow-hidden',
            )}
          >
            <img
              src={api.previewUrl(active.path)}
              alt={active.name}
              onClick={onImageClick}
              className={clsx(
                'rounded-[22px] object-contain shadow-[0_24px_70px_rgba(0,0,0,0.45)] transition-transform duration-200 cursor-zoom-in select-none',
                zoomed ? 'scale-200 cursor-zoom-out max-h-none max-w-none origin-center' : 'max-h-full max-w-full',
              )}
              draggable={false}
            />
          </div>
        )}

        {active.kind === 'video' && (
          <div
            className="flex h-full w-full max-w-6xl items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <VideoPlayer
              entry={active}
              thumbnailsEnabled={thumbnailsEnabled}
              autoplay={settings?.autoplayVideo ?? false}
              autoSubLang={settings?.autoSubLang ?? 'off'}
            />
          </div>
        )}

        {active.kind === 'audio' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col items-center gap-5 px-4 text-center"
          >
            {thumbnailsEnabled && audioThumbFailed !== active.path ? (
              <img
                src={api.thumbUrl(active.path, 480)}
                alt={active.name}
                onError={() => setAudioThumbFailed(active.path)}
                className="size-44 rounded-3xl object-cover shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
              />
            ) : (
              <FileIcon kind="audio" size={112} />
            )}
            <div className="max-w-full space-y-1">
              <div className="text-ink truncate text-[16px] font-semibold tracking-[-0.01em]">{active.name}</div>
              <div className="text-ink-faint text-xs tabular-nums">{formatBytes(active.sizeBytes)}</div>
            </div>
            <audio key={active.path} src={api.previewUrl(active.path)} controls autoPlay={!!entry} className="w-full" />
            {onPlayMiniAudio && (
              <button
                type="button"
                onClick={() => onPlayMiniAudio(active)}
                className="glass-card text-ink flex h-10 items-center gap-2 rounded-full px-5 text-xs font-medium hover:bg-white/[0.1] transition-transform active:scale-95"
              >
                <SpeakerHigh size={15} weight="bold" />
                Keep playing in background
              </button>
            )}
          </div>
        )}

        {active.kind === 'pdf' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-[24px] p-2 gap-2"
          >
            <div className="flex shrink-0 items-center justify-between px-2 pt-0.5">
              <span className="text-ink-faint text-[11px] font-medium">
                On iPhone, open in a tab for smooth scrolling &amp; pinch-zoom.
              </span>
              <a
                href={api.previewUrl(active.path)}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-accent hover:bg-accent-deep flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white transition-transform active:scale-95"
              >
                <ArrowSquareOut size={13} weight="bold" />
                Open in tab
              </a>
            </div>
            <iframe
              src={api.previewUrl(active.path)}
              title={active.name}
              className="min-h-0 flex-1 w-full rounded-[16px] bg-white"
            />
          </div>
        )}

        {isCbz && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-full w-full max-w-4xl flex-col items-center justify-center gap-3"
          >
            {archiveLoading ? (
              <div className="text-ink-dull flex items-center gap-2 text-sm">
                <SpinnerGap size={18} className="animate-spin" /> Loading comic pages…
              </div>
            ) : archiveError ? (
              <div className="text-rose-400 text-sm">{archiveError}</div>
            ) : comicPages.length === 0 ? (
              <div className="text-ink-faint text-sm">No image pages found in this CBZ.</div>
            ) : (
              <>
                <div className="relative flex min-h-0 flex-1 w-full items-center justify-center">
                  <img
                    src={api.archiveEntryUrl(active.path, comicPages[comicPageIdx].index)}
                    alt={comicPages[comicPageIdx].name}
                    className="max-h-full max-w-full rounded-2xl object-contain shadow-[0_24px_70px_rgba(0,0,0,0.5)] select-none"
                    draggable={false}
                  />
                </div>
                <div className="glass-dock flex items-center gap-2 rounded-full px-2 py-1.5 text-xs">
                  <button
                    type="button"
                    disabled={comicPageIdx <= 0}
                    onClick={() => setComicPageIdx((i) => Math.max(0, i - 1))}
                    className="text-ink disabled:opacity-35 flex size-9 sm:size-8 items-center justify-center rounded-full hover:bg-white/[0.1]"
                    aria-label="Previous page"
                  >
                    <CaretLeft size={16} weight="bold" />
                  </button>
                  <span className="text-ink min-w-[82px] text-center font-medium tabular-nums">
                    Page {comicPageIdx + 1} / {comicPages.length}
                  </span>
                  <button
                    type="button"
                    disabled={comicPageIdx >= comicPages.length - 1}
                    onClick={() => setComicPageIdx((i) => Math.min(comicPages.length - 1, i + 1))}
                    className="text-ink disabled:opacity-35 flex size-9 sm:size-8 items-center justify-center rounded-full hover:bg-white/[0.1]"
                    aria-label="Next page"
                  >
                    <CaretRight size={16} weight="bold" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {isZip && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-2xl flex-col items-center justify-center"
          >
            {!archiveItems && !archiveLoading ? (
              <div className="flex w-full max-w-sm flex-col items-center gap-4 px-4 text-center">
                <FileIcon kind="archive" extension={active.extension} size={104} />
                <div className="space-y-1">
                  <div className="text-ink break-words text-[16px] font-semibold tracking-[-0.01em]">
                    {active.name}
                  </div>
                  <p className="text-ink-faint text-xs tabular-nums">
                    ZIP Archive · {formatBytes(active.sizeBytes)}
                  </p>
                </div>
                {archiveError && <p className="text-xs text-rose-400">{archiveError}</p>}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={loadZipContents}
                    className="bg-accent hover:bg-accent-deep flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-medium text-white transition-transform active:scale-95"
                  >
                    <Eye size={14} weight="bold" /> View contents
                  </button>
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={handleExtractZip}
                    className="glass-card text-ink flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-medium transition-transform active:scale-95 disabled:opacity-60"
                  >
                    {extracting ? <SpinnerGap size={14} className="animate-spin" /> : <Archive size={14} weight="bold" />}
                    {extracting ? 'Extracting…' : 'Extract Here'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="glass-panel flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-[24px]">
                <div className="glass-divider-b flex shrink-0 items-center justify-between gap-2 px-4 py-3">
                  <span className="text-ink text-xs font-semibold tabular-nums">
                    {archiveLoading ? 'Reading archive…' : `${archiveItems?.length ?? 0} entries`}
                  </span>
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={handleExtractZip}
                    className="bg-accent hover:bg-accent-deep flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {extracting ? <SpinnerGap size={13} className="animate-spin" /> : <Archive size={13} weight="bold" />}
                    {extracting ? 'Extracting…' : 'Extract Here'}
                  </button>
                </div>
                <div className="no-scrollbar flex-1 overflow-y-auto p-2 space-y-0.5">
                  {archiveLoading ? (
                    <div className="text-ink-dull flex h-32 items-center justify-center gap-2 text-xs">
                      <SpinnerGap size={16} className="animate-spin" /> Loading entries…
                    </div>
                  ) : (
                    (archiveItems ?? []).map((item) => (
                      <div
                        key={`${item.index}-${item.name}`}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs hover:bg-white/[0.04]"
                      >
                        {item.isDir ? (
                          <Folder size={15} weight="duotone" className="text-accent shrink-0" />
                        ) : (
                          <File size={15} className="text-ink-faint shrink-0" />
                        )}
                        <span className="text-ink min-w-0 flex-1 truncate font-mono text-[11.5px]">
                          {item.name}
                        </span>
                        {!item.isDir && (
                          <span className="text-ink-faint shrink-0 tabular-nums">
                            {formatBytes(item.sizeBytes)}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {(active.kind === 'code' || active.kind === 'text') && !codeConfirmed && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-4 px-4 text-center"
          >
            <FileIcon kind={active.kind} extension={active.extension} size={104} />
            <div className="space-y-1">
              <div className="text-ink break-words text-[16px] font-semibold tracking-[-0.01em]">{active.name}</div>
              <p className="text-ink-faint text-xs tabular-nums">
                {active.extension ? `${active.extension.toUpperCase()} · ` : ''}
                {formatBytes(active.sizeBytes)}
              </p>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmedCodePath(active.path)}
                className="bg-accent hover:bg-accent-deep flex h-10 sm:h-9 items-center gap-1.5 rounded-full px-5 text-xs font-medium text-white transition-transform active:scale-95"
              >
                <Eye size={14} weight="bold" /> Preview file
              </button>
              <a
                href={api.downloadUrl(active.path)}
                className="glass-card text-ink flex h-10 sm:h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium transition-transform active:scale-95"
              >
                <DownloadSimple size={14} weight="bold" /> Download
              </a>
            </div>
          </div>
        )}

        {(active.kind === 'code' || active.kind === 'text') && codeConfirmed && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-[24px]"
          >
            <div className="glass-divider-b text-ink-faint flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[11px] font-medium">
              <div className="flex items-center gap-2">
                <span className="font-mono uppercase tracking-[0.06em]">{textData?.language ?? active.extension}</span>
                {textData && (
                  <span className="tabular-nums">
                    · {textData.lineCount.toLocaleString()} lines{textData.truncated ? ' (truncated)' : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {(isMarkdown || isCsv) && (
                  <div className="flex rounded-full border border-white/[0.08] bg-white/[0.05] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setRenderRich(true)}
                      className={clsx(
                        'rounded-full px-2.5 py-0.5 font-medium transition-colors',
                        renderRich ? 'bg-accent text-white' : 'text-ink-dull hover:text-ink',
                      )}
                    >
                      {isMarkdown ? 'Rendered' : 'Table'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenderRich(false)}
                      className={clsx(
                        'rounded-full px-2.5 py-0.5 font-medium transition-colors',
                        !renderRich ? 'bg-accent text-white' : 'text-ink-dull hover:text-ink',
                      )}
                    >
                      Raw
                    </button>
                  </div>
                )}

                {(!renderRich || (!isMarkdown && !isCsv)) && (
                  <button
                    type="button"
                    onClick={() => setWrapLines((w) => !w)}
                    className={clsx(
                      'flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] transition-colors',
                      wrapLines ? 'bg-accent/18 text-accent' : 'bg-white/[0.05] text-ink-dull hover:text-ink',
                    )}
                    title="Toggle word wrap"
                  >
                    <TextAlignLeft size={12} weight="bold" /> Wrap
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyText}
                  className="bg-white/[0.06] light:bg-black/[0.05] text-ink hover:bg-white/[0.12] flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px]"
                >
                  {copiedCode ? <Check size={12} weight="bold" className="text-emerald-400" /> : <Copy size={12} weight="bold" />}
                  {copiedCode ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="no-scrollbar flex-1 overflow-auto p-4 sm:p-5">
              {loadingText ? (
                <div className="text-ink-dull flex h-40 items-center justify-center gap-2 text-sm">
                  <SpinnerGap size={16} className="animate-spin" /> Loading preview…
                </div>
              ) : isMarkdown && renderRich ? (
                <SafeMarkdown content={textData?.content ?? ''} />
              ) : isCsv && renderRich && csvRows.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-white/[0.08] light:border-black/[0.08]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-white/[0.06] light:bg-black/[0.05] text-ink">
                      <tr>
                        {csvRows[0].map((cell, idx) => (
                          <th key={idx} className="whitespace-nowrap border-b border-white/[0.08] px-3 py-2 font-semibold">
                            {cell}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] light:divide-black/[0.05]">
                      {csvRows.slice(1).map((r, rIdx) => (
                        <tr key={rIdx} className="hover:bg-white/[0.03]">
                          {r.map((cell, cIdx) => (
                            <td key={cIdx} className="whitespace-nowrap px-3 py-1.5 text-ink-dull tabular-nums">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <pre
                  className={clsx(
                    'text-ink font-mono text-[12.5px] leading-relaxed',
                    wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto',
                  )}
                >
                  {textData?.content ?? ''}
                </pre>
              )}
            </div>
          </div>
        )}

        {!['image', 'video', 'audio', 'pdf', 'code', 'text'].includes(active.kind) && !isCbz && !isZip && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-4 px-4 text-center"
          >
            <FileIcon kind={active.kind} extension={active.extension} size={108} />
            <div className="space-y-1">
              <div className="text-ink break-words text-[16px] font-semibold tracking-[-0.01em]">{active.name}</div>
              <p className="text-ink-faint text-xs">Inline preview isn&apos;t available for this format.</p>
            </div>
            <a
              href={api.downloadUrl(active.path)}
              className="bg-accent hover:bg-accent-deep mt-1 flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-medium text-white transition-transform active:scale-95"
            >
              <DownloadSimple size={14} weight="bold" /> Download File
            </a>
          </div>
        )}

        {!isCbz && currentIdx >= 0 && currentIdx < navList.length - 1 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="glass-dock text-ink hover:scale-105 active:scale-95 hidden sm:flex absolute right-0 z-20 size-10 items-center justify-center rounded-full transition-transform"
            aria-label="Next item"
          >
            <CaretRight size={18} weight="bold" />
          </button>
        )}
      </div>
    </div>
  );
}

import { CaretLeft, CaretRight, DownloadSimple, Eye, SpinnerGap, X } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { EntryInfo, TextPreviewResponse } from '../lib/types';
import { FileIcon } from './FileIcon';
import { VideoPlayer } from './VideoPlayer';

interface PreviewModalProps {
  entry: EntryInfo | null;
  siblings: EntryInfo[];
  thumbnailsEnabled?: boolean;
  onClose: () => void;
  onChangeEntry: (entry: EntryInfo) => void;
}

export function PreviewModal({ entry, siblings, thumbnailsEnabled = true, onClose, onChangeEntry }: PreviewModalProps) {
  const [renderedEntry, setRenderedEntry] = useState<EntryInfo | null>(entry);
  const [shown, setShown] = useState(false);
  const [textData, setTextData] = useState<TextPreviewResponse | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [confirmedCodePath, setConfirmedCodePath] = useState<string | null>(null);

  // Smooth Quick Look open/close transition (keeps last entry mounted during fade-out)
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
  const navList = siblings.filter((e) => !e.isDir && ['image', 'video', 'audio', 'pdf', 'code', 'text'].includes(e.kind));
  const currentIdx = active ? navList.findIndex((e) => e.path === active.path) : -1;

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
  }, [entry?.path]);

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

  if (!active) return null;

  return (
    <div
      className={clsx(
        'preview-backdrop fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 px-3 sm:px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-5 bg-black/72 light:bg-slate-900/32 backdrop-blur-xl',
        shown ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
      onClick={onClose}
    >
      {/* Floating frosted top pill */}
      <div
        className={clsx(
          'preview-header glass-dock z-20 flex w-full max-w-4xl shrink-0 items-center justify-between gap-3 rounded-full px-2.5 py-1.5 pl-3.5',
          shown ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-2 scale-[0.96]',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <FileIcon kind={active.kind} extension={active.extension} size={22} />
          <div className="min-w-0">
            <div className="text-ink truncate text-[13.5px] font-semibold tracking-[-0.01em] leading-tight">
              {active.name}
            </div>
            <div className="text-ink-faint text-[11px] tabular-nums leading-tight">
              {formatBytes(active.sizeBytes)}
              {currentIdx >= 0 && ` · ${currentIdx + 1} / ${navList.length}`}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <a
            href={api.downloadUrl(active.path)}
            className="text-ink hover:bg-white/[0.1] light:hover:bg-black/[0.06] flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors"
            title="Download"
          >
            <DownloadSimple size={15} weight="bold" />
            <span className="hidden sm:inline">Download</span>
          </a>
          <button
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.1] light:hover:bg-black/[0.06] hover:text-ink flex size-8 items-center justify-center rounded-full transition-colors"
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
          shown ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-3 scale-[0.94]',
        )}
      >
        {currentIdx > 0 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="glass-dock text-ink hover:scale-105 active:scale-95 absolute left-1 sm:left-0 z-20 flex size-10 items-center justify-center rounded-full transition-transform"
            aria-label="Previous item"
          >
            <CaretLeft size={18} weight="bold" />
          </button>
        )}

        {active.kind === 'image' && (
          <img
            src={api.previewUrl(active.path)}
            alt={active.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full rounded-[22px] object-contain shadow-[0_24px_70px_rgba(0,0,0,0.45)]"
          />
        )}

        {active.kind === 'video' && (
          <div
            className="flex h-full w-full max-w-6xl items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <VideoPlayer entry={active} thumbnailsEnabled={thumbnailsEnabled} />
          </div>
        )}

        {active.kind === 'audio' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col items-center gap-5 px-4 text-center"
          >
            <FileIcon kind="audio" size={112} />
            <div className="max-w-full space-y-1">
              <div className="text-ink truncate text-[16px] font-semibold tracking-[-0.01em]">{active.name}</div>
              <div className="text-ink-faint text-xs tabular-nums">{formatBytes(active.sizeBytes)}</div>
            </div>
            <audio key={active.path} src={api.previewUrl(active.path)} controls autoPlay={!!entry} className="w-full" />
          </div>
        )}

        {active.kind === 'pdf' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-panel flex h-full w-full max-w-5xl overflow-hidden rounded-[24px] p-2"
          >
            <iframe
              src={api.previewUrl(active.path)}
              title={active.name}
              className="h-full w-full rounded-[16px] bg-white"
            />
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
                className="bg-accent hover:bg-accent-deep flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-medium text-white transition-transform active:scale-95"
              >
                <Eye size={14} weight="bold" /> Preview file
              </button>
              <a
                href={api.downloadUrl(active.path)}
                className="glass-card text-ink flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition-transform active:scale-95"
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
            <div className="glass-divider-b text-ink-faint flex items-center justify-between px-4 py-2.5 text-[11px] font-medium">
              <span className="font-mono uppercase tracking-[0.06em]">{textData?.language ?? active.extension}</span>
              <span className="tabular-nums">
                {textData ? `${textData.lineCount.toLocaleString()} lines${textData.truncated ? ' (truncated preview)' : ''}` : ''}
              </span>
            </div>
            <div className="no-scrollbar flex-1 overflow-auto p-5">
              {loadingText ? (
                <div className="text-ink-dull flex h-40 items-center justify-center gap-2 text-sm">
                  <SpinnerGap size={16} className="animate-spin" /> Loading preview…
                </div>
              ) : (
                <pre className="text-ink font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap break-words">
                  {textData?.content ?? ''}
                </pre>
              )}
            </div>
          </div>
        )}

        {!['image', 'video', 'audio', 'pdf', 'code', 'text'].includes(active.kind) && (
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
              className="bg-accent hover:bg-accent-deep mt-1 flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-medium text-white transition-transform active:scale-95"
            >
              <DownloadSimple size={14} weight="bold" /> Download File
            </a>
          </div>
        )}

        {currentIdx >= 0 && currentIdx < navList.length - 1 && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="glass-dock text-ink hover:scale-105 active:scale-95 absolute right-1 sm:right-0 z-20 flex size-10 items-center justify-center rounded-full transition-transform"
            aria-label="Next item"
          >
            <CaretRight size={18} weight="bold" />
          </button>
        )}
      </div>
    </div>
  );
}

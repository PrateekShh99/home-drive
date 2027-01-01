import {
  Archive,
  Calendar,
  Check,
  Copy,
  DownloadSimple,
  Eye,
  FolderOpen,
  Hash,
  Info,
  MapPin,
  PencilSimple,
  Play,
  PushPin,
  PushPinSlash,
  SpeakerHigh,
  SpinnerGap,
  Swap,
  Trash,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { FOLDER_COLORS, getFolderColorFilter, getFolderColorId } from '../lib/folderColors';
import { formatBytes, formatFullDate } from '../lib/format';
import { supportsThumbnail } from '../lib/sdIcons';
import { getEntryDisplayName } from '../lib/settings';
import type { AppSettings, DriveInfo, EntryInfo, HashResponse, RichMetadata } from '../lib/types';
import { FileIcon } from './FileIcon';

interface InspectorPanelProps {
  entry: EntryInfo | null;
  drives?: DriveInfo[];
  settings?: AppSettings;
  thumbnailsEnabled?: boolean;
  folderColors?: Record<string, string>;
  mobileOpen: boolean;
  onClose: () => void;
  onOpen: (entry: EntryInfo) => void;
  onPlayMiniAudio?: (entry: EntryInfo) => void;
  onTogglePin: (entry: EntryInfo) => Promise<void>;
  onSetFolderColor: (path: string, color: string | null) => Promise<void>;
  onRename: (entry: EntryInfo) => void;
  onMove: (entry: EntryInfo) => void;
  onCopy: (entry: EntryInfo) => void;
  onDelete: (entry: EntryInfo) => void;
  onRefresh?: () => void;
  onToast: (msg: string) => void;
}

export function InspectorPanel({
  entry,
  drives = [],
  settings,
  thumbnailsEnabled = true,
  folderColors,
  mobileOpen,
  onClose,
  onOpen,
  onPlayMiniAudio,
  onTogglePin,
  onSetFolderColor,
  onRename,
  onMove,
  onCopy,
  onDelete,
  onRefresh,
  onToast,
}: InspectorPanelProps) {
  const [hashRes, setHashRes] = useState<HashResponse | null>(null);
  const [hashing, setHashing] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'details'>('overview');
  const [failedThumbPath, setFailedThumbPath] = useState<string | null>(null);
  const [meta, setMeta] = useState<RichMetadata | null>(null);
  const [metaLoading, setMetaLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);

  // Mobile sheet swipe-down-to-dismiss
  const dragStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

  const thumbFailed = !!entry && failedThumbPath === entry.path;

  useEffect(() => {
    if (!mobileOpen) setDragY(0);
  }, [mobileOpen]);

  useEffect(() => {
    setHashRes(null);
    setHashing(false);
    setCopiedPath(false);
    setMeta(null);
    setMetaLoading(false);
    setExtracting(false);

    if (!entry || !thumbnailsEnabled) return;
    let active = true;
    setMetaLoading(true);

    api
      .getMetadata(entry.path)
      .then((res) => {
        if (active && res.category !== 'none') setMeta(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setMetaLoading(false);
      });

    return () => {
      active = false;
    };
  }, [entry?.path, thumbnailsEnabled]);

  const computeHash = async () => {
    if (!entry || entry.isDir) return;
    setHashing(true);
    try {
      setHashRes(await api.hash(entry.path));
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Hash failed');
    } finally {
      setHashing(false);
    }
  };

  const copyPath = async () => {
    if (!entry) return;
    try {
      await navigator.clipboard.writeText(entry.path);
      setCopiedPath(true);
      onToast('Path copied');
      setTimeout(() => setCopiedPath(false), 1400);
    } catch {
      onToast('Could not copy path');
    }
  };

  const handleExtract = async () => {
    if (!entry) return;
    setExtracting(true);
    try {
      const res = await api.extractArchive(entry.path);
      onToast(`Extracted ${res.extractedFiles} ${res.extractedFiles === 1 ? 'file' : 'files'}`);
      onRefresh?.();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Extract failed');
    } finally {
      setExtracting(false);
    }
  };

  const onHandleTouchStart = (e: React.TouchEvent) => {
    dragStartY.current = e.touches[0]?.clientY ?? null;
  };
  const onHandleTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null) return;
    const dy = (e.touches[0]?.clientY ?? dragStartY.current) - dragStartY.current;
    setDragY(dy > 0 ? dy : 0);
  };
  const onHandleTouchEnd = () => {
    if (dragY > 90) {
      setDragY(0);
      dragStartY.current = null;
      onClose();
    } else {
      setDragY(0);
      dragStartY.current = null;
    }
  };

  if (!entry) return null;

  const isZip = !entry.isDir && entry.extension?.toLowerCase() === 'zip';

  const panelInner = (isMobileSheet: boolean) => (
    <div
      className={clsx(
        'flex h-full flex-col overflow-hidden',
        isMobileSheet ? 'glass-panel rounded-[26px]' : 'glass-panel rounded-[24px]',
      )}
    >
      {/* Mobile swipe-down grabber pill */}
      {isMobileSheet && (
        <div
          className="flex shrink-0 cursor-grab items-center justify-center pt-2.5 pb-1 active:cursor-grabbing touch-none"
          onTouchStart={onHandleTouchStart}
          onTouchMove={onHandleTouchMove}
          onTouchEnd={onHandleTouchEnd}
        >
          <span className="h-1 w-10 rounded-full bg-white/25 light:bg-black/20" />
        </div>
      )}

      {/* Exact h-14 (56px) on desktop matching Sidebar & AddressBar headers */}
      <div
        className={clsx(
          'glass-divider-b flex shrink-0 items-center gap-2 px-3',
          isMobileSheet ? 'h-12 pb-1' : 'h-14',
        )}
      >
        <div className="flex flex-1 rounded-full border border-white/[0.06] light:border-black/[0.06] bg-white/[0.05] light:bg-black/[0.04] p-0.5 text-xs font-medium">
          <button
            onClick={() => setActiveTab('overview')}
            className={clsx(
              'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full transition-all',
              activeTab === 'overview'
                ? 'bg-white/[0.12] light:bg-white text-ink shadow-sm'
                : 'text-ink-dull hover:text-ink',
            )}
          >
            <Info size={13} weight="bold" /> Overview
          </button>
          <button
            onClick={() => setActiveTab('details')}
            className={clsx(
              'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full transition-all',
              activeTab === 'details'
                ? 'bg-white/[0.12] light:bg-white text-ink shadow-sm'
                : 'text-ink-dull hover:text-ink',
            )}
          >
            <Hash size={13} weight="bold" /> Details
          </button>
        </div>
        <button
          onClick={onClose}
          className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-9 sm:size-8 shrink-0 items-center justify-center rounded-full transition-colors"
          aria-label="Close inspector"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto p-4 pb-6 space-y-5">
        {activeTab === 'overview' ? (
          <>
            {/* Preview — bare logo or clean frameless thumbnail */}
            <div
              onClick={() => onOpen(entry)}
              className="flex cursor-pointer items-center justify-center py-1"
            >
              {entry.kind === 'image' && thumbnailsEnabled ? (
                <img
                  src={api.thumbUrl(entry.path, 520)}
                  alt={entry.name}
                  className="max-h-[196px] max-w-full rounded-2xl object-contain"
                />
              ) : entry.kind === 'video' && thumbnailsEnabled ? (
                <div className="group relative flex w-full items-center justify-center">
                  {!thumbFailed ? (
                    <img
                      src={api.thumbUrl(entry.path, 560)}
                      alt={entry.name}
                      onError={() => setFailedThumbPath(entry.path)}
                      className="max-h-[196px] max-w-full rounded-2xl object-contain"
                    />
                  ) : (
                    <div className="py-2">
                      <FileIcon kind="video" extension={entry.extension} size={92} />
                    </div>
                  )}
                  <span className="absolute flex size-12 sm:size-11 items-center justify-center rounded-full bg-black/68 text-white shadow-lg ring-1 ring-white/20 transition-transform group-hover:scale-110">
                    <Play size={19} weight="fill" className="translate-x-[1px]" />
                  </span>
                </div>
              ) : entry.kind === 'audio' ? (
                <div
                  className="flex w-full flex-col items-center gap-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  {thumbnailsEnabled && !thumbFailed ? (
                    <img
                      src={api.thumbUrl(entry.path, 360)}
                      alt={entry.name}
                      onError={() => setFailedThumbPath(entry.path)}
                      className="size-32 rounded-2xl object-cover shadow-md"
                    />
                  ) : (
                    <FileIcon kind="audio" size={76} />
                  )}
                  {onPlayMiniAudio && (
                    <button
                      type="button"
                      onClick={() => onPlayMiniAudio(entry)}
                      className="bg-accent hover:bg-accent-deep flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white transition-transform active:scale-95"
                    >
                      <SpeakerHigh size={14} weight="bold" />
                      Play in mini player
                    </button>
                  )}
                </div>
              ) : thumbnailsEnabled && supportsThumbnail(entry.kind, entry.extension) && !thumbFailed ? (
                <img
                  src={api.thumbUrl(entry.path, 560)}
                  alt={entry.name}
                  onError={() => setFailedThumbPath(entry.path)}
                  className="max-h-[196px] max-w-full rounded-2xl object-contain"
                />
              ) : (
                <div className="py-2">
                  <FileIcon
                    kind={entry.kind}
                    extension={entry.extension}
                    size={92}
                    colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
                  />
                </div>
              )}
            </div>

            {/* Name & Actions */}
            <div className="space-y-1 text-center">
              <h4 className="text-ink break-words text-[14.5px] font-semibold tracking-[-0.01em] leading-snug">
                {meta?.title && (meta.category === 'ebook' || meta.category === 'audio')
                  ? meta.title
                  : settings
                    ? getEntryDisplayName(entry.path, entry.name, drives, settings)
                    : entry.name}
              </h4>
              <p className="text-ink-faint text-xs">
                {meta?.author && (meta.category === 'ebook' || meta.category === 'audio')
                  ? `${meta.author} · ${formatBytes(entry.sizeBytes)}`
                  : entry.isDir
                    ? meta?.category === 'folder' && meta.totalBytes !== undefined
                      ? `${meta.truncated ? '≥ ' : ''}${formatBytes(meta.totalBytes)} · ${(meta.fileCount ?? 0).toLocaleString()}${meta.truncated ? '+' : ''} ${(meta.fileCount ?? 0) === 1 ? 'file' : 'files'}`
                      : metaLoading
                        ? 'Folder · Calculating…'
                        : 'Folder'
                    : entry.extension
                      ? `${entry.extension.toUpperCase()} · ${formatBytes(entry.sizeBytes)}`
                      : formatBytes(entry.sizeBytes)}
              </p>

              <div className="flex items-center justify-center gap-1.5 pt-3">
                <button
                  onClick={() => onOpen(entry)}
                  className="bg-accent hover:bg-accent-deep flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] text-white transition-transform active:scale-95"
                  title={entry.isDir ? 'Open' : entry.kind === 'video' ? 'Play video' : 'Preview'}
                >
                  {entry.isDir ? (
                    <FolderOpen size={17} weight="bold" className="lg:size-[15px]" />
                  ) : entry.kind === 'video' ? (
                    <Play size={16} weight="fill" className="translate-x-[1px] lg:size-[14px]" />
                  ) : (
                    <Eye size={17} weight="bold" className="lg:size-[15px]" />
                  )}
                </button>
                <a
                  href={api.downloadUrl(entry.path)}
                  className="glass-card text-ink flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] transition-transform active:scale-95"
                  title={entry.isDir ? 'Download ZIP' : 'Download'}
                >
                  <DownloadSimple size={17} weight="bold" className="lg:size-[15px]" />
                </a>
                {entry.isDir ? (
                  <button
                    onClick={() => onTogglePin(entry)}
                    className={clsx(
                      'flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] border transition-transform active:scale-95',
                      entry.isPinned
                        ? 'border-accent/40 bg-accent/18 text-accent'
                        : 'glass-card text-ink-dull hover:text-ink',
                    )}
                    title={entry.isPinned ? 'Unpin' : 'Pin folder'}
                  >
                    {entry.isPinned ? (
                      <PushPinSlash size={17} weight="bold" className="lg:size-[15px]" />
                    ) : (
                      <PushPin size={17} weight="bold" className="lg:size-[15px]" />
                    )}
                  </button>
                ) : (
                  <button
                    onClick={() => onCopy(entry)}
                    className="glass-card text-ink-dull hover:text-ink flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] transition-transform active:scale-95"
                    title="Copy"
                  >
                    <Copy size={17} weight="bold" className="lg:size-[15px]" />
                  </button>
                )}
                <button
                  onClick={() => onRename(entry)}
                  className="glass-card text-ink-dull hover:text-ink flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] transition-transform active:scale-95"
                  title="Rename"
                >
                  <PencilSimple size={17} weight="bold" className="lg:size-[15px]" />
                </button>
                <button
                  onClick={() => onMove(entry)}
                  className="glass-card text-ink-dull hover:text-ink flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] transition-transform active:scale-95"
                  title="Move"
                >
                  <Swap size={17} weight="bold" className="lg:size-[15px]" />
                </button>
                <button
                  onClick={() => onDelete(entry)}
                  className="flex size-10 lg:size-8 items-center justify-center rounded-xl lg:rounded-[10px] border border-rose-500/25 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-transform active:scale-95"
                  title="Delete"
                >
                  <Trash size={17} weight="bold" className="lg:size-[15px]" />
                </button>
              </div>

              {isZip && (
                <div className="pt-2 flex justify-center">
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={handleExtract}
                    className="glass-card text-ink flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-medium hover:bg-white/[0.1] disabled:opacity-60 transition-transform active:scale-95"
                  >
                    {extracting ? <SpinnerGap size={14} className="animate-spin" /> : <Archive size={14} weight="bold" />}
                    {extracting ? 'Extracting…' : 'Extract Here'}
                  </button>
                </div>
              )}

              {entry.isDir && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-2 pt-3">
                  {FOLDER_COLORS.map((c) => {
                    const active = getFolderColorId(entry.path, folderColors) === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSetFolderColor(entry.path, c.id === 'blue' ? null : c.id)}
                        className={clsx(
                          'size-7 sm:size-5 rounded-full transition-transform hover:scale-110 active:scale-95',
                          active
                            ? 'ring-2 ring-white light:ring-slate-900 ring-offset-2 ring-offset-[var(--color-sidebar)]'
                            : 'opacity-80 hover:opacity-100',
                        )}
                        style={{ backgroundColor: c.swatch }}
                        title={`${c.label} folder`}
                        aria-label={`Set folder color to ${c.label}`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            <MetadataSection meta={meta} />

            <div className="glass-divider-t pt-4 space-y-2.5 text-xs">
              <div className="text-ink-faint flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                <Calendar size={12} weight="bold" /> Dates
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between gap-3 py-0.5">
                  <span className="text-ink-faint">Modified</span>
                  <span className="text-ink text-right">{formatFullDate(entry.modifiedAt)}</span>
                </div>
                <div className="flex justify-between gap-3 py-0.5">
                  <span className="text-ink-faint">Created</span>
                  <span className="text-ink text-right">{formatFullDate(entry.createdAt)}</span>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="glass-card space-y-2.5 rounded-2xl p-3.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <span className="text-ink-faint">Path</span>
                <button
                  onClick={copyPath}
                  className="text-ink hover:text-accent flex max-w-[190px] items-center gap-1 text-right font-mono text-[10.5px]"
                >
                  <span className="truncate">{entry.path}</span>
                  {copiedPath ? <Check size={11} className="text-emerald-400 shrink-0" /> : <Copy size={11} className="shrink-0 opacity-60" />}
                </button>
              </div>
              {!entry.isDir && (
                <>
                  <div className="flex justify-between gap-3">
                    <span className="text-ink-faint">Bytes</span>
                    <span className="text-ink font-mono text-[11px] tabular-nums">
                      {entry.sizeBytes.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-ink-faint">MIME</span>
                    <span className="text-ink-dull max-w-[175px] truncate font-mono text-[10.5px]">
                      {entry.mime}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between gap-3">
                <span className="text-ink-faint">Read-only</span>
                <span className="text-ink">{entry.readonly ? 'Yes' : 'No'}</span>
              </div>
            </div>

            {!entry.isDir && (
              hashRes ? (
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-wider text-emerald-400">
                    <span>{hashRes.algorithm}</span>
                    <span className="font-mono font-normal opacity-80">{hashRes.elapsedMs.toFixed(1)} ms</span>
                  </div>
                  <div className="break-all font-mono text-[10.5px] text-emerald-200">{hashRes.hash}</div>
                </div>
              ) : (
                <button
                  onClick={computeHash}
                  disabled={hashing}
                  className="glass-card text-ink flex w-full items-center justify-center gap-2 rounded-2xl py-3 sm:py-2.5 text-xs font-medium"
                >
                  {hashing ? <SpinnerGap size={14} className="animate-spin" /> : <Hash size={14} weight="bold" />}
                  {hashing ? 'Computing…' : 'Compute BLAKE3 Hash'}
                </button>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-full w-[264px]">
        {panelInner(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end p-2.5 lg:hidden safe-pb">
          <div className="absolute inset-0 bg-black/55" onClick={onClose} />
          <div
            className={clsx(
              'relative z-10 flex max-h-[84dvh] flex-col',
              dragY === 0 ? 'animate-sd-sheet transition-transform duration-200' : '',
            )}
            style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
          >
            {panelInner(true)}
          </div>
        </div>
      )}
    </>
  );
}

function fmtDuration(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(r).padStart(2, '0')}s`;
  return `${r}s`;
}

function MetaRow({ label, value, href }: { label: string; value?: string | number | null; href?: string }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div className="flex items-start justify-between gap-3 py-0.5">
      <span className="text-ink-faint shrink-0">{label}</span>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent hover:underline flex items-center justify-end gap-1 text-right break-words min-w-0 tabular-nums"
        >
          <MapPin size={12} weight="fill" className="shrink-0" />
          <span>{value}</span>
        </a>
      ) : (
        <span className="text-ink text-right break-words min-w-0 tabular-nums">{value}</span>
      )}
    </div>
  );
}

function MetadataSection({ meta }: { meta: RichMetadata | null }) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [meta?.title, meta?.description, meta?.category]);

  if (!meta || meta.category === 'none') return null;

  const heading: Record<RichMetadata['category'], string> = {
    ebook: 'Book Info',
    video: 'Video Info',
    audio: 'Audio Info',
    image: 'Photo Info',
    archive: 'Archive',
    code: 'Source',
    folder: 'Folder Info',
    none: '',
  };

  const rows: { label: string; value?: string | number | null; href?: string }[] = [];

  if (meta.category === 'ebook') {
    rows.push(
      { label: 'Author', value: meta.author },
      { label: 'Series', value: meta.series },
      { label: 'Pages', value: meta.pages ? meta.pages.toLocaleString() : undefined },
      { label: 'Chapters', value: meta.chapters },
      { label: 'Year', value: meta.year },
      { label: 'Publisher', value: meta.publisher },
      { label: 'Genre', value: meta.genre },
      { label: 'Language', value: meta.language },
      { label: 'ISBN', value: meta.isbn },
    );
  } else if (meta.category === 'video') {
    rows.push(
      { label: 'Title', value: meta.title },
      { label: 'Year', value: meta.year },
      { label: 'Director', value: meta.author },
      { label: 'Genre', value: meta.genre },
      { label: 'Duration', value: meta.durationSeconds ? fmtDuration(meta.durationSeconds) : undefined },
      {
        label: 'Resolution',
        value: meta.width && meta.height ? `${meta.width} × ${meta.height}` : undefined,
      },
      { label: 'Frame rate', value: meta.fps },
      { label: 'Video', value: meta.videoCodec },
      {
        label: 'Audio',
        value: meta.audioCodec
          ? `${meta.audioCodec}${meta.audioChannels ? ` · ${meta.audioChannels}ch` : ''}${meta.audioTrackCount && meta.audioTrackCount > 1 ? ` (${meta.audioTrackCount} tracks)` : ''}`
          : undefined,
      },
      { label: 'Subtitles', value: meta.subtitleCount ? `${meta.subtitleCount} tracks` : undefined },
      { label: 'Bitrate', value: meta.bitRate ? `${(meta.bitRate / 1_000_000).toFixed(1)} Mbps` : undefined },
    );
  } else if (meta.category === 'audio') {
    rows.push(
      { label: 'Artist', value: meta.artist },
      { label: 'Album', value: meta.album },
      { label: 'Track', value: meta.track },
      { label: 'Year', value: meta.year },
      { label: 'Genre', value: meta.genre },
      { label: 'Duration', value: meta.durationSeconds ? fmtDuration(meta.durationSeconds) : undefined },
      { label: 'Codec', value: meta.audioCodec },
      { label: 'Sample rate', value: meta.sampleRate ? `${(meta.sampleRate / 1000).toFixed(1)} kHz` : undefined },
      { label: 'Bitrate', value: meta.bitRate ? `${Math.round(meta.bitRate / 1000)} kbps` : undefined },
    );
  } else if (meta.category === 'image') {
    const mp = meta.width && meta.height ? (meta.width * meta.height) / 1_000_000 : 0;
    const gpsHref = meta.gps
      ? `https://maps.google.com/?q=${encodeURIComponent(meta.gps)}`
      : undefined;
    rows.push(
      {
        label: 'Dimensions',
        value:
          meta.width && meta.height
            ? `${meta.width} × ${meta.height}${mp >= 0.5 ? ` (${mp.toFixed(1)} MP)` : ''}`
            : undefined,
      },
      { label: 'Camera', value: meta.camera },
      { label: 'Lens', value: meta.lens },
      { label: 'Exposure', value: [meta.aperture, meta.shutterSpeed, meta.iso].filter(Boolean).join(' · ') || undefined },
      { label: 'Focal length', value: meta.focalLength },
      { label: 'Taken', value: meta.dateTaken },
      { label: 'Location', value: meta.gps, href: gpsHref },
    );
  } else if (meta.category === 'archive') {
    rows.push(
      { label: 'Items', value: meta.itemCount?.toLocaleString() },
      { label: 'Uncompressed', value: meta.uncompressedBytes ? formatBytes(meta.uncompressedBytes) : undefined },
    );
  } else if (meta.category === 'code') {
    rows.push(
      { label: 'Language', value: meta.language },
      { label: 'Lines', value: meta.lineCount?.toLocaleString() },
      { label: 'Words', value: meta.wordCount?.toLocaleString() },
    );
  } else if (meta.category === 'folder') {
    const suffix = meta.truncated ? '+' : '';
    rows.push(
      {
        label: 'Size',
        value:
          meta.totalBytes !== undefined
            ? `${meta.truncated ? '≥ ' : ''}${formatBytes(meta.totalBytes)}`
            : undefined,
      },
      {
        label: 'Files',
        value: meta.fileCount !== undefined ? `${meta.fileCount.toLocaleString()}${suffix}` : undefined,
      },
      {
        label: 'Folders',
        value: meta.folderCount ? `${meta.folderCount.toLocaleString()}${suffix}` : undefined,
      },
    );
  }

  const visibleRows = rows.filter((r) => r.value !== undefined && r.value !== null && r.value !== '');
  if (visibleRows.length === 0 && !meta.description) return null;

  return (
    <div className="glass-divider-t pt-4 space-y-2.5 text-xs">
      <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
        {heading[meta.category]}
      </div>

      {visibleRows.length > 0 && (
        <div className="space-y-1">
          {visibleRows.map((r) => (
            <MetaRow key={r.label} label={r.label} value={r.value} href={r.href} />
          ))}
        </div>
      )}

      {meta.description && (
        <div className="pt-1">
          <p
            className={clsx(
              'text-ink-dull text-[11.5px] leading-relaxed',
              !expanded && 'line-clamp-4',
            )}
          >
            {meta.description}
          </p>
          {meta.description.length > 180 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-accent mt-1 text-[11px] font-medium hover:underline"
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

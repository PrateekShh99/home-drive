import {
  ArrowClockwise,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CaretRight,
  Check,
  Cloud,
  DotsThree,
  Play,
  PushPin,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { memo, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatRelativeDate } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { getDriveIconSrc, sdIcons, supportsThumbnail } from '../lib/sdIcons';
import {
  formatEntryLabel,
  getDefaultCloudWebUrl,
  getDriveAlias,
  getDriveLink,
} from '../lib/settings';
import { useIsDarkTheme } from '../lib/theme';
import type {
  AppSettings,
  DriveInfo,
  EntryInfo,
  FolderBlueprint,
  SortDir,
  SortField,
  ViewMode,
} from '../lib/types';
import { FileIcon } from './FileIcon';

type GridDensity = 'compact' | 'comfortable' | 'large';

interface ExplorerViewProps {
  entries: EntryInfo[];
  viewMode: ViewMode;
  sortField: SortField;
  sortDir: SortDir;
  selectedPaths: Set<string>;
  loading: boolean;
  thumbnailsEnabled?: boolean;
  folderColors?: Record<string, string>;
  gridDensity?: GridDensity;
  showExtensions?: boolean;
  multiSelectMode?: boolean;
  activeDrive?: DriveInfo | null;
  settings?: AppSettings;
  folderBlueprint?: FolderBlueprint;
  onSort: (field: SortField) => void;
  onSelect: (entry: EntryInfo, multi?: boolean) => void;
  onOpen: (entry: EntryInfo) => void;
  onContextOpen: (entry: EntryInfo) => void;
  onRefresh?: () => void;
  onOpenCloudSettings?: () => void;
}

const GRID_DENSITY_STYLES: Record<GridDensity, { cols: string; icon: number; label: string }> = {
  compact: {
    cols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-x-2.5 gap-y-4',
    icon: 48,
    label: 'text-[11.5px]',
  },
  comfortable: {
    cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-3 gap-y-5 sm:gap-x-4 sm:gap-y-6',
    icon: 58,
    label: 'text-[12.5px]',
  },
  large: {
    cols: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5',
    icon: 72,
    label: 'text-[13.5px]',
  },
};

const PORTRAIT_DENSITY_COLS: Record<GridDensity, string> = {
  compact: '[grid-template-columns:repeat(auto-fill,minmax(108px,1fr))] gap-x-3 gap-y-4',
  comfortable: '[grid-template-columns:repeat(auto-fill,minmax(132px,1fr))] gap-x-4 gap-y-6',
  large: '[grid-template-columns:repeat(auto-fill,minmax(168px,1fr))] gap-x-5 gap-y-7',
};

const SQUARE_DENSITY_COLS: Record<GridDensity, string> = {
  compact: '[grid-template-columns:repeat(auto-fill,minmax(112px,1fr))] gap-x-3 gap-y-4',
  comfortable: '[grid-template-columns:repeat(auto-fill,minmax(144px,1fr))] gap-x-4 gap-y-6',
  large: '[grid-template-columns:repeat(auto-fill,minmax(184px,1fr))] gap-x-5 gap-y-7',
};

function getExtChipColor(ext: string): string {
  const e = ext.toLowerCase();
  if (e === 'pdf') return '#e11d48';
  if (e === 'md' || e === 'mdx' || e === 'markdown') return '#3b82f6';
  if (e === 'csv' || e === 'tsv' || e === 'xls' || e === 'xlsx' || e === 'ods') return '#10b981';
  if (e === 'doc' || e === 'docx' || e === 'odt' || e === 'rtf') return '#2563eb';
  if (e === 'epub' || e === 'mobi' || e === 'azw3' || e === 'cbz') return '#8b5cf6';
  if (e === 'zip' || e === 'rar' || e === '7z' || e === 'tar' || e === 'gz') return '#f59e0b';
  return '#64748b';
}

const MEDIA_DENSITY_COLS: Record<GridDensity, string> = {
  compact: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7 xl:grid-cols-8 gap-1.5',
  comfortable: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2',
  large: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3',
};

function SelectBadge({ selected }: { selected: boolean }) {
  return (
    <span
      className={clsx(
        'flex size-6 items-center justify-center rounded-full border shrink-0 transition-colors duration-150',
        selected
          ? 'bg-accent border-accent text-white shadow-sm'
          : 'bg-black/48 light:bg-white/90 border-white/55 light:border-slate-400/60 text-transparent',
      )}
    >
      <Check size={12} weight="bold" />
    </span>
  );
}

/**
 * Full-bleed Apple TV / iOS Files style cover thumbnail for grid cards.
 * Videos and images fill the entire aspect-[16/10] frame (no tiny boxed thumbnails!).
 * Folders and non-visual files sit centered inside the same softly tinted frame so rows align cleanly.
 */
const CardMedia = memo(function CardMedia({
  entry,
  iconSize,
  enabled = true,
  colorFilter,
  fillSquare = false,
  aspect = 'wide',
  showAudioPlay = false,
}: {
  entry: EntryInfo;
  iconSize: number;
  enabled?: boolean;
  colorFilter?: string;
  fillSquare?: boolean;
  aspect?: 'wide' | 'portrait' | 'square';
  showAudioPlay?: boolean;
}) {
  const ext = (entry.extension || '').toLowerCase();
  const isBookLike = ext === 'epub' || ext === 'cbz' || ext === 'pdf' || ext === 'mobi' || ext === 'azw3';
  const isVisual =
    entry.kind === 'video' ||
    entry.kind === 'image' ||
    entry.kind === 'pdf' ||
    entry.kind === 'audio' ||
    isBookLike;
  const canThumb = enabled && supportsThumbnail(entry.kind, entry.extension);
  const primarySrc = canThumb ? api.thumbUrl(entry.path, fillSquare ? 480 : 520) : null;
  const fallbackSrc =
    enabled &&
    entry.kind === 'image' &&
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'ico', 'bmp', 'avif'].includes(ext)
      ? api.previewUrl(entry.path)
      : null;

  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedPrimary, setFailedPrimary] = useState<string | null>(null);
  const [failedFallback, setFailedFallback] = useState<string | null>(null);

  const activeSrc = !primarySrc
    ? null
    : failedPrimary === primarySrc
      ? fallbackSrc && failedFallback !== fallbackSrc
        ? fallbackSrc
        : null
      : primarySrc;

  const loaded = !!activeSrc && loadedSrc === activeSrc;

  const onImgError = () => {
    if (activeSrc === primarySrc && primarySrc) setFailedPrimary(primarySrc);
    else if (activeSrc === fallbackSrc && fallbackSrc) setFailedFallback(fallbackSrc);
    setLoadedSrc(null);
  };

  const useBookFrame = loaded && !entry.isDir && (aspect === 'portrait' || aspect === 'square');
  const aspectClass = fillSquare
    ? 'h-full rounded-none'
    : aspect === 'portrait'
      ? 'aspect-[2/3] rounded-[10px]'
      : aspect === 'square'
        ? 'aspect-square rounded-[12px]'
        : 'aspect-[16/10] rounded-[16px]';

  // Only real video files (never series/folders!) or audio files in Music blueprint show Play badge
  const showPlay =
    (!entry.isDir && entry.kind === 'video') ||
    (showAudioPlay && !entry.isDir && entry.kind === 'audio');

  return (
    <div
      className={clsx(
        'relative flex w-full items-center justify-center overflow-hidden',
        aspectClass,
        useBookFrame && 'book-cover-frame',
        loaded
          ? 'bg-transparent'
          : 'bg-white/[0.045] light:bg-black/[0.035] outline outline-1 -outline-offset-1 outline-white/10 light:outline-black/10',
      )}
    >
      <FileIcon
        kind={entry.kind}
        extension={entry.extension}
        size={iconSize}
        colorFilter={colorFilter}
        className={loaded ? 'opacity-0' : undefined}
      />

      {activeSrc && (
        <img
          src={activeSrc}
          alt={entry.name}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoadedSrc(activeSrc)}
          onError={onImgError}
          className={clsx(
            'absolute inset-0 h-full w-full transition-opacity duration-150',
            isVisual ? 'object-cover' : 'object-contain p-2',
            !loaded && 'opacity-0',
          )}
        />
      )}

      {/* Play indicator sits neatly INSIDE the bottom-right corner — never on folders/series */}
      {showPlay && (
        <div className="pointer-events-none absolute bottom-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/68 text-white shadow-sm ring-1 ring-white/20">
          <Play size={11} weight="fill" className="translate-x-[0.5px]" />
        </div>
      )}
    </div>
  );
});

const ListThumb = memo(function ListThumb({
  entry,
  enabled = true,
  colorFilter,
}: {
  entry: EntryInfo;
  enabled?: boolean;
  colorFilter?: string;
}) {
  const canThumb = enabled && supportsThumbnail(entry.kind, entry.extension);
  const src = canThumb ? api.thumbUrl(entry.path, 128) : null;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={clsx(
        'relative flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] pointer-events-none',
        loaded && !failed
          ? 'bg-transparent'
          : 'bg-white/[0.04] light:bg-black/[0.04] outline outline-1 -outline-offset-1 outline-white/10 light:outline-black/10',
      )}
    >
      <FileIcon
        kind={entry.kind}
        extension={entry.extension}
        size={24}
        colorFilter={colorFilter}
        className={loaded && !failed ? 'opacity-0' : undefined}
      />
      {src && !failed && (
        <img
          src={src}
          alt={entry.name}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={clsx(
            'absolute inset-0 h-full w-full object-cover transition-opacity duration-150',
            !loaded && 'opacity-0',
          )}
        />
      )}
    </div>
  );
});

function LoadingSkeleton({ viewMode, gridDensity }: { viewMode: ViewMode; gridDensity: GridDensity }) {
  if (viewMode === 'list') {
    return (
      <div className="space-y-1.5 p-3">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-14 sm:h-12 rounded-2xl bg-white/[0.04] light:bg-black/[0.04] animate-pulse" />
        ))}
      </div>
    );
  }
  const style = GRID_DENSITY_STYLES[gridDensity];
  return (
    <div className={clsx('grid p-3.5 sm:p-6', style.cols)}>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <div className="aspect-[16/10] w-full rounded-[16px] bg-white/[0.05] light:bg-black/[0.05] animate-pulse" />
          <div className="h-3.5 w-3/4 rounded bg-white/[0.05] light:bg-black/[0.05] animate-pulse" />
          <div className="h-2.5 w-1/3 rounded bg-white/[0.03] light:bg-black/[0.04] animate-pulse" />
        </div>
      ))}
    </div>
  );
}

function ColumnView({
  entries,
  selectedPaths,
  folderColors,
  showExtensions,
  onSelect,
  onOpen,
  onContextOpen,
}: {
  entries: EntryInfo[];
  selectedPaths: Set<string>;
  folderColors?: Record<string, string>;
  showExtensions: boolean;
  onSelect: (entry: EntryInfo) => void;
  onOpen: (entry: EntryInfo) => void;
  onContextOpen: (entry: EntryInfo) => void;
}) {
  const [subColumns, setSubColumns] = useState<{ path: string; entries: EntryInfo[] }[]>([]);
  const [loadingCol, setLoadingCol] = useState<string | null>(null);

  useEffect(() => {
    setSubColumns([]);
  }, [entries]);

  const handleClick = async (entry: EntryInfo, colIndex: number) => {
    onSelect(entry);
    if (!entry.isDir) {
      setSubColumns((prev) => prev.slice(0, colIndex + 1));
      return;
    }
    setLoadingCol(entry.path);
    try {
      const res = await api.listDir(entry.path, 'name', 'asc', false);
      setSubColumns((prev) => [...prev.slice(0, colIndex + 1), { path: entry.path, entries: res.entries }]);
    } catch {
      // ignore unreadable dirs
    } finally {
      setLoadingCol(null);
    }
  };

  const renderCol = (items: EntryInfo[], colIndex: number, key: string) => (
    <div
      key={key}
      className="glass-divider-r scroll-smooth-touch h-full w-[240px] sm:w-[260px] shrink-0 overflow-y-auto p-2 pb-28 md:pb-4 space-y-0.5"
    >
      {items.length === 0 && (
        <div className="text-ink-faint px-3 py-8 text-center text-xs">Empty</div>
      )}
      {items.map((item) => {
        const selected = selectedPaths.has(item.path);
        const expanded = subColumns[colIndex + 1]?.path === item.path;
        return (
          <button
            key={item.path}
            onClick={() => {
              if (item.isDir) {
                void handleClick(item, colIndex);
              } else {
                onOpen(item);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              onContextOpen(item);
            }}
            className={clsx(
              'flex h-11 sm:h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[13.5px] transition-colors duration-150',
              selected || expanded
                ? 'bg-accent text-white font-medium'
                : 'text-ink hover:bg-white/[0.06] light:hover:bg-black/[0.04]',
            )}
          >
            <FileIcon
              kind={item.kind}
              extension={item.extension}
              size={20}
              colorFilter={item.isDir ? getFolderColorFilter(item.path, folderColors) : undefined}
            />
            <span className="flex-1 truncate">{formatEntryLabel(item.name, item.isDir, showExtensions)}</span>
            {item.isDir && (
              <CaretRight
                size={12}
                weight="bold"
                className={selected || expanded ? 'text-white/80' : 'text-ink-faint'}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="flex h-full overflow-x-auto pb-0">
      {renderCol(entries, -1, 'root-col')}
      {subColumns.map((col, idx) => renderCol(col.entries, idx, col.path))}
      {loadingCol && (
        <div className="text-ink-faint flex w-[180px] shrink-0 items-center justify-center text-xs">
          Loading…
        </div>
      )}
    </div>
  );
}

export function ExplorerView({
  entries,
  viewMode,
  sortField,
  sortDir,
  selectedPaths,
  loading,
  thumbnailsEnabled = true,
  folderColors,
  gridDensity = 'comfortable',
  showExtensions = true,
  multiSelectMode = false,
  activeDrive,
  settings,
  folderBlueprint = 'files',
  onSort,
  onSelect,
  onOpen,
  onContextOpen,
  onRefresh,
  onOpenCloudSettings,
}: ExplorerViewProps) {
  const dark = useIsDarkTheme();
  const density = GRID_DENSITY_STYLES[gridDensity] ?? GRID_DENSITY_STYLES.comfortable;

  // Right-click = preview/inspector pane; single left-click = open file / folder (multi-select via Ctrl/Cmd or Select toggle)
  const handleContextMenu = (entry: EntryInfo, e: React.MouseEvent) => {
    e.preventDefault();
    onContextOpen(entry);
  };

  const handleItemClick = (entry: EntryInfo, e: React.MouseEvent) => {
    if (multiSelectMode) {
      onSelect(entry, true);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      onSelect(entry, true);
    } else {
      onOpen(entry);
    }
  };

  if (loading) return <LoadingSkeleton viewMode={viewMode} gridDensity={gridDensity} />;

  if (entries.length === 0) {
    if (activeDrive?.isCloud && settings) {
      const alias = getDriveAlias(activeDrive, settings);
      const extUrl = getDriveLink(activeDrive, settings) ?? getDefaultCloudWebUrl(activeDrive);
      const unmounted = activeDrive.isMounted === false;
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 pb-28 text-center">
          <img
            src={getDriveIconSrc(activeDrive, dark)}
            alt=""
            className="size-16 shrink-0 object-contain drop-shadow-md"
            draggable={false}
          />
          <div className="space-y-1.5 max-w-sm">
            <div className="text-ink text-[16px] font-semibold">
              {unmounted ? `${alias} isn't mounted yet` : `${alias} is empty`}
            </div>
            <p className="text-ink-faint text-xs leading-relaxed">
              {unmounted
                ? 'No active rclone mount was detected at this folder. Open it in your browser, refresh after mounting, or copy the setup command.'
                : 'No files are visible in this folder yet. Refresh or open the web app.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                className="glass-card text-ink flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium active:scale-95"
              >
                <ArrowClockwise size={14} weight="bold" /> Refresh
              </button>
            )}
            {extUrl && (
              <a
                href={extUrl}
                target="_blank"
                rel="noreferrer"
                className="bg-accent hover:bg-accent-deep flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white active:scale-95"
              >
                <ArrowSquareOut size={14} weight="bold" /> Open {alias}
              </a>
            )}
            {onOpenCloudSettings && (
              <button
                type="button"
                onClick={onOpenCloudSettings}
                className="glass-card text-ink flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium active:scale-95"
              >
                <Cloud size={14} weight="bold" /> Link rclone
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 pb-28 text-center">
        <img src={sdIcons.folder(dark)} alt="" className="size-16 opacity-60 object-contain" />
        <div className="text-ink text-[15px] font-medium">Empty folder</div>
        <p className="text-ink-faint max-w-xs text-xs leading-relaxed">
          Drop files here or use Upload to add items.
        </p>
      </div>
    );
  }

  if (viewMode === 'columns') {
    return (
      <ColumnView
        entries={entries}
        selectedPaths={selectedPaths}
        folderColors={folderColors}
        showExtensions={showExtensions}
        onSelect={(e) => onSelect(e, false)}
        onOpen={onOpen}
        onContextOpen={onContextOpen}
      />
    );
  }

  const effectiveViewMode: ViewMode =
    viewMode === 'grid' && folderBlueprint === 'photos'
      ? 'media'
      : viewMode === 'grid' && folderBlueprint === 'docs'
        ? 'list'
        : viewMode;
  const isDocsBlueprint = folderBlueprint === 'docs' && viewMode === 'grid';

  if (effectiveViewMode === 'media') {
    const dirEntries = folderBlueprint === 'photos' ? entries.filter((e) => e.isDir) : [];
    const fileEntries = folderBlueprint === 'photos' ? entries.filter((e) => !e.isDir) : entries;
    return (
      <div className="scroll-smooth-touch h-full overflow-y-auto px-3 pt-2 pb-28 md:p-4 md:pb-8 space-y-5">
        {dirEntries.length > 0 && (
          <div className={clsx('grid', density.cols)}>
            {dirEntries.map((entry) => {
              const selected = selectedPaths.has(entry.path);
              return (
                <div
                  key={entry.path}
                  onClick={(e) => handleItemClick(entry, e)}
                  onContextMenu={(e) => handleContextMenu(entry, e)}
                  className={clsx(
                    'cv-grid-item group relative self-start flex flex-col gap-2 rounded-[20px] p-1.5 cursor-pointer select-none transition-colors duration-150',
                    selected
                      ? 'bg-accent/[0.14] ring-1 ring-inset ring-accent/50'
                      : 'hover:bg-white/[0.04] light:hover:bg-black/[0.025]',
                  )}
                >
                  <div className="relative w-full">
                    <CardMedia
                      entry={entry}
                      iconSize={density.icon}
                      aspect="wide"
                      enabled={thumbnailsEnabled}
                      colorFilter={getFolderColorFilter(entry.path, folderColors)}
                    />
                    {multiSelectMode ? (
                      <div className="absolute top-2 left-2 z-10">
                        <SelectBadge selected={selected} />
                      </div>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onContextOpen(entry);
                        }}
                        className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full bg-black/58 light:bg-white/85 text-white light:text-slate-800 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/80 light:hover:bg-white transition-opacity duration-150"
                        aria-label="Item options"
                      >
                        <DotsThree size={15} weight="bold" />
                      </button>
                    )}
                  </div>
                  <div className="px-1 pb-0.5">
                    <div className={clsx('text-ink line-clamp-2 [overflow-wrap:anywhere] leading-[1.3] font-medium', density.label, selected && 'font-semibold')}>
                      {formatEntryLabel(entry.name, true, showExtensions)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {fileEntries.length > 0 && (
          <div className={clsx('grid', MEDIA_DENSITY_COLS[gridDensity] ?? MEDIA_DENSITY_COLS.comfortable)}>
            {fileEntries.map((entry) => {
              const selected = selectedPaths.has(entry.path);
              return (
                <div
                  key={entry.path}
                  onClick={(e) => handleItemClick(entry, e)}
                  onContextMenu={(e) => handleContextMenu(entry, e)}
                  className={clsx(
                    'cv-grid-item group relative aspect-square cursor-pointer overflow-hidden rounded-[16px]',
                    selected && 'outline outline-2 -outline-offset-2 outline-accent',
                  )}
                >
                  <CardMedia
                    entry={entry}
                    iconSize={42}
                    fillSquare
                    enabled={thumbnailsEnabled}
                    colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
                  />
                  {multiSelectMode ? (
                    <div className="absolute top-2 left-2 z-10">
                      <SelectBadge selected={selected} />
                    </div>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onContextOpen(entry);
                      }}
                      className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/62 text-white/95 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/82 transition-opacity duration-150"
                      aria-label="Item options"
                    >
                      <DotsThree size={15} weight="bold" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (effectiveViewMode === 'list') {
    const sortIcon = (field: SortField) => {
      if (sortField !== field) return null;
      return sortDir === 'asc' ? <ArrowUp size={11} weight="bold" /> : <ArrowDown size={11} weight="bold" />;
    };

    return (
      <div className="scroll-smooth-touch h-full overflow-y-auto pb-28 md:pb-8">
        <div className="glass-divider-b sticky top-0 z-10 grid grid-cols-[1fr_40px] sm:grid-cols-[minmax(220px,1.9fr)_120px_90px_88px_36px] items-center gap-3 px-4 py-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-faint bg-[var(--color-app)]/95 md:bg-[var(--color-sidebar)]/95">
          <button onClick={() => onSort('name')} className="hover:text-ink flex items-center gap-1 text-left">
            Name {sortIcon('name')}
          </button>
          <button onClick={() => onSort('modified')} className="hover:text-ink hidden sm:flex items-center gap-1 text-left">
            Modified {sortIcon('modified')}
          </button>
          <button onClick={() => onSort('kind')} className="hover:text-ink hidden sm:flex items-center gap-1 text-left">
            Kind {sortIcon('kind')}
          </button>
          <button onClick={() => onSort('size')} className="hover:text-ink hidden sm:flex items-center justify-end gap-1">
            Size {sortIcon('size')}
          </button>
          <span />
        </div>

        <div className="space-y-0.5 p-2.5 sm:p-3">
          {entries.map((entry) => {
            const isSelected = selectedPaths.has(entry.path);
            return (
              <div
                key={entry.path}
                onClick={(e) => handleItemClick(entry, e)}
                onContextMenu={(e) => handleContextMenu(entry, e)}
                className={clsx(
                  'cv-list-item grid min-h-[60px] sm:h-12 grid-cols-[1fr_40px] sm:grid-cols-[minmax(220px,1.9fr)_120px_90px_88px_36px] items-center gap-3 rounded-2xl px-3 py-1.5 cursor-pointer transition-colors duration-150',
                  isSelected
                    ? 'bg-accent/18 ring-1 ring-inset ring-accent/40'
                    : 'hover:bg-white/[0.05] light:hover:bg-black/[0.035]',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {multiSelectMode && <SelectBadge selected={isSelected} />}
                  {isDocsBlueprint && !entry.isDir && entry.extension ? (
                    <span
                      className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[9.5px] font-extrabold uppercase tracking-[0.04em] text-white"
                      style={{ backgroundColor: getExtChipColor(entry.extension) }}
                    >
                      {entry.extension.slice(0, 4)}
                    </span>
                  ) : (
                    <ListThumb
                      entry={entry}
                      enabled={thumbnailsEnabled}
                      colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ink truncate text-[14px] sm:text-[13.5px] font-medium">
                        {formatEntryLabel(entry.name, entry.isDir, showExtensions)}
                      </span>
                      {entry.isPinned && <PushPin size={11} weight="fill" className="text-accent shrink-0" />}
                    </div>
                    <div className="text-ink-faint mt-0.5 flex items-center gap-1.5 text-[11.5px] sm:hidden tabular-nums">
                      <span>{entry.isDir ? 'Folder' : formatBytes(entry.sizeBytes)}</span>
                      {entry.extension && !entry.isDir && (
                        <>
                          <span>·</span>
                          <span className="uppercase">{entry.extension}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>{formatRelativeDate(entry.modifiedAt)}</span>
                    </div>
                  </div>
                </div>

                <span className="text-ink-dull hidden sm:block text-xs tabular-nums">
                  {formatRelativeDate(entry.modifiedAt)}
                </span>
                <span className="text-ink-faint hidden sm:block text-xs capitalize truncate">
                  {entry.isDir ? 'Folder' : entry.extension || entry.kind}
                </span>
                <span className="text-ink-dull hidden sm:block text-right text-xs tabular-nums">
                  {entry.isDir ? '—' : formatBytes(entry.sizeBytes)}
                </span>

                {!multiSelectMode ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onContextOpen(entry);
                    }}
                    className="text-ink-faint hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-10 sm:size-8 items-center justify-center rounded-xl justify-self-end"
                    aria-label="More options"
                  >
                    <DotsThree size={18} weight="bold" />
                  </button>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const fileAspect: 'wide' | 'portrait' | 'square' =
    folderBlueprint === 'books' || folderBlueprint === 'movies-poster'
      ? 'portrait'
      : folderBlueprint === 'music'
        ? 'square'
        : 'wide';
  const fileColsClass =
    fileAspect === 'portrait'
      ? PORTRAIT_DENSITY_COLS[gridDensity] ?? PORTRAIT_DENSITY_COLS.comfortable
      : fileAspect === 'square'
        ? SQUARE_DENSITY_COLS[gridDensity] ?? SQUARE_DENSITY_COLS.comfortable
        : density.cols;

  const renderGridCard = (entry: EntryInfo, aspect: 'wide' | 'portrait' | 'square') => {
    const selected = selectedPaths.has(entry.path);
    const subtitle = entry.isDir
      ? null
      : [entry.sizeBytes > 0 ? formatBytes(entry.sizeBytes) : null, entry.extension ? entry.extension.toUpperCase() : null]
          .filter(Boolean)
          .join(' · ');

    return (
      <div
        key={entry.path}
        onClick={(e) => handleItemClick(entry, e)}
        onContextMenu={(e) => handleContextMenu(entry, e)}
        className={clsx(
          'cv-grid-item group relative self-start flex flex-col gap-2 rounded-[20px] p-1.5 cursor-pointer select-none transition-colors duration-150',
          selected
            ? 'bg-accent/[0.14] ring-1 ring-inset ring-accent/50'
            : 'hover:bg-white/[0.04] light:hover:bg-black/[0.025]',
        )}
      >
        <div className="relative w-full">
          <CardMedia
            entry={entry}
            iconSize={density.icon}
            aspect={aspect}
            showAudioPlay={folderBlueprint === 'music'}
            enabled={thumbnailsEnabled}
            colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
          />

          {multiSelectMode ? (
            <div className="absolute top-2 left-2 z-10">
              <SelectBadge selected={selected} />
            </div>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onContextOpen(entry);
              }}
              className="absolute top-2 right-2 z-10 flex size-7 items-center justify-center rounded-full bg-black/58 light:bg-white/85 text-white light:text-slate-800 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/80 light:hover:bg-white transition-opacity duration-150"
              aria-label="Item options"
            >
              <DotsThree size={15} weight="bold" />
            </button>
          )}
        </div>

        <div className="px-1 pb-0.5 space-y-0.5">
          <div
            className={clsx(
              'text-ink line-clamp-2 [overflow-wrap:anywhere] leading-[1.3] font-medium',
              density.label,
              selected && 'font-semibold',
            )}
          >
            {formatEntryLabel(entry.name, entry.isDir, showExtensions)}
          </div>

          {subtitle && (
            <div className="text-ink-faint text-[11px] tabular-nums leading-tight">
              {subtitle}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Blueprint layouts apply to FILES only — folders always keep their normal 16:10 grid.
  const separateFolders = fileAspect !== 'wide';
  const dirEntries = separateFolders ? entries.filter((e) => e.isDir) : [];
  const fileEntries = separateFolders ? entries.filter((e) => !e.isDir) : entries;
  const sectionLabel =
    folderBlueprint === 'books'
      ? 'Books'
      : folderBlueprint === 'music'
        ? 'Tracks'
        : 'Files';

  return (
    <div className="scroll-smooth-touch h-full overflow-y-auto px-3.5 pt-3.5 pb-28 sm:px-6 sm:pt-4 md:pb-8">
      {separateFolders ? (
        <div className="space-y-6">
          {dirEntries.length > 0 && (
            <section className="space-y-2.5">
              {fileEntries.length > 0 && (
                <div className="text-ink-faint px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Folders
                </div>
              )}
              <div className={clsx('grid', density.cols)}>
                {dirEntries.map((entry) => renderGridCard(entry, 'wide'))}
              </div>
            </section>
          )}

          {fileEntries.length > 0 && (
            <section className="space-y-2.5">
              {dirEntries.length > 0 && (
                <div className="text-ink-faint px-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  {sectionLabel}
                </div>
              )}
              <div className={clsx('grid', fileColsClass)}>
                {fileEntries.map((entry) => renderGridCard(entry, fileAspect))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className={clsx('grid', density.cols)}>
          {entries.map((entry) => renderGridCard(entry, 'wide'))}
        </div>
      )}
    </div>
  );
}

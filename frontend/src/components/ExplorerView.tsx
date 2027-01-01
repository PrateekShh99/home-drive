import {
  ArrowClockwise,
  ArrowDown,
  ArrowSquareOut,
  ArrowUp,
  CaretRight,
  Check,
  Cloud,
  DotsThreeVertical,
  Play,
  PushPin,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { memo, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes, formatRelativeDate } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { sdIcons, supportsThumbnail } from '../lib/sdIcons';
import {
  formatEntryLabel,
  getDefaultCloudWebUrl,
  getDriveAlias,
  getDriveLink,
} from '../lib/settings';
import { useIsDarkTheme } from '../lib/theme';
import type { AppSettings, DriveInfo, EntryInfo, SortDir, SortField, ViewMode } from '../lib/types';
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
  onSort: (field: SortField) => void;
  onSelect: (entry: EntryInfo, multi?: boolean) => void;
  onOpen: (entry: EntryInfo) => void;
  onContextOpen: (entry: EntryInfo) => void;
  onRefresh?: () => void;
  onOpenCloudSettings?: () => void;
}

const GRID_DENSITY_STYLES: Record<
  GridDensity,
  { cols: string; icon: number; pad: string; label: string }
> = {
  compact: {
    cols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9 gap-2 sm:gap-2.5',
    icon: 56,
    pad: 'px-2 pt-6 pb-2',
    label: 'text-[11.5px]',
  },
  comfortable: {
    cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-3 sm:gap-4',
    icon: 78,
    pad: 'px-2.5 pt-7 pb-2.5',
    label: 'text-[12.5px]',
  },
  large: {
    cols: 'grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4 sm:gap-5',
    icon: 98,
    pad: 'px-3 pt-7 pb-3',
    label: 'text-[13px]',
  },
};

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
          : 'bg-black/45 light:bg-white/85 border-white/50 light:border-slate-400/60 text-transparent',
      )}
    >
      <Check size={12} weight="bold" />
    </span>
  );
}

const SdThumb = memo(function SdThumb({
  entry,
  size = 84,
  fill = false,
  enabled = true,
  colorFilter,
}: {
  entry: EntryInfo;
  size?: number;
  fill?: boolean;
  enabled?: boolean;
  colorFilter?: string;
}) {
  const canThumb = enabled && supportsThumbnail(entry.kind, entry.extension);
  const primarySrc = canThumb ? api.thumbUrl(entry.path, fill ? 400 : size <= 32 ? 128 : 260) : null;
  const fallbackSrc =
    enabled &&
    entry.kind === 'image' &&
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'ico', 'bmp', 'avif'].includes(
      (entry.extension || '').toLowerCase(),
    )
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
    if (activeSrc === primarySrc && primarySrc) {
      setFailedPrimary(primarySrc);
    } else if (activeSrc === fallbackSrc && fallbackSrc) {
      setFailedFallback(fallbackSrc);
    }
    setLoadedSrc(null);
  };

  if (fill) {
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-white/[0.03] light:bg-black/[0.03]">
        <FileIcon
          kind={entry.kind}
          extension={entry.extension}
          size={44}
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
              'absolute inset-0 h-full w-full object-cover transition-opacity duration-150',
              !loaded && 'opacity-0',
            )}
          />
        )}
        {/* NO backdrop-blur inside scroll tiles — huge iPhone FPS win */}
        {entry.kind === 'video' && (
          <div className="absolute bottom-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/70 text-white">
            <Play size={11} weight="fill" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="relative flex shrink-0 items-center justify-center pointer-events-none"
      style={{ width: size, height: size }}
    >
      <FileIcon
        kind={entry.kind}
        extension={entry.extension}
        size={size}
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
            'absolute inset-0 m-auto max-h-full max-w-full rounded-lg border border-white/[0.08] bg-black/15 object-contain transition-opacity duration-150',
            entry.kind === 'audio' && 'rounded-xl object-cover',
            !loaded && 'opacity-0',
          )}
        />
      )}
      {entry.kind === 'video' && (
        <div
          className={clsx(
            'absolute flex items-center justify-center rounded-full bg-black/70 text-white',
            size <= 32 ? 'bottom-0 right-0 size-3.5' : 'bottom-1 right-1 size-5',
          )}
        >
          <Play size={size <= 32 ? 7 : 9} weight="fill" />
        </div>
      )}
    </div>
  );
});

function LoadingSkeleton({ viewMode, gridDensity }: { viewMode: ViewMode; gridDensity: GridDensity }) {
  if (viewMode === 'list') {
    return (
      <div className="space-y-1 p-3">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="h-12 sm:h-10 rounded-xl bg-white/[0.04] light:bg-black/[0.04] animate-pulse" />
        ))}
      </div>
    );
  }
  const style = GRID_DENSITY_STYLES[gridDensity];
  return (
    <div className={clsx('grid p-4 sm:p-6', style.cols)}>
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="flex flex-col items-center gap-2.5 pt-4">
          <div
            className="rounded-2xl bg-white/[0.05] light:bg-black/[0.05] animate-pulse"
            style={{ width: style.icon, height: style.icon }}
          />
          <div className="h-3.5 w-16 rounded bg-white/[0.04] light:bg-black/[0.04] animate-pulse" />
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
      className="glass-divider-r scroll-smooth-touch h-full w-[240px] sm:w-[260px] shrink-0 overflow-y-auto p-2 pb-32 md:pb-4 space-y-0.5"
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
            onClick={() => handleClick(item, colIndex)}
            onDoubleClick={() => onOpen(item)}
            onContextMenu={(e) => {
              e.preventDefault();
              if (item.isDir) onContextOpen(item);
              else onOpen(item);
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
  onSort,
  onSelect,
  onOpen,
  onContextOpen,
  onRefresh,
  onOpenCloudSettings,
}: ExplorerViewProps) {
  const dark = useIsDarkTheme();
  const density = GRID_DENSITY_STYLES[gridDensity] ?? GRID_DENSITY_STYLES.comfortable;

  const handleContextMenu = (entry: EntryInfo, e: React.MouseEvent) => {
    e.preventDefault();
    if (entry.isDir) onContextOpen(entry);
    else onOpen(entry);
  };

  const handleItemClick = (entry: EntryInfo, e: React.MouseEvent) => {
    if (multiSelectMode) {
      onSelect(entry, true);
      return;
    }
    const multi = e.ctrlKey || e.metaKey;
    const isTouchLayout = window.innerWidth < 1024;
    if (isTouchLayout && !multi) onOpen(entry);
    else onSelect(entry, multi);
  };

  if (loading) return <LoadingSkeleton viewMode={viewMode} gridDensity={gridDensity} />;

  if (entries.length === 0) {
    // Helpful actionable empty state for unmounted/empty Cloud drives (e.g. Google Drive rclone)
    if (activeDrive?.isCloud && settings) {
      const alias = getDriveAlias(activeDrive, settings);
      const extUrl = getDriveLink(activeDrive, settings) ?? getDefaultCloudWebUrl(activeDrive);
      const unmounted = activeDrive.isMounted === false;
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 pb-32 text-center">
          <div className="flex size-16 items-center justify-center rounded-3xl bg-accent/14 text-accent">
            <Cloud size={32} weight="duotone" />
          </div>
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
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 pb-32 text-center">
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

  if (viewMode === 'media') {
    return (
      <div className="scroll-smooth-touch h-full overflow-y-auto p-3 sm:p-4 pb-36 md:pb-8">
        <div className={clsx('grid', MEDIA_DENSITY_COLS[gridDensity] ?? MEDIA_DENSITY_COLS.comfortable)}>
          {entries.map((entry) => {
            const selected = selectedPaths.has(entry.path);
            return (
              <div
                key={entry.path}
                onClick={(e) => handleItemClick(entry, e)}
                onDoubleClick={() => {
                  if (!multiSelectMode) onOpen(entry);
                }}
                onContextMenu={(e) => handleContextMenu(entry, e)}
                className={clsx(
                  'cv-grid-item group relative aspect-square cursor-pointer overflow-hidden rounded-2xl border',
                  selected
                    ? 'border-accent ring-2 ring-accent/45'
                    : 'border-white/[0.06] light:border-black/[0.06]',
                )}
              >
                <SdThumb
                  entry={entry}
                  fill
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
                    className="absolute top-1.5 right-1.5 flex size-8 sm:size-7 items-center justify-center rounded-full bg-black/68 text-white/95 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-black/85 transition-opacity duration-150"
                    aria-label="Item options"
                  >
                    <DotsThreeVertical size={14} weight="bold" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (viewMode === 'list') {
    const sortIcon = (field: SortField) => {
      if (sortField !== field) return null;
      return sortDir === 'asc' ? <ArrowUp size={11} weight="bold" /> : <ArrowDown size={11} weight="bold" />;
    };

    return (
      <div className="scroll-smooth-touch h-full overflow-y-auto pb-36 md:pb-8">
        <div className="glass-divider-b sticky top-0 z-10 grid grid-cols-[1fr_40px] sm:grid-cols-[minmax(220px,1.9fr)_120px_90px_88px_36px] items-center gap-3 px-4 py-2.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-faint bg-[var(--color-sidebar)]/95">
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

        <div className="space-y-0.5 p-2.5">
          {entries.map((entry) => {
            const isSelected = selectedPaths.has(entry.path);
            return (
              <div
                key={entry.path}
                onClick={(e) => handleItemClick(entry, e)}
                onDoubleClick={() => {
                  if (!multiSelectMode) onOpen(entry);
                }}
                onContextMenu={(e) => handleContextMenu(entry, e)}
                className={clsx(
                  'cv-list-item grid h-14 sm:h-11 grid-cols-[1fr_40px] sm:grid-cols-[minmax(220px,1.9fr)_120px_90px_88px_36px] items-center gap-3 rounded-xl px-3 cursor-pointer transition-colors duration-150',
                  isSelected
                    ? 'bg-accent/18 ring-1 ring-inset ring-accent/40'
                    : 'hover:bg-white/[0.05] light:hover:bg-black/[0.035]',
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {multiSelectMode && <SelectBadge selected={isSelected} />}
                  <SdThumb
                    entry={entry}
                    size={28}
                    enabled={thumbnailsEnabled}
                    colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ink truncate text-[13.5px] font-medium">
                        {formatEntryLabel(entry.name, entry.isDir, showExtensions)}
                      </span>
                      {entry.isPinned && <PushPin size={11} weight="fill" className="text-accent shrink-0" />}
                    </div>
                    <div className="text-ink-faint mt-0.5 flex items-center gap-1.5 text-[11px] sm:hidden tabular-nums">
                      <span>{entry.isDir ? 'Folder' : formatBytes(entry.sizeBytes)}</span>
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
                    <DotsThreeVertical size={16} weight="bold" />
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

  return (
    <div className="scroll-smooth-touch h-full overflow-y-auto p-3.5 sm:p-6 pb-36 md:pb-8">
      <div className={clsx('grid', density.cols)}>
        {entries.map((entry) => {
          const selected = selectedPaths.has(entry.path);
          return (
            <div
              key={entry.path}
              onClick={(e) => handleItemClick(entry, e)}
              onDoubleClick={() => {
                if (!multiSelectMode) onOpen(entry);
              }}
              onContextMenu={(e) => handleContextMenu(entry, e)}
              className={clsx(
                'cv-grid-item group relative self-start flex flex-col items-center gap-2 rounded-[20px] cursor-pointer select-none transition-colors duration-150',
                density.pad,
                selected
                  ? 'bg-accent/[0.12] ring-1 ring-inset ring-accent/45'
                  : 'hover:bg-white/[0.04] light:hover:bg-black/[0.03]',
              )}
            >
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
                  className="text-ink-faint hover:bg-white/[0.12] light:hover:bg-black/[0.08] hover:text-ink absolute top-1 right-1 z-10 flex size-8 sm:size-7 items-center justify-center rounded-full opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-150"
                  aria-label="Item options"
                >
                  <DotsThreeVertical size={14} weight="bold" />
                </button>
              )}

              <div className="relative flex items-center justify-center">
                <SdThumb
                  entry={entry}
                  size={density.icon}
                  enabled={thumbnailsEnabled}
                  colorFilter={entry.isDir ? getFolderColorFilter(entry.path, folderColors) : undefined}
                />
              </div>

              <div className="flex w-full flex-col items-center text-center">
                <div
                  className={clsx(
                    'inline-flex max-w-full items-center gap-1 rounded-full px-1.5 py-0.5 leading-snug',
                    density.label,
                    selected ? 'text-ink font-semibold' : 'text-ink',
                  )}
                >
                  <span className="truncate">{formatEntryLabel(entry.name, entry.isDir, showExtensions)}</span>
                </div>

                {!entry.isDir && entry.sizeBytes > 0 && (
                  <div className="text-ink-faint mt-0.5 text-[11px] tabular-nums">
                    {formatBytes(entry.sizeBytes)}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

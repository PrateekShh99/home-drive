import { MagnifyingGlass, SpinnerGap, X } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getDriveIconSrc, sdIcons } from '../lib/sdIcons';
import { getDriveAlias, getEntryDisplayName, isDriveHidden } from '../lib/settings';
import { useIsDarkTheme } from '../lib/theme';
import type { AppSettings, DriveInfo, EntryInfo, TabRoute } from '../lib/types';
import { FileIcon } from './FileIcon';

interface CommandPaletteProps {
  open: boolean;
  drives: DriveInfo[];
  settings: AppSettings;
  currentRoot: string | null;
  onClose: () => void;
  onNavigate: (route: TabRoute) => void;
  onOpenEntry: (entry: EntryInfo) => void;
}

const KINDS = [
  { id: 'all', label: 'All' },
  { id: 'folder', label: 'Folders' },
  { id: 'image', label: 'Images' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'ebook', label: 'Ebooks' },
  { id: 'archive', label: 'Archives' },
  { id: 'code', label: 'Code' },
  { id: 'large', label: 'Large' },
];

export function CommandPalette({
  open,
  drives,
  settings,
  currentRoot,
  onClose,
  onNavigate,
  onOpenEntry,
}: CommandPaletteProps) {
  const dark = useIsDarkTheme();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [scope, setScope] = useState<'current' | 'all'>(currentRoot ? 'current' : 'all');
  const [results, setResults] = useState<EntryInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<{ scanned: number; elapsedMs: number; truncated: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setScope(currentRoot ? 'current' : 'all');
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery('');
      setResults([]);
      setMeta(null);
    }
  }, [open, currentRoot]);

  useEffect(() => {
    if (!open) return;
    if (!query.trim() && kind === 'all') {
      setResults([]);
      setMeta(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.search({
          q: query.trim(),
          root: scope === 'current' && currentRoot ? currentRoot : undefined,
          kind: kind === 'all' ? undefined : kind,
          limit: 60,
        });
        setResults(res.results);
        setMeta({ scanned: res.scanned, elapsedMs: res.elapsedMs, truncated: res.truncated });
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [open, query, kind, scope, currentRoot]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleDrives = drives.filter((d) => !isDriveHidden(d, settings));

  return (
    <div
      className="animate-sd-fade fixed inset-0 z-50 flex items-start justify-center px-3 pt-[max(6dvh,calc(env(safe-area-inset-top)+1rem))] sm:pt-[12vh] bg-black/62"
      onClick={onClose}
    >
      <div
        className="glass-panel relative z-10 flex w-full max-w-[620px] max-h-[78dvh] flex-col overflow-hidden rounded-[24px] animate-sd-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input (16px on mobile so iOS Safari never auto-zooms; shrink-0 prevents vertical squeezing on iOS) */}
        <div className="glass-divider-b flex h-14 shrink-0 items-center gap-2.5 px-4">
          {loading ? (
            <SpinnerGap size={18} className="text-accent shrink-0 animate-spin" />
          ) : (
            <MagnifyingGlass size={18} weight="bold" className="text-accent shrink-0" />
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files & media…"
            className="text-ink placeholder:text-ink-faint flex-1 min-w-0 bg-transparent text-base sm:text-sm outline-none"
          />
          {currentRoot && (
            <div className="flex shrink-0 rounded-full bg-white/[0.06] light:bg-black/[0.05] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setScope('current')}
                className={clsx(
                  'rounded-full px-2.5 h-7 sm:h-6 font-medium transition-colors',
                  scope === 'current' ? 'bg-accent text-white' : 'text-ink-dull',
                )}
              >
                Folder
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={clsx(
                  'rounded-full px-2.5 h-7 sm:h-6 font-medium transition-colors',
                  scope === 'all' ? 'bg-accent text-white' : 'text-ink-dull',
                )}
              >
                All
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-8 shrink-0 items-center justify-center rounded-full"
            aria-label="Close search"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Horizontal scrollable filter pills (fixed height + shrink-0 so iOS never squeezes pills when results load) */}
        <div className="glass-divider-b flex h-[52px] shrink-0 items-center gap-1.5 overflow-x-auto overflow-y-hidden no-scrollbar px-3.5">
          {KINDS.map((k) => (
            <button
              type="button"
              key={k.id}
              onClick={() => setKind(k.id)}
              className={clsx(
                'shrink-0 whitespace-nowrap rounded-full border px-3 h-8 sm:h-7 text-[11.5px] font-medium transition-colors',
                kind === k.id
                  ? 'bg-accent border-transparent text-white'
                  : 'bg-white/[0.05] light:bg-black/[0.04] text-ink-dull hover:text-ink border-white/[0.07] light:border-black/[0.07]',
              )}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div className="no-scrollbar scroll-smooth-touch min-h-0 flex-1 overflow-y-auto p-2">
          {!query.trim() && kind === 'all' ? (
            <div className="space-y-0.5 p-1">
              <div className="text-ink-faint px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                Jump to Location
              </div>
              <button
                onClick={() => {
                  onNavigate({ type: 'home' });
                  onClose();
                }}
                className="text-ink hover:bg-white/[0.06] light:hover:bg-black/[0.04] flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm"
              >
                <img src={sdIcons.home(dark)} alt="" className="size-5 shrink-0 object-contain" />
                <span className="truncate font-medium">Home — All Drives</span>
              </button>
              {visibleDrives.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    onNavigate({ type: 'browse', path: d.mountPoint });
                    onClose();
                  }}
                  className="text-ink hover:bg-white/[0.06] light:hover:bg-black/[0.04] flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm"
                >
                  <img
                    src={getDriveIconSrc(d, dark)}
                    alt=""
                    className="size-5 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{getDriveAlias(d, settings)}</div>
                    <div className="text-ink-faint truncate font-mono text-[10.5px]">{d.mountPoint}</div>
                  </div>
                </button>
              ))}
            </div>
          ) : results.length === 0 && !loading ? (
            <div className="text-ink-faint py-12 text-center text-sm">No matching files found.</div>
          ) : (
            <div className="space-y-0.5">
              {results.map((entry) => (
                <button
                  key={entry.path}
                  onClick={() => {
                    onOpenEntry(entry);
                    onClose();
                  }}
                  className="hover:bg-white/[0.06] light:hover:bg-black/[0.04] flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors"
                >
                  <FileIcon kind={entry.kind} extension={entry.extension} size={24} />
                  <div className="min-w-0 flex-1">
                    <div className="text-ink truncate text-[13.5px] font-medium">
                      {getEntryDisplayName(entry.path, entry.name, drives, settings)}
                    </div>
                    <div className="text-ink-faint truncate font-mono text-[10.5px]">{entry.path}</div>
                  </div>
                  <span className="text-ink-dull shrink-0 text-[11px] tabular-nums">
                    {entry.isDir ? 'Folder' : formatBytes(entry.sizeBytes)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {meta && (
          <div className="glass-divider-t text-ink-faint flex shrink-0 items-center justify-between px-4 py-2.5 text-[11px] tabular-nums">
            <span>
              {results.length} matches · {meta.scanned.toLocaleString()} scanned
              {meta.truncated ? ' (capped)' : ''}
            </span>
            <span>{meta.elapsedMs.toFixed(1)} ms</span>
          </div>
        )}
      </div>
    </div>
  );
}

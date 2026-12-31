import { MagnifyingGlass, SpinnerGap, X } from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { sdIcons } from '../lib/sdIcons';
import { useIsDarkTheme } from '../lib/theme';
import type { DriveInfo, EntryInfo, TabRoute } from '../lib/types';
import { FileIcon } from './FileIcon';

interface CommandPaletteProps {
  open: boolean;
  drives: DriveInfo[];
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
  { id: 'code', label: 'Code' },
  { id: 'large', label: 'Large (>50MB)' },
];

export function CommandPalette({
  open,
  drives,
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

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[8vh] sm:pt-[12vh]">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />

      <div className="glass-panel relative z-10 flex w-full max-w-[620px] max-h-[76vh] flex-col overflow-hidden rounded-[22px]">
        <div className="border-app-line flex items-center gap-3 border-b px-4 py-3.5">
          {loading ? (
            <SpinnerGap size={18} className="text-accent shrink-0 animate-spin" />
          ) : (
            <MagnifyingGlass size={18} weight="bold" className="text-accent shrink-0" />
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
            }}
            placeholder="Search files, folders, media across your server…"
            className="text-ink placeholder:text-ink-faint flex-1 bg-transparent text-sm outline-none"
          />
          <button
            onClick={onClose}
            className="text-ink-dull hover:bg-app-hover hover:text-ink flex size-7 items-center justify-center rounded-full"
          >
            <X size={15} weight="bold" />
          </button>
        </div>

        <div className="border-app-line bg-app-darkBox/60 flex flex-wrap items-center gap-1.5 border-b px-3.5 py-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              onClick={() => setKind(k.id)}
              className={clsx(
                'rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors',
                kind === k.id
                  ? 'bg-accent text-white'
                  : 'bg-app text-ink-dull hover:text-ink border-app-line border',
              )}
            >
              {k.label}
            </button>
          ))}
          {currentRoot && (
            <div className="bg-app border-app-line ml-auto flex rounded-full border p-0.5 text-[10.5px]">
              <button
                onClick={() => setScope('current')}
                className={clsx(
                  'rounded-full px-2 py-0.5 font-medium transition-colors',
                  scope === 'current' ? 'bg-accent text-white' : 'text-ink-dull',
                )}
              >
                Current
              </button>
              <button
                onClick={() => setScope('all')}
                className={clsx(
                  'rounded-full px-2 py-0.5 font-medium transition-colors',
                  scope === 'all' ? 'bg-accent text-white' : 'text-ink-dull',
                )}
              >
                All drives
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {!query.trim() && kind === 'all' ? (
            <div className="space-y-0.5 p-1">
              <div className="text-ink-faint px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wide">
                Jump to Location
              </div>
              <button
                onClick={() => {
                  onNavigate({ type: 'home' });
                  onClose();
                }}
                className="text-ink hover:bg-app-hover flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm"
              >
                <img src={sdIcons.home(dark)} alt="" className="size-5 object-contain" />
                <span>Home — All Mounted Drives</span>
              </button>
              {drives.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    onNavigate({ type: 'browse', path: d.mountPoint });
                    onClose();
                  }}
                  className="text-ink hover:bg-app-hover flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm"
                >
                  <img src={sdIcons.hdd(dark)} alt="" className="size-5 object-contain" />
                  <span className="flex-1 truncate">{d.label}</span>
                  <span className="text-ink-faint font-mono text-[11px]">{d.mountPoint}</span>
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
                  className="hover:bg-app-hover flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors"
                >
                  <FileIcon kind={entry.kind} extension={entry.extension} size={22} />
                  <div className="min-w-0 flex-1">
                    <div className="text-ink truncate text-sm font-medium">{entry.name}</div>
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
          <div className="border-app-line bg-app-darkBox/60 text-ink-faint flex items-center justify-between border-t px-4 py-2 text-[11px] tabular-nums">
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

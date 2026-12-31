import { Clock, MagnifyingGlass } from '@phosphor-icons/react';
import { formatBytes, formatRelativeDate, usagePercent } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { sdIcons } from '../lib/sdIcons';
import { useIsDarkTheme } from '../lib/theme';
import type { DriveInfo, RecentItem, SystemInfo, TabRoute } from '../lib/types';
import { FileIcon } from './FileIcon';

interface DrivesDashboardProps {
  system: SystemInfo | null;
  drives: DriveInfo[];
  recents: RecentItem[];
  folderColors?: Record<string, string>;
  onNavigate: (route: TabRoute) => void;
  onOpenCommandPalette: () => void;
}

export function DrivesDashboard({
  system,
  drives,
  recents,
  folderColors,
  onNavigate,
  onOpenCommandPalette,
}: DrivesDashboardProps) {
  const dark = useIsDarkTheme();
  const totalBytes = system?.totalBytes ?? drives.reduce((s, d) => s + d.totalBytes, 0);
  const availBytes = system?.availableBytes ?? drives.reduce((s, d) => s + d.availableBytes, 0);

  return (
    <div className="h-full overflow-y-auto px-5 py-7 sm:px-9 sm:py-10 pb-28 md:pb-12">
      <div className="mx-auto w-full max-w-[880px] space-y-9">
        {/* Quiet minimal header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-ink text-[26px] sm:text-[30px] font-semibold tracking-[-0.025em] leading-none">
              {system?.hostname || 'This PC'}
            </h1>
            <p className="text-ink-dull mt-2 text-[13.5px] tabular-nums leading-none">
              {formatBytes(availBytes, 0)} free of {formatBytes(totalBytes, 0)}
            </p>
          </div>

          <button
            onClick={onOpenCommandPalette}
            className="glass-card text-ink-dull hover:text-ink flex h-11 sm:h-10 w-full sm:w-[250px] items-center gap-2.5 rounded-xl px-3.5 text-left text-[13.5px] transition-all active:scale-[0.99]"
          >
            <MagnifyingGlass size={15} weight="bold" className="text-ink-faint shrink-0" />
            <span className="flex-1 truncate">Search…</span>
            <kbd className="text-ink-faint hidden sm:inline font-mono text-[11px] opacity-70">
              ⌘K
            </kbd>
          </button>
        </header>

        {/* Mounted Drives — minimal frosted glass cards */}
        <section className="space-y-3">
          <div className="text-ink-faint px-1 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
            Drives
          </div>

          {drives.length === 0 ? (
            <div className="glass-card text-ink-faint rounded-2xl py-14 text-center text-sm">
              No mounted drives found.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {drives.map((drive) => {
                const pct = usagePercent(drive.usedBytes, drive.totalBytes);
                const subtitle = [drive.mountPoint, drive.isCloud ? 'Cloud' : drive.diskKind]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <button
                    key={drive.id}
                    type="button"
                    onClick={() => onNavigate({ type: 'browse', path: drive.mountPoint })}
                    className="glass-card group flex flex-col gap-5 rounded-2xl p-5 text-left transition-all active:scale-[0.985]"
                  >
                    <div className="flex items-center gap-4">
                      <img
                        src={drive.isCloud ? sdIcons.drive(dark) : sdIcons.hdd(dark)}
                        alt=""
                        draggable={false}
                        className="size-11 shrink-0 object-contain transition-transform duration-200 group-hover:scale-105"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-ink truncate text-[15px] font-semibold tracking-[-0.01em] leading-tight">
                          {drive.label}
                        </div>
                        <div className="text-ink-faint truncate font-mono text-[11.5px] leading-tight">
                          {subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/[0.1] light:bg-black/[0.08]">
                        <div
                          className="bg-accent h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(2, pct)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[12px] leading-none tabular-nums">
                        <span className="text-ink font-medium">
                          {formatBytes(drive.availableBytes, 0)} free
                        </span>
                        <span className="text-ink-faint">
                          {formatBytes(drive.totalBytes, 0)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent — only rendered when history exists */}
        {recents.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="text-ink-faint flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                <Clock size={12} weight="bold" />
                Recent
              </div>
              <button
                type="button"
                onClick={() => onNavigate({ type: 'recents' })}
                className="text-ink-dull hover:text-ink text-xs font-medium transition-colors"
              >
                See all
              </button>
            </div>
            <div className="glass-card divide-y divide-white/[0.06] light:divide-black/[0.06] overflow-hidden rounded-2xl">
              {recents.slice(0, 5).map((r) => (
                <button
                  key={r.path}
                  type="button"
                  onClick={() =>
                    onNavigate({
                      type: 'browse',
                      path: r.isDir ? r.path : r.path.replace(/[\\/][^\\/]+$/, ''),
                    })
                  }
                  className="hover:bg-white/[0.05] light:hover:bg-black/[0.03] flex h-12 w-full items-center gap-3 px-4 text-left transition-colors"
                >
                  <FileIcon
                    kind={r.kind}
                    size={20}
                    colorFilter={r.isDir ? getFolderColorFilter(r.path, folderColors) : undefined}
                  />
                  <span className="text-ink flex-1 truncate text-[13.5px] font-medium">
                    {r.name}
                  </span>
                  <span className="text-ink-faint shrink-0 text-[11.5px] tabular-nums">
                    {formatRelativeDate(r.visitedAt)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

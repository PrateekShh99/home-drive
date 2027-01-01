import { ArrowSquareOut, Clock, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { formatBytes, formatRelativeDate, usagePercent } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { getCloudIconSrc, getDriveIconSrc } from '../lib/sdIcons';
import {
  getCachedCloudFolders,
  getDefaultCloudWebUrl,
  getDriveAlias,
  getDriveLink,
  getEntryDisplayName,
  isDriveHidden,
} from '../lib/settings';
import { useIsDarkTheme } from '../lib/theme';
import type { AppSettings, DriveInfo, RecentItem, SystemInfo, TabRoute } from '../lib/types';
import { FileIcon } from './FileIcon';

interface DrivesDashboardProps {
  system: SystemInfo | null;
  drives: DriveInfo[];
  recents: RecentItem[];
  folderColors?: Record<string, string>;
  settings: AppSettings;
  onNavigate: (route: TabRoute) => void;
  onOpenRecent: (item: RecentItem) => void;
  onOpenCommandPalette: () => void;
  onOpenCloudSettings?: () => void;
}

export function DrivesDashboard({
  system,
  drives,
  recents,
  folderColors,
  settings,
  onNavigate,
  onOpenRecent,
  onOpenCommandPalette,
  onOpenCloudSettings,
}: DrivesDashboardProps) {
  const dark = useIsDarkTheme();
  const visibleDrives = drives.filter((d) => !isDriveHidden(d, settings));
  const cloudConns = (settings.cloudConnections ?? []).filter((c) => c.webUrl?.trim());
  const localAndMountedDrives = visibleDrives.filter((d) => !d.isCloud || d.isMounted !== false);
  const totalBytes =
    localAndMountedDrives.reduce((s, d) => s + d.totalBytes, 0) || system?.totalBytes || 0;
  const availBytes =
    localAndMountedDrives.reduce((s, d) => s + d.availableBytes, 0) || system?.availableBytes || 0;
  const deviceName = settings.deviceName?.trim() || system?.hostname || 'Home Server';

  return (
    <div className="no-scrollbar scroll-smooth-touch h-full overflow-y-auto px-4 sm:px-9 pt-6 sm:pt-10 pb-28 md:pb-12">
      <div className="mx-auto w-full max-w-[880px] space-y-7 sm:space-y-9">
        {/* Quiet minimal header */}
        <header className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-ink text-[24px] sm:text-[30px] font-semibold tracking-[-0.025em] leading-none">
              {deviceName}
            </h1>
            <p className="text-ink-dull mt-1.5 sm:mt-2 text-[12.5px] sm:text-[13.5px] tabular-nums leading-none">
              {formatBytes(availBytes, 2)} free of {formatBytes(totalBytes, 2)}
            </p>
          </div>

          <button
            onClick={onOpenCommandPalette}
            className="glass-card text-ink-dull hover:text-ink flex h-10 w-full sm:w-[250px] items-center gap-2.5 rounded-full sm:rounded-xl px-3.5 text-left text-[13.5px] transition-colors duration-150 active:scale-[0.99]"
          >
            <MagnifyingGlass size={15} weight="bold" className="text-ink-faint shrink-0" />
            <span className="flex-1 truncate">Search…</span>
            <kbd className="text-ink-faint hidden sm:inline font-mono text-[11px] opacity-70">
              ⌘K
            </kbd>
          </button>
        </header>

        {/* Mounted Drives */}
        <section className="space-y-2 sm:space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
              Drives
            </div>
            {onOpenCloudSettings && (
              <button
                type="button"
                onClick={onOpenCloudSettings}
                className="text-ink-dull hover:text-ink flex items-center gap-1 text-[11.5px] font-medium transition-colors duration-150"
              >
                <Plus size={12} weight="bold" /> Add cloud
              </button>
            )}
          </div>

          {visibleDrives.length === 0 ? (
            <div className="glass-card text-ink-faint rounded-2xl py-14 text-center text-sm">
              No visible drives. Manage visibility in Settings.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:gap-3.5 sm:grid-cols-2">
              {visibleDrives.map((drive) => {
                const pct = usagePercent(drive.usedBytes, drive.totalBytes);
                const alias = getDriveAlias(drive, settings);
                const unmountedCloud = drive.isCloud && drive.isMounted === false;
                const extLink = unmountedCloud
                  ? getDriveLink(drive, settings) ?? getDefaultCloudWebUrl(drive)
                  : null;
                const subtitle = unmountedCloud
                  ? 'Not mounted · Tap to link'
                  : [drive.mountPoint, drive.isCloud ? 'Cloud' : drive.diskKind]
                      .filter(Boolean)
                      .join(' · ');

                return (
                  <div
                    key={drive.id}
                    onClick={() => onNavigate({ type: 'browse', path: drive.mountPoint })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onNavigate({ type: 'browse', path: drive.mountPoint });
                      }
                    }}
                    className="glass-card group relative flex cursor-pointer flex-col gap-2 sm:gap-4 rounded-[18px] sm:rounded-[20px] px-3.5 py-2.5 sm:p-5 text-left transition-colors duration-150 active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 sm:gap-3.5">
                      <img
                        src={getDriveIconSrc(drive, dark)}
                        alt=""
                        draggable={false}
                        className="size-8 sm:size-11 shrink-0 object-contain"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-ink truncate text-[14px] sm:text-[15px] font-semibold tracking-[-0.01em] leading-tight">
                            {alias}
                          </span>
                          {unmountedCloud && (
                            <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-medium text-amber-400">
                              Unlinked
                            </span>
                          )}
                        </div>
                        <div className="text-ink-faint truncate font-mono text-[10.5px] sm:text-[11px] leading-tight">
                          {subtitle}
                        </div>
                      </div>

                      {!unmountedCloud && (
                        <div className="shrink-0 text-right tabular-nums sm:hidden">
                          <div className="text-ink text-[12px] font-semibold leading-tight">
                            {formatBytes(drive.availableBytes, 0)} free
                          </div>
                          <div className="text-ink-faint text-[10px] leading-tight">
                            of {formatBytes(drive.totalBytes, 0)}
                          </div>
                        </div>
                      )}

                      {extLink && (
                        <a
                          href={extLink}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-ink-dull hover:bg-white/[0.1] light:hover:bg-black/[0.06] hover:text-accent flex size-8 sm:size-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150"
                          title={`Open ${extLink}`}
                          aria-label={`Open ${alias} web link`}
                        >
                          <ArrowSquareOut size={15} weight="bold" />
                        </a>
                      )}
                    </div>

                    {unmountedCloud ? (
                      <div className="hidden sm:flex items-center justify-between pt-2 text-[12px] leading-none">
                        <span className="text-ink-faint">No active rclone mount</span>
                        <span className="text-accent font-medium">Set up →</span>
                      </div>
                    ) : (
                      <div className="space-y-2 sm:space-y-3">
                        <div className="space-y-0 sm:space-y-2">
                          <div className="h-[3px] sm:h-[5px] w-full overflow-hidden rounded-full bg-white/[0.1] light:bg-black/[0.08]">
                            <div
                              className="bg-accent h-full rounded-full"
                              style={{ width: `${Math.max(2, pct)}%` }}
                            />
                          </div>
                          <div className="hidden sm:flex items-center justify-between text-[12px] leading-none tabular-nums">
                            <span className="text-ink font-medium">
                              {formatBytes(drive.availableBytes, 0)} free
                            </span>
                            <span className="text-ink-faint">
                              {formatBytes(drive.totalBytes, 0)}
                            </span>
                          </div>
                        </div>

                        {(() => {
                          const folders =
                            drive.quickFolders.length > 0
                              ? drive.quickFolders
                              : drive.isCloud && !unmountedCloud
                                ? getCachedCloudFolders(drive.mountPoint)
                                : [];
                          if (folders.length > 0) {
                            return (
                              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                                {folders.slice(0, 4).map((qf) => (
                                  <button
                                    key={qf.path}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onNavigate({ type: 'browse', path: qf.path });
                                    }}
                                    className="shrink-0 rounded-full bg-white/[0.06] light:bg-black/[0.045] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10.5px] sm:text-[11px] font-medium text-ink-dull hover:bg-accent/18 hover:text-ink transition-colors duration-150"
                                  >
                                    {qf.name}
                                  </button>
                                ))}
                              </div>
                            );
                          }
                          if (drive.isCloud && !unmountedCloud) {
                            return (
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 rounded-full bg-white/[0.06] light:bg-black/[0.045] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10.5px] sm:text-[11px] font-medium text-ink-dull">
                                  Open to cache folders
                                </span>
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Extra user-configured Cloud web links */}
              {cloudConns.map((c) => (
                <a
                  key={c.id}
                  href={c.webUrl!}
                  target="_blank"
                  rel="noreferrer"
                  className="glass-card flex items-center gap-3 sm:gap-3.5 rounded-[18px] sm:rounded-[20px] px-3.5 py-2.5 sm:p-5 text-left transition-colors duration-150 active:scale-[0.99]"
                >
                  <img
                    src={getCloudIconSrc(`${c.provider} ${c.name} ${c.rcloneRemote ?? ''}`, dark)}
                    alt=""
                    draggable={false}
                    className="size-8 sm:size-11 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                    <div className="text-ink truncate text-[14px] sm:text-[15px] font-semibold leading-tight">{c.name}</div>
                    <div className="text-ink-faint truncate text-[10.5px] sm:text-[11px] leading-tight">
                      {c.rcloneRemote ? `rclone: ${c.rcloneRemote}` : c.webUrl}
                    </div>
                  </div>
                  <ArrowSquareOut size={15} weight="bold" className="text-ink-faint shrink-0" />
                </a>
              ))}
            </div>
          )}
        </section>

        {/* Recent — tapping files opens preview directly, folders navigate */}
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
                className="text-ink-dull hover:text-ink -my-1 px-2 py-1.5 text-xs font-medium transition-colors duration-150"
              >
                See all
              </button>
            </div>
            <div className="glass-card divide-y divide-white/[0.06] light:divide-black/[0.06] overflow-hidden rounded-[20px]">
              {recents.slice(0, 6).map((r) => (
                <button
                  key={r.path}
                  type="button"
                  onClick={() => onOpenRecent(r)}
                  className="hover:bg-white/[0.05] light:hover:bg-black/[0.03] flex min-h-13 sm:h-12 w-full items-center gap-3 px-4 text-left transition-colors duration-150"
                >
                  <FileIcon
                    kind={r.kind}
                    size={22}
                    colorFilter={r.isDir ? getFolderColorFilter(r.path, folderColors) : undefined}
                  />
                  <span className="text-ink flex-1 truncate text-[13.5px] font-medium">
                    {getEntryDisplayName(r.path, r.name, drives, settings)}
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

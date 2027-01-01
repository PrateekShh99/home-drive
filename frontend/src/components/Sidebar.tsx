import {
  Clock,
  FilmStrip,
  House,
  PushPinSlash,
  Sliders,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { formatBytes } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { getSystemIcon, sdIcons } from '../lib/sdIcons';
import { getDriveAlias, isDriveHidden } from '../lib/settings';
import { SD_THEMES, type SdTheme, useIsDarkTheme } from '../lib/theme';
import type { AppSettings, DriveInfo, PinItem, SystemInfo, TabRoute } from '../lib/types';

interface SidebarProps {
  system: SystemInfo | null;
  drives: DriveInfo[];
  pins: PinItem[];
  folderColors?: Record<string, string>;
  settings: AppSettings;
  activeRoute: TabRoute;
  theme: SdTheme;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (route: TabRoute) => void;
  onOpenSettings: () => void;
  onRemovePin: (path: string) => Promise<void>;
}

function normalizePath(p: string): string {
  const isWin = /^[a-zA-Z]:/.test(p) || p.includes('\\');
  const s = isWin ? p.replace(/\//g, '\\').toLowerCase() : p.replace(/\\+/g, '/');
  if (isWin && /^[a-z]:\\?$/.test(s)) return `${s[0]}:\\`;
  if (!isWin && s === '/') return '/';
  return s.replace(isWin ? /\\+$/ : /\/+$/, '');
}

function isSameOrChild(target: string, base: string): boolean {
  const a = normalizePath(target);
  const b = normalizePath(base);
  if (a === b) return true;
  const sep = /^[a-z]:\\/.test(b) || b.includes('\\') ? '\\' : '/';
  return a.startsWith(b.endsWith(sep) ? b : `${b}${sep}`);
}

export function Sidebar({
  system,
  drives,
  pins,
  folderColors,
  settings,
  activeRoute,
  theme,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onOpenSettings,
  onRemovePin,
}: SidebarProps) {
  const dark = useIsDarkTheme();

  let activePinPath: string | null = null;
  let activeDriveId: string | null = null;
  if (activeRoute.type === 'browse') {
    let bestPinLen = -1;
    for (const p of pins) {
      if (isSameOrChild(activeRoute.path, p.path)) {
        const len = normalizePath(p.path).length;
        if (len > bestPinLen) {
          bestPinLen = len;
          activePinPath = p.path;
        }
      }
    }
    if (!activePinPath) {
      let bestDriveLen = -1;
      for (const d of drives) {
        if (isSameOrChild(activeRoute.path, d.mountPoint)) {
          const len = normalizePath(d.mountPoint).length;
          if (len > bestDriveLen) {
            bestDriveLen = len;
            activeDriveId = d.id;
          }
        }
      }
    }
  }

  const go = (route: TabRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  const rowClass = (active: boolean) =>
    clsx(
      'group flex h-11 md:h-9 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-left text-[13.5px] font-medium outline-none transition-all',
      active
        ? 'bg-accent/16 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_26%,transparent)]'
        : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
    );

  const sectionLabel =
    'text-ink-faint px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.07em]';

  const deviceName = settings.deviceName?.trim() || system?.hostname || 'Home Server';
  const currentThemeMeta = SD_THEMES.find((t) => t.id === theme) ?? SD_THEMES[0];
  const visibleDrives = drives.filter((d) => !isDriveHidden(d, settings));

  const navBody = (
    <div className="glass-panel flex h-full flex-col overflow-hidden rounded-[24px] select-none">
      {/* Header height (56px) matches AddressBar & Inspector; inner rail (px-2.5 + px-2.5 = 20px) matches nav rows */}
      <div className="glass-divider-b flex h-14 shrink-0 items-center gap-1.5 px-2.5 safe-pt">
        <button
          onClick={() => go({ type: 'home' })}
          className="flex h-10 md:h-9 min-w-0 flex-1 items-center gap-2.5 rounded-full px-2.5 text-left transition-colors hover:bg-white/[0.05] light:hover:bg-black/[0.04]"
          title={`${deviceName} — Online`}
        >
          <img
            src={getSystemIcon(system?.isWindows ?? true, dark)}
            alt=""
            className="size-[18px] shrink-0 object-contain"
            draggable={false}
          />
          <span className="text-ink min-w-0 flex-1 truncate text-[13.5px] font-semibold tracking-[-0.015em]">
            {deviceName}
          </span>
          <span className="hidden md:inline-block size-2 shrink-0 rounded-full bg-[#34d399] shadow-[0_0_0_3px_rgba(52,211,153,0.18)]" />
        </button>

        <button
          onClick={onCloseMobile}
          className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-10 shrink-0 items-center justify-center rounded-full md:hidden"
          aria-label="Close menu"
        >
          <X size={17} weight="bold" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Sidebar" className="no-scrollbar flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-2.5 py-3.5">
        <section className="space-y-0.5">
          <button onClick={() => go({ type: 'home' })} className={rowClass(activeRoute.type === 'home')}>
            <House
              size={16}
              weight={activeRoute.type === 'home' ? 'fill' : 'bold'}
              className={activeRoute.type === 'home' ? 'text-accent' : 'opacity-75'}
            />
            <span className="flex-1 truncate">Home</span>
          </button>
          <button onClick={() => go({ type: 'recents' })} className={rowClass(activeRoute.type === 'recents')}>
            <Clock
              size={16}
              weight={activeRoute.type === 'recents' ? 'fill' : 'bold'}
              className={activeRoute.type === 'recents' ? 'text-accent' : 'opacity-75'}
            />
            <span className="flex-1 truncate">Recents</span>
          </button>
          <button onClick={() => go({ type: 'media' })} className={rowClass(activeRoute.type === 'media')}>
            <FilmStrip
              size={16}
              weight={activeRoute.type === 'media' ? 'fill' : 'bold'}
              className={activeRoute.type === 'media' ? 'text-accent' : 'opacity-75'}
            />
            <span className="flex-1 truncate">Media</span>
          </button>
        </section>

        {/* Mounted Drives */}
        <section className="space-y-1">
          <div className={sectionLabel}>Drives</div>
          <div className="space-y-0.5">
            {visibleDrives.map((d) => {
              const active = d.id === activeDriveId;
              const alias = getDriveAlias(d, settings);
              return (
                <button
                  key={d.id}
                  onClick={() => go({ type: 'browse', path: d.mountPoint })}
                  className={rowClass(active)}
                  title={d.mountPoint}
                >
                  <img
                    src={d.isCloud ? sdIcons.drive(dark) : sdIcons.hdd(dark)}
                    alt=""
                    className="size-[18px] shrink-0 object-contain"
                    draggable={false}
                  />
                  <span className="flex-1 truncate">{alias}</span>
                  <span className="text-ink-faint text-[11px] font-normal tabular-nums">
                    {formatBytes(d.availableBytes, 0)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Pinned Folders */}
        <section className="space-y-1">
          <div className={sectionLabel}>Pinned</div>
          {pins.length === 0 ? (
            <p className="text-ink-faint px-2.5 py-1.5 text-xs leading-relaxed">
              Pin folders from the inspector.
            </p>
          ) : (
            <div className="space-y-0.5">
              {pins.map((p) => {
                const active = p.path === activePinPath;
                return (
                  <div
                    key={p.path}
                    className={clsx(
                      'group flex h-11 md:h-9 items-center rounded-xl pr-1 transition-all',
                      active
                        ? 'bg-accent/16 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_26%,transparent)]'
                        : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
                    )}
                  >
                    <button
                      onClick={() => go({ type: 'browse', path: p.path })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left text-[13.5px] font-medium"
                      title={p.path}
                    >
                      <img
                        src={sdIcons.folder(dark)}
                        alt=""
                        className="size-[18px] shrink-0 object-contain"
                        style={{ filter: getFolderColorFilter(p.path, folderColors) }}
                        draggable={false}
                      />
                      <span className="truncate">{p.label}</span>
                    </button>
                    <button
                      onClick={() => onRemovePin(p.path)}
                      className="text-ink-faint hover:text-rose-400 flex md:hidden md:group-hover:flex size-8 md:size-7 items-center justify-center rounded-lg"
                      title="Unpin"
                      aria-label={`Unpin ${p.label}`}
                    >
                      <PushPinSlash size={13} weight="bold" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </nav>

      {/* Full-row clickable Settings button locked to the 20px icon rail */}
      <div className="glass-divider-t flex h-13 md:h-12 shrink-0 items-center px-2.5 safe-pb">
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenSettings();
          }}
          className="text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink flex h-10 md:h-8 w-full items-center gap-2.5 rounded-full px-2.5 text-left text-[13px] font-medium transition-colors"
          aria-label="Open settings"
        >
          <Sliders size={15} weight="bold" className="opacity-75" />
          <span className="flex-1 truncate">Settings</span>
          <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-normal text-ink-faint">
            <span>{currentThemeMeta.label.replace(/^Spacedrive\s+/i, '')}</span>
            <span
              className="size-2.5 rounded-full border border-white/25 light:border-black/15"
              style={{ backgroundColor: currentThemeMeta.swatch }}
            />
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:block shrink-0 h-full w-[240px]">
        {navBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex p-2.5 md:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="relative z-10 h-full w-[82vw] max-w-[300px]">
            {navBody}
          </aside>
        </div>
      )}
    </>
  );
}

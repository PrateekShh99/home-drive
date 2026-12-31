import {
  Clock,
  FilmStrip,
  House,
  Palette,
  PushPinSlash,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useState } from 'react';
import { formatBytes } from '../lib/format';
import { getFolderColorFilter } from '../lib/folderColors';
import { getSystemIcon, sdIcons } from '../lib/sdIcons';
import { SD_THEMES, type SdTheme, useIsDarkTheme } from '../lib/theme';
import type { DriveInfo, PinItem, SystemInfo, TabRoute } from '../lib/types';

interface SidebarProps {
  system: SystemInfo | null;
  drives: DriveInfo[];
  pins: PinItem[];
  folderColors?: Record<string, string>;
  activeRoute: TabRoute;
  theme: SdTheme;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (route: TabRoute) => void;
  onChangeTheme: (theme: SdTheme) => void;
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
  activeRoute,
  theme,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onChangeTheme,
  onRemovePin,
}: SidebarProps) {
  const dark = useIsDarkTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Pick a single most-specific sidebar match: longest matching Pinned folder wins over its parent Drive,
  // and longest matching Drive mount wins over "/" (Linux).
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
      'group flex h-10 md:h-9 w-full min-w-0 items-center gap-2.5 rounded-xl px-2.5 text-left text-[13.5px] font-medium outline-none transition-all',
      active
        ? 'bg-accent/16 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_26%,transparent)]'
        : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
    );

  const sectionLabel =
    'text-ink-faint px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.07em]';

  const deviceName = system?.hostname || 'This PC';

  const currentThemeMeta = SD_THEMES.find((t) => t.id === theme) ?? SD_THEMES[0];

  const navBody = (
    <div className="glass-panel flex h-full flex-col overflow-hidden rounded-[24px] select-none">
      {/* Header height (56px) matches AddressBar & Inspector; inner rail (px-2.5 + px-2.5 = 20px) matches nav rows */}
      <div className="glass-divider-b flex h-14 shrink-0 items-center justify-between gap-2 px-2.5 safe-pt">
        <button
          onClick={() => go({ type: 'home' })}
          className="flex h-9 min-w-0 flex-1 items-center gap-2.5 rounded-full px-2.5 text-left transition-colors hover:bg-white/[0.05] light:hover:bg-black/[0.04]"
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
          <span className="size-2 shrink-0 rounded-full bg-[#34d399] shadow-[0_0_0_3px_rgba(52,211,153,0.18)]" />
        </button>

        <button
          onClick={onCloseMobile}
          className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-8 items-center justify-center rounded-full md:hidden"
          aria-label="Close menu"
        >
          <X size={16} weight="bold" />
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
            {drives.map((d) => {
              const active = d.id === activeDriveId;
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
                  <span className="flex-1 truncate">{d.label}</span>
                  <span className="text-ink-faint text-[11px] font-normal tabular-nums">
                    {formatBytes(d.availableBytes, 0)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Pinned Folders (replaced Tags) */}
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
                      'group flex h-10 md:h-9 items-center rounded-xl pr-1 transition-all',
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
                      className="text-ink-faint hover:text-rose-400 hidden size-7 items-center justify-center rounded-lg group-hover:flex"
                      title="Unpin"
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

      {/* Theme popover — flat translucent surface (no nested backdrop-filter discoloration streak) */}
      {settingsOpen && (
        <div className="mx-2.5 mb-2.5 rounded-[18px] border border-white/[0.08] light:border-black/[0.07] bg-white/[0.05] light:bg-black/[0.04] p-2.5 space-y-2">
          <div className="text-ink-faint flex items-center gap-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.07em]">
            <Palette size={12} weight="bold" />
            Theme
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SD_THEMES.map((t, idx) => {
              const shortLabel = t.label.replace(/^Spacedrive\s+/i, '');
              const isOddLast = idx === SD_THEMES.length - 1 && SD_THEMES.length % 2 === 1;
              return (
                <button
                  key={t.id}
                  onClick={() => onChangeTheme(t.id)}
                  className={clsx(
                    'flex h-8 items-center gap-2 rounded-full px-2.5 text-left text-[12px] font-medium transition-colors',
                    isOddLast && 'col-span-2 justify-center',
                    theme === t.id
                      ? 'bg-accent/18 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_32%,transparent)]'
                      : 'text-ink-dull hover:bg-white/[0.07] light:hover:bg-black/[0.05] hover:text-ink',
                  )}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full border border-white/25 light:border-black/15"
                    style={{ backgroundColor: t.swatch }}
                  />
                  <span className="truncate">{shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-row clickable Appearance button locked to the same 20px icon rail as nav rows */}
      <div className="glass-divider-t flex h-12 shrink-0 items-center px-2.5 safe-pb">
        <button
          type="button"
          onClick={() => setSettingsOpen((v) => !v)}
          className={clsx(
            'flex h-8 w-full items-center gap-2.5 rounded-full px-2.5 text-left text-[13px] font-medium transition-colors',
            settingsOpen
              ? 'bg-accent/16 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_26%,transparent)]'
              : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
          )}
          title="Change theme"
          aria-label="Appearance themes"
        >
          <Palette size={15} weight={settingsOpen ? 'fill' : 'bold'} className={settingsOpen ? 'text-accent' : 'opacity-75'} />
          <span className="flex-1 truncate">Appearance</span>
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

import {
  Broom,
  Desktop,
  Eye,
  EyeSlash,
  FilmStrip,
  FolderPlus,
  HardDrives,
  Link as LinkIcon,
  Palette,
  Sliders,
  Trash,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getDriveAlias, getDriveLink, isDriveHidden, normDriveKey } from '../lib/settings';
import { SD_THEMES, type SdTheme } from '../lib/theme';
import type {
  AppSettings,
  CacheStatsResponse,
  DriveInfo,
  SortDir,
  SortField,
  SystemInfo,
  ViewMode,
} from '../lib/types';

interface SettingsModalProps {
  open: boolean;
  system: SystemInfo | null;
  drives: DriveInfo[];
  settings: AppSettings;
  theme: SdTheme;
  onClose: () => void;
  onChangeTheme: (theme: SdTheme) => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onClearRecents: () => Promise<void>;
  onToast: (msg: string) => void;
}

type TabId = 'general' | 'appearance' | 'media' | 'system';

function fmtUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function SettingsModal({
  open,
  system,
  drives,
  settings,
  theme,
  onClose,
  onChangeTheme,
  onSaveSettings,
  onClearRecents,
  onToast,
}: SettingsModalProps) {
  const [tab, setTab] = useState<TabId>('general');
  const [deviceDraft, setDeviceDraft] = useState('');
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<Record<string, string>>({});
  const [mediaRootDraft, setMediaRootDraft] = useState('');
  const [cacheStats, setCacheStats] = useState<CacheStatsResponse | null>(null);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDeviceDraft(settings.deviceName || '');
    const a: Record<string, string> = {};
    const l: Record<string, string> = {};
    for (const d of drives) {
      const k = normDriveKey(d.mountPoint);
      a[k] = settings.driveAliases[k] ?? '';
      l[k] = settings.driveLinks[k] ?? '';
    }
    setAliases(a);
    setLinks(l);
    api.getCacheStats().then(setCacheStats).catch(() => setCacheStats(null));
  }, [open, settings, drives]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const update = (patch: Partial<AppSettings>) => {
    onSaveSettings({ ...settings, ...patch });
  };

  const toggleHideDrive = (drive: DriveInfo) => {
    const key = normDriveKey(drive.mountPoint);
    const hidden = isDriveHidden(drive, settings);
    const nextHidden = hidden
      ? settings.hiddenDrives.filter((h) => normDriveKey(h) !== key)
      : [...settings.hiddenDrives, key];
    update({ hiddenDrives: nextHidden });
  };

  const saveDriveMeta = async (drive: DriveInfo) => {
    const key = normDriveKey(drive.mountPoint);
    const nextAliases = { ...settings.driveAliases };
    const nextLinks = { ...settings.driveLinks };
    const aliasVal = (aliases[key] ?? '').trim();
    const linkVal = (links[key] ?? '').trim();
    if (aliasVal) nextAliases[key] = aliasVal;
    else delete nextAliases[key];
    if (linkVal) nextLinks[key] = linkVal;
    else delete nextLinks[key];
    await onSaveSettings({ ...settings, driveAliases: nextAliases, driveLinks: nextLinks });
    onToast('Drive updated');
  };

  const addMediaRoot = async () => {
    const cleaned = mediaRootDraft.trim();
    if (!cleaned) return;
    if (settings.mediaRoots.includes(cleaned)) {
      setMediaRootDraft('');
      return;
    }
    await onSaveSettings({ ...settings, mediaRoots: [...settings.mediaRoots, cleaned] });
    setMediaRootDraft('');
    onToast('Media folder added');
  };

  const removeMediaRoot = async (path: string) => {
    await onSaveSettings({
      ...settings,
      mediaRoots: settings.mediaRoots.filter((r) => r !== path),
    });
  };

  const handleClearCache = async () => {
    setClearing(true);
    try {
      const stats = await api.clearCache();
      setCacheStats(stats);
      onToast('Thumbnail cache cleared');
    } catch {
      onToast('Could not clear cache');
    } finally {
      setClearing(false);
    }
  };

  const tabs: { id: TabId; label: string; icon: typeof Sliders }[] = [
    { id: 'general', label: 'General', icon: HardDrives },
    { id: 'appearance', label: 'Look', icon: Palette },
    { id: 'media', label: 'Media', icon: FilmStrip },
    { id: 'system', label: 'System', icon: Desktop },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="glass-panel flex w-full sm:max-w-[600px] max-h-[88dvh] sm:max-h-[82vh] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[24px] animate-sd-sheet safe-pb"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grabber */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="h-1 w-9 rounded-full bg-white/25 light:bg-black/20" />
        </div>

        {/* Header */}
        <div className="glass-divider-b flex h-13 shrink-0 items-center justify-between px-4 sm:px-5">
          <div className="flex items-center gap-2">
            <Sliders size={16} weight="bold" className="text-accent" />
            <h2 className="text-ink text-[15.5px] font-semibold tracking-[-0.015em]">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-9 items-center justify-center rounded-full"
            aria-label="Close settings"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Tab strip */}
        <div className="glass-divider-b flex shrink-0 gap-1 overflow-x-auto no-scrollbar px-3 py-2">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={clsx(
                  'flex h-9 flex-1 min-w-[78px] items-center justify-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition-colors',
                  active
                    ? 'bg-accent/18 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_30%,transparent)]'
                    : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
                )}
              >
                <Icon size={14} weight={active ? 'fill' : 'bold'} className={active ? 'text-accent' : ''} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="no-scrollbar flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'general' && (
            <>
              {/* Device Name */}
              <section className="space-y-2">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Device Name
                </div>
                <div className="flex items-center gap-2">
                  <input
                    value={deviceDraft}
                    onChange={(e) => setDeviceDraft(e.target.value)}
                    placeholder={system?.hostname || 'Home Server'}
                    className="h-11 sm:h-9 flex-1 rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-white/[0.05] light:bg-black/[0.03] px-3 text-base sm:text-sm text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await onSaveSettings({ ...settings, deviceName: deviceDraft.trim() || null });
                      onToast('Device name saved');
                    }}
                    className="bg-accent hover:bg-accent-deep h-11 sm:h-9 rounded-xl px-4 text-xs font-semibold text-white transition-transform active:scale-95"
                  >
                    Save
                  </button>
                </div>
                <p className="text-ink-faint text-[11.5px]">
                  Overrides Docker container IDs like <span className="font-mono">{system?.hostname || 'server'}</span>.
                </p>
              </section>

              {/* Drives */}
              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Drives & External Links
                </div>
                <div className="space-y-2.5">
                  {drives.map((d) => {
                    const key = normDriveKey(d.mountPoint);
                    const hidden = isDriveHidden(d, settings);
                    return (
                      <div
                        key={d.id}
                        className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-ink truncate text-[13.5px] font-semibold">
                              {getDriveAlias(d, settings)}
                              {d.isCloud && (
                                <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">
                                  Cloud
                                </span>
                              )}
                            </div>
                            <div className="text-ink-faint truncate font-mono text-[10.5px]">
                              {d.mountPoint}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleHideDrive(d)}
                            className={clsx(
                              'flex h-9 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors',
                              hidden
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-white/[0.06] light:bg-black/[0.05] text-ink-dull hover:text-ink',
                            )}
                            title={hidden ? 'Show drive' : 'Hide drive'}
                          >
                            {hidden ? <EyeSlash size={14} weight="bold" /> : <Eye size={14} weight="bold" />}
                            <span>{hidden ? 'Hidden' : 'Visible'}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            value={aliases[key] ?? ''}
                            onChange={(e) => setAliases((prev) => ({ ...prev, [key]: e.target.value }))}
                            placeholder={`Rename (${d.isCloud ? 'Google Drive' : d.label})`}
                            className="h-10 sm:h-8.5 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/60 px-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                          />
                          <div className="relative flex items-center">
                            <LinkIcon size={13} className="text-ink-faint absolute left-2.5 pointer-events-none" />
                            <input
                              value={links[key] ?? ''}
                              onChange={(e) => setLinks((prev) => ({ ...prev, [key]: e.target.value }))}
                              placeholder={d.isCloud ? 'https://drive.google.com' : 'Optional web link'}
                              className="h-10 sm:h-8.5 w-full rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/60 pl-7.5 pr-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-0.5">
                          <span className="text-ink-faint text-[11px]">
                            {getDriveLink(d, settings) ? 'Quick-open link active on Home' : 'Attach a link to open from Home'}
                          </span>
                          <button
                            type="button"
                            onClick={() => saveDriveMeta(d)}
                            className="text-accent hover:underline text-xs font-semibold px-1 py-1"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Theme
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SD_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeTheme(t.id)}
                      className={clsx(
                        'flex h-11 sm:h-10 items-center gap-2.5 rounded-2xl px-3 text-left text-[13px] font-medium transition-colors',
                        theme === t.id
                          ? 'bg-accent/18 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]'
                          : 'border border-white/[0.07] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] text-ink-dull hover:text-ink',
                      )}
                    >
                      <span
                        className="size-3.5 shrink-0 rounded-full border border-white/25 light:border-black/15"
                        style={{ backgroundColor: t.swatch }}
                      />
                      <span className="truncate">{t.label.replace(/^Spacedrive\s+/i, '')}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Grid Density
                </div>
                <div className="grid grid-cols-3 gap-1.5 rounded-full border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] p-1">
                  {(['compact', 'comfortable', 'large'] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      onClick={() => update({ gridDensity: density })}
                      className={clsx(
                        'h-9 sm:h-8 rounded-full text-xs font-medium capitalize transition-colors',
                        (settings.gridDensity ?? 'comfortable') === density
                          ? 'bg-accent text-white'
                          : 'text-ink-dull hover:text-ink',
                      )}
                    >
                      {density}
                    </button>
                  ))}
                </div>
              </section>

              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                    Default View
                  </label>
                  <select
                    value={settings.defaultView ?? 'grid'}
                    onChange={(e) => update({ defaultView: e.target.value as ViewMode })}
                    className="h-11 sm:h-9 w-full rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-[#1a1c24] light:bg-white px-3 text-base sm:text-xs text-ink outline-none"
                  >
                    <option value="grid">Grid</option>
                    <option value="list">List</option>
                    <option value="columns">Columns (Desktop)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                    Default Sort
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={settings.defaultSort ?? 'name'}
                      onChange={(e) => update({ defaultSort: e.target.value as SortField })}
                      className="h-11 sm:h-9 flex-1 rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-[#1a1c24] light:bg-white px-3 text-base sm:text-xs text-ink outline-none"
                    >
                      <option value="name">Name</option>
                      <option value="modified">Modified</option>
                      <option value="size">Size</option>
                      <option value="kind">Type</option>
                    </select>
                    <select
                      value={settings.defaultSortDir ?? 'asc'}
                      onChange={(e) => update({ defaultSortDir: e.target.value as SortDir })}
                      className="h-11 sm:h-9 w-24 rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-[#1a1c24] light:bg-white px-2.5 text-base sm:text-xs text-ink outline-none"
                    >
                      <option value="asc">Asc</option>
                      <option value="desc">Desc</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-4 py-3">
                <div>
                  <div className="text-ink text-[13.5px] font-medium">Show file extensions</div>
                  <div className="text-ink-faint text-[11.5px]">Display .mkv, .epub, .jpg after names</div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ showExtensions: !(settings.showExtensions ?? true) })}
                  className={clsx(
                    'h-7 w-12 rounded-full p-0.5 transition-colors',
                    (settings.showExtensions ?? true) ? 'bg-accent' : 'bg-white/15 light:bg-black/15',
                  )}
                  aria-label="Toggle file extensions"
                >
                  <div
                    className={clsx(
                      'size-6 rounded-full bg-white shadow transition-transform',
                      (settings.showExtensions ?? true) ? 'translate-x-5' : 'translate-x-0',
                    )}
                  />
                </button>
              </section>
            </>
          )}

          {tab === 'media' && (
            <>
              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Media Folders
                </div>
                <p className="text-ink-faint text-[11.5px]">
                  Restrict the <strong>Media</strong> tab to specific folders (e.g. Movies, Photos). Leave empty to scan all local drives.
                </p>
                <div className="flex gap-2">
                  <input
                    value={mediaRootDraft}
                    onChange={(e) => setMediaRootDraft(e.target.value)}
                    placeholder="/DATA/HDD1/Movies & Shows"
                    className="h-11 sm:h-9 flex-1 rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-white/[0.05] light:bg-black/[0.03] px-3 font-mono text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={addMediaRoot}
                    className="bg-accent hover:bg-accent-deep flex h-11 sm:h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white"
                  >
                    <FolderPlus size={14} weight="bold" /> Add
                  </button>
                </div>

                {/* Quick-pick from existing drive quickFolders */}
                {drives.some((d) => !d.isCloud && d.quickFolders.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {drives
                      .filter((d) => !d.isCloud)
                      .flatMap((d) => d.quickFolders)
                      .filter((qf) => !settings.mediaRoots.includes(qf.path))
                      .slice(0, 8)
                      .map((qf) => (
                        <button
                          key={qf.path}
                          type="button"
                          onClick={async () => {
                            await onSaveSettings({
                              ...settings,
                              mediaRoots: [...settings.mediaRoots, qf.path],
                            });
                            onToast(`Added ${qf.name} to Media`);
                          }}
                          className="rounded-full border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-black/[0.03] px-2.5 py-1 text-[11px] font-medium text-ink-dull hover:text-ink"
                        >
                          + {qf.name}
                        </button>
                      ))}
                  </div>
                )}

                {settings.mediaRoots.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {settings.mediaRoots.map((r) => (
                      <div
                        key={r}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-3 py-2"
                      >
                        <span className="text-ink truncate font-mono text-xs">{r}</span>
                        <button
                          type="button"
                          onClick={() => removeMediaRoot(r)}
                          className="text-ink-faint hover:text-rose-400 flex size-8 shrink-0 items-center justify-center rounded-lg"
                          aria-label="Remove media folder"
                        >
                          <Trash size={14} weight="bold" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-4 py-3">
                <div>
                  <div className="text-ink text-[13.5px] font-medium">Autoplay videos</div>
                  <div className="text-ink-faint text-[11.5px]">Off keeps videos paused on their poster</div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ autoplayVideo: !(settings.autoplayVideo ?? false) })}
                  className={clsx(
                    'h-7 w-12 rounded-full p-0.5 transition-colors',
                    settings.autoplayVideo ? 'bg-accent' : 'bg-white/15 light:bg-black/15',
                  )}
                  aria-label="Toggle autoplay video"
                >
                  <div
                    className={clsx(
                      'size-6 rounded-full bg-white shadow transition-transform',
                      settings.autoplayVideo ? 'translate-x-5' : 'translate-x-0',
                    )}
                  />
                </button>
              </section>

              <section className="space-y-1.5">
                <label className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Default Subtitle Language
                </label>
                <select
                  value={settings.autoSubLang ?? 'off'}
                  onChange={(e) => update({ autoSubLang: e.target.value })}
                  className="h-11 sm:h-9 w-full rounded-xl border border-white/[0.1] light:border-black/[0.1] bg-[#1a1c24] light:bg-white px-3 text-base sm:text-xs text-ink outline-none"
                >
                  <option value="off">Off (manual)</option>
                  <option value="eng">English (auto-pick if present)</option>
                  <option value="first">First available track</option>
                </select>
              </section>
            </>
          )}

          {tab === 'system' && (
            <>
              <section className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] p-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-ink-faint">Server OS</span>
                  <span className="text-ink font-medium">{system ? `${system.osName} (${system.osArch})` : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-faint">Memory</span>
                  <span className="text-ink tabular-nums">
                    {system ? `${formatBytes(system.memoryUsedBytes)} / ${formatBytes(system.memoryTotalBytes)}` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-faint">Uptime</span>
                  <span className="text-ink tabular-nums">{system ? fmtUptime(system.uptimeSeconds) : '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-faint">Token Lock</span>
                  <span className={system?.authEnabled ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                    {system?.authEnabled ? 'Enabled' : 'Open on LAN/VPN'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-faint">Version</span>
                  <span className="text-ink font-mono">{system?.version ?? '0.1.0'}</span>
                </div>
              </section>

              <section className="space-y-2">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Maintenance
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-4 py-3">
                  <div>
                    <div className="text-ink text-[13.5px] font-medium">Thumbnail Cache</div>
                    <div className="text-ink-faint text-[11.5px] tabular-nums">
                      {cacheStats
                        ? `${cacheStats.thumbFiles.toLocaleString()} cached · ${formatBytes(cacheStats.thumbBytes)}`
                        : 'Loading…'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearCache}
                    disabled={clearing}
                    className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
                  >
                    <Broom size={14} weight="bold" />
                    {clearing ? 'Clearing…' : 'Clear'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-4 py-3">
                  <div>
                    <div className="text-ink text-[13.5px] font-medium">Recent History</div>
                    <div className="text-ink-faint text-[11.5px]">Clear recently visited files and folders</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await onClearRecents();
                      onToast('History cleared');
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
                  >
                    <Trash size={14} weight="bold" />
                    Clear
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import {
  ArrowSquareOut,
  Broom,
  Check,
  Cloud,
  Copy,
  Desktop,
  Eye,
  EyeSlash,
  FilmStrip,
  FolderPlus,
  HardDrives,
  Link as LinkIcon,
  Palette,
  Plus,
  Sliders,
  Trash,
  X,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import {
  CLOUD_PROVIDERS,
  getDefaultCloudWebUrl,
  getDriveAlias,
  getDriveLink,
  isDriveHidden,
  normDriveKey,
} from '../lib/settings';
import { SD_THEMES, type SdTheme } from '../lib/theme';
import type {
  AppSettings,
  CacheStatsResponse,
  CloudConnection,
  CloudProvider,
  DriveInfo,
  SortDir,
  SortField,
  SystemInfo,
  ViewMode,
} from '../lib/types';

export type SettingsTabId = 'general' | 'cloud' | 'appearance' | 'media' | 'system';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTabId;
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

function fmtUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function SettingsModal({
  open,
  initialTab = 'general',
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
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [deviceDraft, setDeviceDraft] = useState('');
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<Record<string, string>>({});
  const [mediaRootDraft, setMediaRootDraft] = useState('');
  const [cacheStats, setCacheStats] = useState<CacheStatsResponse | null>(null);
  const [clearing, setClearing] = useState(false);

  // Cloud connection composer
  const [cProvider, setCProvider] = useState<CloudProvider>('gdrive');
  const [cName, setCName] = useState('');
  const [cUrl, setCUrl] = useState('https://drive.google.com');
  const [cRemote, setCRemote] = useState('gdrive:');
  const [cMount, setCMount] = useState('');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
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
  }, [open, initialTab, settings, drives]);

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

  const addCloudConnection = async () => {
    const meta = CLOUD_PROVIDERS.find((p) => p.id === cProvider) ?? CLOUD_PROVIDERS[0];
    const name = cName.trim() || meta.label;
    const conn: CloudConnection = {
      id: makeId(),
      name,
      provider: cProvider,
      webUrl: cUrl.trim() || null,
      rcloneRemote: cRemote.trim() || null,
      mountPath: cMount.trim() || null,
    };
    const next = [...(settings.cloudConnections ?? []), conn];
    await onSaveSettings({ ...settings, cloudConnections: next });
    setCName('');
    setCMount('');
    onToast(`Added ${name}`);
  };

  const removeCloudConnection = async (id: string) => {
    const next = (settings.cloudConnections ?? []).filter((c) => c.id !== id);
    await onSaveSettings({ ...settings, cloudConnections: next });
    onToast('Connection removed');
  };

  const copyCommand = async (key: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(key);
      onToast('Copied rclone command');
      setTimeout(() => setCopiedCmd(null), 1500);
    } catch {
      onToast('Could not copy command');
    }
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

  const tabs: { id: SettingsTabId; label: string; icon: typeof Sliders }[] = [
    { id: 'general', label: 'General', icon: HardDrives },
    { id: 'cloud', label: 'Cloud', icon: Cloud },
    { id: 'appearance', label: 'Look', icon: Palette },
    { id: 'media', label: 'Media', icon: FilmStrip },
    { id: 'system', label: 'System', icon: Desktop },
  ];

  const cloudConns = settings.cloudConnections ?? [];
  const cloudDrives = drives.filter((d) => d.isCloud);
  const sampleCmd = `rclone mount ${cRemote.trim() || 'remote:'} ${cMount.trim() || '/mnt/cloud'} --daemon --vfs-cache-mode writes --allow-other`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/62"
      onClick={onClose}
    >
      <div
        className="glass-panel flex w-full sm:max-w-[620px] max-h-[90dvh] sm:max-h-[82vh] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[24px] animate-sd-sheet"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Symmetric mobile grabber */}
        <div className="flex shrink-0 justify-center pt-3 pb-1 sm:hidden">
          <div className="h-1 w-9 rounded-full bg-white/25 light:bg-black/20" />
        </div>

        {/* Header — balanced top/bottom padding matching divider rhythm */}
        <div className="glass-divider-b flex h-13 sm:h-14 shrink-0 items-center justify-between px-4 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Sliders size={16} weight="bold" className="text-accent" />
            <h2 className="text-ink text-[15.5px] font-semibold tracking-[-0.015em]">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-9 items-center justify-center rounded-full transition-colors duration-150"
            aria-label="Close settings"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Tab strip — all 5 tabs fit neatly inside 390px iPhone with equal py-2.5 spacing */}
        <div className="glass-divider-b flex shrink-0 gap-1 px-2.5 sm:px-3.5 py-2.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={clsx(
                  'flex h-9 min-w-0 flex-1 items-center justify-center gap-1 sm:gap-1.5 rounded-full px-1.5 sm:px-3 text-[11.5px] sm:text-[12.5px] font-medium transition-colors duration-150',
                  active
                    ? 'bg-accent/18 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_32%,transparent)]'
                    : 'text-ink-dull hover:bg-white/[0.06] light:hover:bg-black/[0.04] hover:text-ink',
                )}
              >
                <Icon size={13} weight={active ? 'fill' : 'bold'} className={clsx('shrink-0 hidden sm:inline', active ? 'text-accent' : '')} />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="no-scrollbar scroll-smooth-touch flex-1 overflow-y-auto px-4 sm:px-5 py-5 space-y-5">
          {tab === 'general' && (
            <>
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
                    className="bg-accent hover:bg-accent-deep h-11 sm:h-9 rounded-xl px-4 text-xs font-semibold text-white active:scale-95"
                  >
                    Save
                  </button>
                </div>
                <p className="text-ink-faint text-[11.5px]">
                  Overrides container hostnames like <span className="font-mono">{system?.hostname || 'server'}</span>.
                </p>
              </section>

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
                        className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] p-3.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-ink flex items-center gap-2 truncate text-[13.5px] font-semibold">
                              <span className="truncate">{getDriveAlias(d, settings)}</span>
                              {d.isCloud && (
                                <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">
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
                              'flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors duration-150',
                              hidden
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-white/[0.06] light:bg-black/[0.05] text-ink-dull hover:text-ink',
                            )}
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
                            className="h-10 sm:h-9 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 px-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                          />
                          <div className="relative flex items-center">
                            <LinkIcon size={13} className="text-ink-faint absolute left-2.5 pointer-events-none" />
                            <input
                              value={links[key] ?? ''}
                              onChange={(e) => setLinks((prev) => ({ ...prev, [key]: e.target.value }))}
                              placeholder={getDefaultCloudWebUrl(d) ?? 'Optional web link'}
                              className="h-10 sm:h-9 w-full rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 pl-7.5 pr-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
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

          {tab === 'cloud' && (
            <>
              {/* Detected cloud mounts status */}
              {cloudDrives.length > 0 && (
                <section className="space-y-2.5">
                  <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                    Detected Cloud Mounts
                  </div>
                  <div className="space-y-2">
                    {cloudDrives.map((d) => {
                      const mounted = d.isMounted !== false;
                      const url = getDriveLink(d, settings) ?? getDefaultCloudWebUrl(d);
                      const cmd = `rclone mount gdrive: ${d.mountPoint} --daemon --vfs-cache-mode writes --allow-other`;
                      return (
                        <div
                          key={d.id}
                          className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-ink truncate text-[13.5px] font-semibold">
                                  {getDriveAlias(d, settings)}
                                </span>
                                <span
                                  className={clsx(
                                    'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium',
                                    mounted
                                      ? 'bg-emerald-500/15 text-emerald-400'
                                      : 'bg-amber-500/15 text-amber-400',
                                  )}
                                >
                                  {mounted ? 'Mounted' : 'Not mounted'}
                                </span>
                              </div>
                              <div className="text-ink-faint truncate font-mono text-[10.5px]">
                                {d.mountPoint}
                              </div>
                            </div>
                            {url && (
                              <a
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3 text-[11.5px] font-medium text-ink hover:bg-white/[0.12]"
                              >
                                Open <ArrowSquareOut size={12} weight="bold" />
                              </a>
                            )}
                          </div>

                          {!mounted && (
                            <div className="space-y-1.5">
                              <p className="text-ink-faint text-[11.5px]">
                                This folder is empty because no active rclone FUSE mount is attached. Run this on your server host:
                              </p>
                              <div className="flex items-center gap-2 rounded-xl bg-black/35 light:bg-slate-900/5 px-3 py-2">
                                <code className="text-ink min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[10.5px] no-scrollbar">
                                  {cmd}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => copyCommand(d.id, cmd)}
                                  className="text-accent shrink-0 flex items-center gap-1 text-[11px] font-semibold"
                                >
                                  {copiedCmd === d.id ? <Check size={13} weight="bold" /> : <Copy size={13} weight="bold" />}
                                  {copiedCmd === d.id ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Add another cloud service */}
              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Add Cloud Connection
                </div>
                <div className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] p-3.5 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={cProvider}
                      onChange={(e) => {
                        const p = e.target.value as CloudProvider;
                        setCProvider(p);
                        const meta = CLOUD_PROVIDERS.find((x) => x.id === p);
                        if (meta) {
                          setCUrl(meta.defaultUrl);
                          setCRemote(meta.rcloneHint);
                        }
                      }}
                      className="h-10 sm:h-9 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-[#1a1c24] light:bg-white px-3 text-base sm:text-xs text-ink outline-none"
                    >
                      {CLOUD_PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder="Display name (e.g. Work OneDrive)"
                      className="h-10 sm:h-9 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 px-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                    />
                  </div>
                  <input
                    value={cUrl}
                    onChange={(e) => setCUrl(e.target.value)}
                    placeholder="Web URL (https://...)"
                    className="h-10 sm:h-9 w-full rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 px-3 text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      value={cRemote}
                      onChange={(e) => setCRemote(e.target.value)}
                      placeholder="rclone remote (e.g. onedrive:)"
                      className="h-10 sm:h-9 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 px-3 font-mono text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                    />
                    <input
                      value={cMount}
                      onChange={(e) => setCMount(e.target.value)}
                      placeholder="Optional mount (/mnt/onedrive)"
                      className="h-10 sm:h-9 rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-white/70 px-3 font-mono text-base sm:text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => copyCommand('composer', sampleCmd)}
                      className="text-ink-dull hover:text-ink flex items-center gap-1 text-[11.5px] font-medium"
                    >
                      {copiedCmd === 'composer' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                      Copy rclone mount command
                    </button>
                    <button
                      type="button"
                      onClick={addCloudConnection}
                      className="bg-accent hover:bg-accent-deep flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white active:scale-95"
                    >
                      <Plus size={14} weight="bold" /> Save Connection
                    </button>
                  </div>
                </div>
              </section>

              {/* Saved Cloud Connections */}
              {cloudConns.length > 0 && (
                <section className="space-y-2">
                  <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                    Saved Connections
                  </div>
                  <div className="space-y-2">
                    {cloudConns.map((c) => {
                      const matchedDrive = c.mountPath
                        ? drives.find((d) => normDriveKey(d.mountPoint) === normDriveKey(c.mountPath!))
                        : undefined;
                      const status = matchedDrive
                        ? matchedDrive.isMounted !== false
                          ? 'Mounted'
                          : 'Unlinked'
                        : 'Web link';
                      return (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-3.5 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-ink truncate text-[13px] font-semibold">{c.name}</span>
                              <span className="rounded-full bg-white/[0.08] light:bg-black/[0.06] px-2 py-0.5 text-[10px] text-ink-dull">
                                {status}
                              </span>
                            </div>
                            <div className="text-ink-faint truncate text-[11px]">
                              {c.webUrl || c.mountPath || c.rcloneRemote}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {c.webUrl && (
                              <a
                                href={c.webUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-ink-dull hover:text-accent flex size-8 items-center justify-center rounded-full"
                                aria-label={`Open ${c.name}`}
                              >
                                <ArrowSquareOut size={15} weight="bold" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => removeCloudConnection(c.id)}
                              className="text-ink-faint hover:text-rose-400 flex size-8 items-center justify-center rounded-full"
                              aria-label={`Remove ${c.name}`}
                            >
                              <Trash size={14} weight="bold" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}

          {tab === 'appearance' && (
            <>
              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Theme
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SD_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChangeTheme(t.id)}
                      className={clsx(
                        'flex h-12 items-center gap-2.5 rounded-2xl px-3 text-left text-[12.5px] font-medium transition-colors duration-150',
                        theme === t.id
                          ? 'bg-accent/18 text-ink shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_38%,transparent)]'
                          : 'border border-white/[0.07] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] text-ink-dull hover:text-ink',
                      )}
                    >
                      <span
                        className="relative flex size-5 shrink-0 items-center justify-center rounded-full border border-white/25 light:border-black/15"
                        style={{ backgroundColor: t.swatch }}
                      >
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: t.accent }}
                        />
                      </span>
                      <span className="truncate">{t.label}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="text-ink-faint text-[10.5px] font-semibold uppercase tracking-[0.07em]">
                  Grid Density
                </div>
                <div className="grid grid-cols-3 gap-1.5 rounded-full border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] p-1">
                  {(['compact', 'comfortable', 'large'] as const).map((density) => (
                    <button
                      key={density}
                      type="button"
                      onClick={() => update({ gridDensity: density })}
                      className={clsx(
                        'h-9 sm:h-8 rounded-full text-xs font-medium capitalize transition-colors duration-150',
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

              <section className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-4 py-3">
                <div>
                  <div className="text-ink text-[13.5px] font-medium">Show file extensions</div>
                  <div className="text-ink-faint text-[11.5px]">Display .mkv, .epub, .jpg after names</div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ showExtensions: !(settings.showExtensions ?? true) })}
                  className={clsx(
                    'h-7 w-12 rounded-full p-0.5 transition-colors duration-150',
                    (settings.showExtensions ?? true) ? 'bg-accent' : 'bg-white/15 light:bg-black/15',
                  )}
                  aria-label="Toggle file extensions"
                >
                  <div
                    className={clsx(
                      'size-6 rounded-full bg-white shadow transition-transform duration-150',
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
                  Restrict the <strong>Media</strong> tab to specific folders. Leave empty to scan all local drives.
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
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-3 py-2"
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

              <section className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-4 py-3">
                <div>
                  <div className="text-ink text-[13.5px] font-medium">Autoplay videos</div>
                  <div className="text-ink-faint text-[11.5px]">Off keeps videos paused on their poster</div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ autoplayVideo: !(settings.autoplayVideo ?? false) })}
                  className={clsx(
                    'h-7 w-12 rounded-full p-0.5 transition-colors duration-150',
                    settings.autoplayVideo ? 'bg-accent' : 'bg-white/15 light:bg-black/15',
                  )}
                  aria-label="Toggle autoplay video"
                >
                  <div
                    className={clsx(
                      'size-6 rounded-full bg-white shadow transition-transform duration-150',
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
              <section className="rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] p-4 space-y-2.5 text-xs">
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
                <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-4 py-3">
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
                    className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors duration-150"
                  >
                    <Broom size={14} weight="bold" />
                    {clearing ? 'Clearing…' : 'Clear'}
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] light:border-black/[0.07] bg-white/[0.035] light:bg-black/[0.025] px-4 py-3">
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
                    className="flex h-9 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors duration-150"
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

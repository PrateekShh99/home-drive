import {
  ArrowSquareOut,
  Broom,
  CaretDown,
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
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import { getCloudIconSrc, getDriveIconSrc } from '../lib/sdIcons';
import {
  CLOUD_PROVIDERS,
  FOLDER_BLUEPRINTS,
  getDefaultCloudWebUrl,
  getDriveAlias,
  getDriveLink,
  isDriveHidden,
  normDriveKey,
} from '../lib/settings';
import { SD_THEMES, type SdTheme, useIsDarkTheme } from '../lib/theme';
import type {
  AppSettings,
  CacheStatsResponse,
  CloudConnection,
  CloudProvider,
  DriveInfo,
  FolderBlueprint,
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

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={clsx(
        'relative h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors duration-150',
        checked ? 'bg-accent' : 'bg-white/15 light:bg-black/15',
      )}
    >
      <span
        className={clsx(
          'block size-6 rounded-full bg-white shadow transition-transform duration-150',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </button>
  );
}

const sectionHeading = 'px-1 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-faint';
const groupSurface =
  'overflow-hidden rounded-[20px] bg-white/[0.045] light:bg-black/[0.03] divide-y divide-white/[0.06] light:divide-black/[0.06]';
const inputClass =
  'h-10 sm:h-9 w-full rounded-xl bg-white/[0.06] light:bg-black/[0.045] px-3 text-base sm:text-[13px] text-ink placeholder:text-ink-faint outline-none focus:ring-2 focus:ring-accent/45';
const selectClass =
  'h-9 rounded-xl bg-white/[0.07] light:bg-black/[0.05] px-2.5 pr-7 text-[13px] font-medium text-ink outline-none focus:ring-2 focus:ring-accent/45 cursor-pointer';
const optStyle = 'bg-[#12141c] text-white light:bg-white light:text-slate-900';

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
  const dark = useIsDarkTheme();
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [deviceDraft, setDeviceDraft] = useState('');
  const [expandedDriveId, setExpandedDriveId] = useState<string | null>(null);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [links, setLinks] = useState<Record<string, string>>({});
  const [mediaRootDraft, setMediaRootDraft] = useState('');
  const [bpPathDraft, setBpPathDraft] = useState('');
  const [bpTypeDraft, setBpTypeDraft] = useState<FolderBlueprint>('books');
  const [cacheStats, setCacheStats] = useState<CacheStatsResponse | null>(null);
  const [clearing, setClearing] = useState(false);
  const [showAddCloud, setShowAddCloud] = useState(false);

  // Cloud connection composer
  const [cProvider, setCProvider] = useState<CloudProvider>('gdrive');
  const [cName, setCName] = useState('');
  const [cUrl, setCUrl] = useState('https://drive.google.com');
  const [cRemote, setCRemote] = useState('gdrive:');
  const [cMount, setCMount] = useState('');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const wasOpenRef = useRef(false);
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);

  // Initialize tab & drafts ONLY when opening the modal (never reset tab when saving a setting!)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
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
      setExpandedDriveId(null);
      setShowAddCloud(false);
      api.getCacheStats().then(setCacheStats).catch(() => setCacheStats(null));
    }
    wasOpenRef.current = open;
  }, [open, initialTab, settings, drives]);

  // Smooth slide-up open and slide-down close lifecycle
  useEffect(() => {
    if (open) {
      setMounted(true);
      setDragY(0);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    setDragY(0);
    const t = window.setTimeout(() => setMounted(false), 270);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const update = (patch: Partial<AppSettings>) => {
    onSaveSettings({ ...settings, ...patch });
  };

  const deviceDirty = deviceDraft.trim() !== (settings.deviceName ?? '').trim();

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
    setExpandedDriveId(null);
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
    setShowAddCloud(false);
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

  const setFolderBlueprintRule = async (rawPath: string, bp: FolderBlueprint | null) => {
    const cleaned = rawPath.trim();
    if (!cleaned) return;
    const key = normDriveKey(cleaned);
    const next: Record<string, FolderBlueprint> = {};
    for (const [k, v] of Object.entries(settings.folderBlueprints ?? {})) {
      if (normDriveKey(k) !== key) next[k] = v;
    }
    if (bp) next[cleaned] = bp;
    await onSaveSettings({ ...settings, folderBlueprints: next });
  };

  const addFolderBlueprint = async () => {
    const cleaned = bpPathDraft.trim();
    if (!cleaned) return;
    await setFolderBlueprintRule(cleaned, bpTypeDraft);
    setBpPathDraft('');
    onToast('Folder blueprint saved');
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

  const onDragStart = (e: React.TouchEvent) => {
    dragStartY.current = e.touches[0]?.clientY ?? null;
  };
  const onDragMove = (e: React.TouchEvent) => {
    if (dragStartY.current === null) return;
    const dy = (e.touches[0]?.clientY ?? dragStartY.current) - dragStartY.current;
    setDragY(dy > 0 ? dy : 0);
  };
  const onDragEnd = () => {
    if (dragY > 90) onClose();
    setDragY(0);
    dragStartY.current = null;
  };

  return (
    <div
      className={clsx(
        'sheet-backdrop fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/62',
        shown ? 'opacity-100' : 'opacity-0 pointer-events-none',
      )}
      onClick={onClose}
    >
      <div
        className={clsx(
          'glass-panel flex w-full sm:max-w-[560px] h-[82dvh] sm:h-[620px] max-h-[88dvh] sm:max-h-[84vh] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[24px]',
          dragY === 0 && 'sheet-panel',
          dragY === 0 && (shown ? 'sheet-panel-open' : 'sheet-panel-closed'),
        )}
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          ...(dragY > 0 ? { transform: `translate3d(0, ${dragY}px, 0)` } : undefined),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grabber (swipe down anywhere on grabber/header to dismiss) */}
        <div
          className="flex shrink-0 cursor-grab justify-center pt-2.5 pb-1 sm:hidden touch-none"
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
        >
          <div className="h-1 w-9 rounded-full bg-white/25 light:bg-black/20" />
        </div>

        {/* Clean header */}
        <div
          className="flex h-12 sm:h-14 shrink-0 items-center justify-between px-4 sm:px-5 touch-none sm:touch-auto"
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
        >
          <div className="flex items-center gap-2">
            <Sliders size={16} weight="bold" className="text-accent" />
            <h2 className="text-ink text-[15.5px] font-semibold tracking-[-0.015em]">Settings</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex size-8 items-center justify-center rounded-full transition-colors duration-150"
            aria-label="Close settings"
          >
            <X size={16} weight="bold" />
          </button>
        </div>

        {/* Clean segmented tab pill bar */}
        <div className="px-4 sm:px-5 pb-3 shrink-0">
          <div className="flex gap-0.5 rounded-full bg-white/[0.055] light:bg-black/[0.045] p-1">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={clsx(
                    'flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-full px-1.5 text-[11.5px] sm:text-[12px] font-medium transition-colors duration-150 whitespace-nowrap',
                    active
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-ink-dull hover:text-ink',
                  )}
                >
                  <Icon size={12} weight={active ? 'fill' : 'bold'} className="hidden sm:inline shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        <div className="no-scrollbar scroll-smooth-touch flex-1 overflow-y-auto px-4 sm:px-5 pb-6 pt-1 space-y-6">
          {tab === 'general' && (
            <>
              <section className="space-y-2">
                <div className={sectionHeading}>Device</div>
                <div className="rounded-[20px] bg-white/[0.045] light:bg-black/[0.03] px-4 py-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={deviceDraft}
                      onChange={(e) => setDeviceDraft(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter' && deviceDirty) {
                          await onSaveSettings({ ...settings, deviceName: deviceDraft.trim() || null });
                          onToast('Device name saved');
                        }
                      }}
                      placeholder={system?.hostname || 'Home Server'}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      disabled={!deviceDirty}
                      onClick={async () => {
                        await onSaveSettings({ ...settings, deviceName: deviceDraft.trim() || null });
                        onToast('Device name saved');
                      }}
                      className={clsx(
                        'h-10 sm:h-9 shrink-0 rounded-xl px-4 text-xs font-semibold transition-colors',
                        deviceDirty
                          ? 'bg-accent hover:bg-accent-deep text-white'
                          : 'bg-white/[0.06] light:bg-black/[0.05] text-ink-faint cursor-not-allowed',
                      )}
                    >
                      Save
                    </button>
                  </div>
                  <p className="text-ink-faint text-[11px] px-0.5">
                    Shown on Home and in the browser tab. Default: <span className="font-mono">{system?.hostname || 'server'}</span>
                  </p>
                </div>
              </section>

              <section className="space-y-2">
                <div className={sectionHeading}>Drives</div>
                <div className={groupSurface}>
                  {drives.map((d) => {
                    const key = normDriveKey(d.mountPoint);
                    const hidden = isDriveHidden(d, settings);
                    const isOpen = expandedDriveId === d.id;
                    return (
                      <div key={d.id} className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={getDriveIconSrc(d, dark)}
                            alt=""
                            className="size-7 shrink-0 object-contain"
                            draggable={false}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-ink truncate text-[13.5px] font-medium">
                                {getDriveAlias(d, settings)}
                              </span>
                              {d.isCloud && (
                                <span className="shrink-0 rounded-full bg-accent/15 px-1.5 py-0.5 text-[9.5px] font-medium text-accent">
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
                              'flex size-8 shrink-0 items-center justify-center rounded-full transition-colors',
                              hidden
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink',
                            )}
                            title={hidden ? 'Show drive' : 'Hide drive'}
                            aria-label={hidden ? `Show ${d.label}` : `Hide ${d.label}`}
                          >
                            {hidden ? <EyeSlash size={15} weight="bold" /> : <Eye size={15} weight="bold" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedDriveId(isOpen ? null : d.id)}
                            className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-white/[0.06] light:bg-black/[0.05] px-2.5 text-[11.5px] font-medium text-ink-dull hover:text-ink"
                          >
                            <span>Edit</span>
                            <CaretDown
                              size={11}
                              weight="bold"
                              className={clsx('transition-transform duration-150', isOpen && 'rotate-180')}
                            />
                          </button>
                        </div>

                        {isOpen && (
                          <div className="mt-3 space-y-2 pt-3 border-t border-white/[0.06] light:border-black/[0.06]">
                            <input
                              value={aliases[key] ?? ''}
                              onChange={(e) => setAliases((prev) => ({ ...prev, [key]: e.target.value }))}
                              placeholder={`Display name (${d.isCloud ? 'Google Drive' : d.label})`}
                              className={inputClass}
                            />
                            <div className="relative flex items-center">
                              <LinkIcon size={13} className="text-ink-faint absolute left-3 pointer-events-none" />
                              <input
                                value={links[key] ?? ''}
                                onChange={(e) => setLinks((prev) => ({ ...prev, [key]: e.target.value }))}
                                placeholder={getDefaultCloudWebUrl(d) ?? 'Optional external link (https://...)'}
                                className={clsx(inputClass, 'pl-8')}
                              />
                            </div>
                            <div className="flex justify-end gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => setExpandedDriveId(null)}
                                className="h-8 rounded-full px-3 text-xs font-medium text-ink-dull hover:text-ink"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveDriveMeta(d)}
                                className="bg-accent hover:bg-accent-deep h-8 rounded-full px-4 text-xs font-semibold text-white"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {tab === 'cloud' && (
            <>
              {cloudDrives.length > 0 && (
                <section className="space-y-2">
                  <div className={sectionHeading}>Cloud Mounts</div>
                  <div className={groupSurface}>
                    {cloudDrives.map((d) => {
                      const mounted = d.isMounted !== false;
                      const url = getDriveLink(d, settings) ?? getDefaultCloudWebUrl(d);
                      const cmd = `rclone mount gdrive: ${d.mountPoint} --daemon --vfs-cache-mode writes --allow-other`;
                      return (
                        <div key={d.id} className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <img
                                src={getDriveIconSrc(d, dark)}
                                alt=""
                                className="size-8 shrink-0 object-contain"
                                draggable={false}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-ink truncate text-[13.5px] font-medium">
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
                                    {mounted ? 'Mounted' : 'Unlinked'}
                                  </span>
                                </div>
                                <div className="text-ink-faint truncate font-mono text-[10.5px]">
                                  {d.mountPoint}
                                </div>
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
                            <div className="flex items-center gap-2 rounded-xl bg-black/30 light:bg-slate-900/[0.06] px-3 py-2">
                              <code className="text-ink-dull min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[10.5px] no-scrollbar">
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
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-faint">
                    Connections
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddCloud((v) => !v)}
                    className="flex items-center gap-1 text-[11.5px] font-semibold text-accent hover:opacity-80"
                  >
                    <Plus size={12} weight="bold" /> {showAddCloud ? 'Cancel' : 'Add'}
                  </button>
                </div>

                {showAddCloud && (
                  <div className="rounded-[20px] bg-white/[0.045] light:bg-black/[0.03] p-4 space-y-2.5">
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
                        className={clsx(inputClass, 'cursor-pointer')}
                      >
                        {CLOUD_PROVIDERS.map((p) => (
                          <option key={p.id} value={p.id} className={optStyle}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                      <input
                        value={cName}
                        onChange={(e) => setCName(e.target.value)}
                        placeholder="Label (e.g. Work OneDrive)"
                        className={inputClass}
                      />
                    </div>
                    <input
                      value={cUrl}
                      onChange={(e) => setCUrl(e.target.value)}
                      placeholder="Web URL (https://...)"
                      className={inputClass}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        value={cRemote}
                        onChange={(e) => setCRemote(e.target.value)}
                        placeholder="rclone remote (onedrive:)"
                        className={clsx(inputClass, 'font-mono text-xs')}
                      />
                      <input
                        value={cMount}
                        onChange={(e) => setCMount(e.target.value)}
                        placeholder="Mount path (/mnt/onedrive)"
                        className={clsx(inputClass, 'font-mono text-xs')}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => copyCommand('composer', sampleCmd)}
                        className="text-ink-dull hover:text-ink flex items-center gap-1 text-[11.5px] font-medium"
                      >
                        {copiedCmd === 'composer' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                        Copy rclone command
                      </button>
                      <button
                        type="button"
                        onClick={addCloudConnection}
                        className="bg-accent hover:bg-accent-deep h-8 rounded-full px-4 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {cloudConns.length === 0 && !showAddCloud ? (
                  <div className="rounded-[20px] bg-white/[0.03] light:bg-black/[0.025] px-4 py-6 text-center text-xs text-ink-faint">
                    No extra cloud links saved yet. Tap <span className="text-ink font-medium">+ Add</span> for OneDrive, Dropbox, S3, or WebDAV.
                  </div>
                ) : cloudConns.length > 0 ? (
                  <div className={groupSurface}>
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
                        <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                          <img
                            src={getCloudIconSrc(`${c.provider} ${c.name} ${c.rcloneRemote ?? ''}`, dark)}
                            alt=""
                            className="size-7 shrink-0 object-contain"
                            draggable={false}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-ink truncate text-[13.5px] font-medium">{c.name}</span>
                              <span className="rounded-full bg-white/[0.07] light:bg-black/[0.05] px-2 py-0.5 text-[10px] text-ink-dull">
                                {status}
                              </span>
                            </div>
                            <div className="text-ink-faint truncate text-[11px]">
                              {c.webUrl || c.mountPath || c.rcloneRemote}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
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
                ) : null}
              </section>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <section className="space-y-2">
                <div className={sectionHeading}>Theme</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SD_THEMES.map((t) => {
                    const active = theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onChangeTheme(t.id)}
                        className={clsx(
                          'flex h-11 items-center gap-2.5 rounded-2xl px-3 text-left text-[12.5px] font-medium transition-colors duration-150',
                          active
                            ? 'bg-accent/18 text-ink ring-1 ring-inset ring-accent/55'
                            : 'bg-white/[0.045] light:bg-black/[0.03] text-ink-dull hover:text-ink',
                        )}
                      >
                        <span
                          className="relative flex size-5 shrink-0 items-center justify-center rounded-full border border-white/25 light:border-black/15"
                          style={{ backgroundColor: t.swatch }}
                        >
                          <span className="size-2 rounded-full" style={{ backgroundColor: t.accent }} />
                        </span>
                        <span className="truncate">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="space-y-2">
                <div className={sectionHeading}>Display</div>
                <div className={groupSurface}>
                  {/* Grid Density */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3">
                    <div>
                      <div className="text-ink text-[13.5px] font-medium">Grid size</div>
                      <div className="text-ink-faint text-[11px]">Thumbnail card spacing</div>
                    </div>
                    <div className="grid grid-cols-3 gap-0.5 rounded-full bg-white/[0.06] light:bg-black/[0.05] p-0.5 sm:w-[228px]">
                      {(['compact', 'comfortable', 'large'] as const).map((density) => {
                        const active = (settings.gridDensity ?? 'comfortable') === density;
                        return (
                          <button
                            key={density}
                            type="button"
                            onClick={() => update({ gridDensity: density })}
                            className={clsx(
                              'h-8 sm:h-7 rounded-full text-[11.5px] font-medium capitalize transition-colors duration-150',
                              active ? 'bg-accent text-white shadow-sm' : 'text-ink-dull hover:text-ink',
                            )}
                          >
                            {density === 'comfortable' ? 'Default' : density}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Default View */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-ink text-[13.5px] font-medium">Default view</span>
                    <select
                      value={settings.defaultView ?? 'grid'}
                      onChange={(e) => update({ defaultView: e.target.value as ViewMode })}
                      className={selectClass}
                    >
                      <option value="grid" className={optStyle}>Grid</option>
                      <option value="list" className={optStyle}>List</option>
                      <option value="columns" className={optStyle}>Columns</option>
                    </select>
                  </div>

                  {/* Default Sort */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-ink text-[13.5px] font-medium">Default sort</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={settings.defaultSort ?? 'name'}
                        onChange={(e) => update({ defaultSort: e.target.value as SortField })}
                        className={selectClass}
                      >
                        <option value="name" className={optStyle}>Name</option>
                        <option value="modified" className={optStyle}>Modified</option>
                        <option value="size" className={optStyle}>Size</option>
                        <option value="kind" className={optStyle}>Type</option>
                      </select>
                      <select
                        value={settings.defaultSortDir ?? 'asc'}
                        onChange={(e) => update({ defaultSortDir: e.target.value as SortDir })}
                        className={selectClass}
                      >
                        <option value="asc" className={optStyle}>Asc</option>
                        <option value="desc" className={optStyle}>Desc</option>
                      </select>
                    </div>
                  </div>

                  {/* File extensions */}
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-ink text-[13.5px] font-medium">File extensions</div>
                      <div className="text-ink-faint text-[11px]">Show .mkv, .epub, .jpg</div>
                    </div>
                    <Toggle
                      checked={settings.showExtensions ?? true}
                      onChange={() => update({ showExtensions: !(settings.showExtensions ?? true) })}
                      label="Toggle file extensions"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <div className={sectionHeading}>Folder Blueprints</div>
                <div className="rounded-[20px] bg-white/[0.045] light:bg-black/[0.03] p-4 space-y-3">
                  <p className="text-ink-faint text-[11.5px] leading-relaxed">
                    Choose a custom layout for any folder (subfolders inherit it). Everything else uses <strong className="text-ink">Files</strong>.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={bpPathDraft}
                      onChange={(e) => setBpPathDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void addFolderBlueprint();
                      }}
                      placeholder="/path/to/folder"
                      className={clsx(inputClass, 'font-mono text-xs sm:min-w-0 sm:flex-1')}
                    />
                    <div className="flex gap-2 shrink-0">
                      <select
                        value={bpTypeDraft}
                        onChange={(e) => setBpTypeDraft(e.target.value as FolderBlueprint)}
                        className={clsx(selectClass, 'h-10 sm:h-9 flex-1 sm:flex-none')}
                        aria-label="Blueprint layout"
                      >
                        {FOLDER_BLUEPRINTS.map((bp) => (
                          <option key={bp.id} value={bp.id} className={optStyle}>
                            {bp.shortLabel}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => void addFolderBlueprint()}
                        className="bg-accent hover:bg-accent-deep flex h-10 sm:h-9 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs font-semibold text-white"
                      >
                        <Plus size={13} weight="bold" /> Add
                      </button>
                    </div>
                  </div>

                  {drives.some((d) => !d.isCloud && d.quickFolders.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
                      {drives
                        .filter((d) => !d.isCloud)
                        .flatMap((d) => d.quickFolders)
                        .filter(
                          (qf) =>
                            !Object.keys(settings.folderBlueprints ?? {}).some(
                              (k) => normDriveKey(k) === normDriveKey(qf.path),
                            ),
                        )
                        .slice(0, 8)
                        .map((qf) => (
                          <button
                            key={qf.path}
                            type="button"
                            onClick={() => setBpPathDraft(qf.path)}
                            className="rounded-full bg-white/[0.06] light:bg-black/[0.05] px-2.5 py-1 text-[11px] font-medium text-ink-dull hover:text-ink"
                          >
                            + {qf.name}
                          </button>
                        ))}
                    </div>
                  )}

                  {Object.keys(settings.folderBlueprints ?? {}).length === 0 ? (
                    <div className="rounded-xl bg-black/15 light:bg-black/[0.025] px-3 py-3 text-center text-[11.5px] text-ink-faint">
                      No custom blueprints yet. You can also set a folder&apos;s layout from its right-click preview pane.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.06] light:divide-black/[0.06] rounded-xl bg-black/20 light:bg-black/[0.03] overflow-hidden">
                      {Object.entries(settings.folderBlueprints ?? {}).map(([path, bp]) => (
                        <div key={path} className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="text-ink min-w-0 flex-1 truncate font-mono text-[11.5px]" title={path}>
                            {path}
                          </span>
                          <select
                            value={bp}
                            onChange={(e) => void setFolderBlueprintRule(path, e.target.value as FolderBlueprint)}
                            className="h-7 shrink-0 rounded-lg bg-white/[0.08] light:bg-black/[0.06] px-2 text-[11.5px] font-medium text-ink outline-none cursor-pointer"
                            aria-label={`Blueprint for ${path}`}
                          >
                            {FOLDER_BLUEPRINTS.map((opt) => (
                              <option key={opt.id} value={opt.id} className={optStyle}>
                                {opt.shortLabel}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void setFolderBlueprintRule(path, null)}
                            className="text-ink-faint hover:text-rose-400 flex size-7 shrink-0 items-center justify-center rounded-full"
                            aria-label={`Remove blueprint for ${path}`}
                          >
                            <Trash size={13} weight="bold" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {tab === 'media' && (
            <>
              <section className="space-y-2">
                <div className={sectionHeading}>Media Folders</div>
                <div className="rounded-[20px] bg-white/[0.045] light:bg-black/[0.03] p-4 space-y-3">
                  <p className="text-ink-faint text-[11.5px] leading-relaxed">
                    Choose folders for the <strong className="text-ink">Media</strong> tab, or leave empty to scan all local drives.
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={mediaRootDraft}
                      onChange={(e) => setMediaRootDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') addMediaRoot();
                      }}
                      placeholder="/DATA/HDD1/Movies & Shows"
                      className={clsx(inputClass, 'font-mono text-xs')}
                    />
                    <button
                      type="button"
                      onClick={addMediaRoot}
                      className="bg-accent hover:bg-accent-deep flex h-10 sm:h-9 shrink-0 items-center gap-1 rounded-xl px-3.5 text-xs font-semibold text-white"
                    >
                      <FolderPlus size={14} weight="bold" /> Add
                    </button>
                  </div>

                  {drives.some((d) => !d.isCloud && d.quickFolders.length > 0) && (
                    <div className="flex flex-wrap gap-1.5">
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
                            className="rounded-full bg-white/[0.06] light:bg-black/[0.05] px-2.5 py-1 text-[11px] font-medium text-ink-dull hover:text-ink"
                          >
                            + {qf.name}
                          </button>
                        ))}
                    </div>
                  )}

                  {settings.mediaRoots.length > 0 && (
                    <div className="divide-y divide-white/[0.06] light:divide-black/[0.06] rounded-xl bg-black/20 light:bg-black/[0.03] overflow-hidden">
                      {settings.mediaRoots.map((r) => (
                        <div key={r} className="flex items-center justify-between gap-2 px-3 py-2">
                          <span className="text-ink truncate font-mono text-xs">{r}</span>
                          <button
                            type="button"
                            onClick={() => removeMediaRoot(r)}
                            className="text-ink-faint hover:text-rose-400 flex size-7 shrink-0 items-center justify-center rounded-full"
                            aria-label={`Remove ${r}`}
                          >
                            <Trash size={13} weight="bold" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              <section className="space-y-2">
                <div className={sectionHeading}>Playback</div>
                <div className={groupSurface}>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-ink text-[13.5px] font-medium">Autoplay videos</div>
                      <div className="text-ink-faint text-[11px]">Off keeps videos paused on poster</div>
                    </div>
                    <Toggle
                      checked={Boolean(settings.autoplayVideo)}
                      onChange={() => update({ autoplayVideo: !settings.autoplayVideo })}
                      label="Toggle autoplay video"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="text-ink text-[13.5px] font-medium">Subtitles</span>
                    <select
                      value={settings.autoSubLang ?? 'off'}
                      onChange={(e) => update({ autoSubLang: e.target.value })}
                      className={selectClass}
                    >
                      <option value="off" className={optStyle}>Off (manual)</option>
                      <option value="eng" className={optStyle}>English</option>
                      <option value="first" className={optStyle}>First available</option>
                    </select>
                  </div>
                </div>
              </section>
            </>
          )}

          {tab === 'system' && (
            <>
              <section className="space-y-2">
                <div className={sectionHeading}>Server</div>
                <div className={clsx(groupSurface, 'text-[13px]')}>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-ink-faint">OS</span>
                    <span className="text-ink font-medium text-right">{system ? `${system.osName} (${system.osArch})` : '—'}</span>
                  </div>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-ink-faint">Memory</span>
                    <span className="text-ink tabular-nums">
                      {system ? `${formatBytes(system.memoryUsedBytes)} / ${formatBytes(system.memoryTotalBytes)}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-ink-faint">Uptime</span>
                    <span className="text-ink tabular-nums">{system ? fmtUptime(system.uptimeSeconds) : '—'}</span>
                  </div>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-ink-faint">Token lock</span>
                    <span className={system?.authEnabled ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                      {system?.authEnabled ? 'Enabled' : 'Open on LAN / VPN'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3 px-4 py-2.5">
                    <span className="text-ink-faint">Version</span>
                    <span className="text-ink font-mono text-xs">{system?.version ?? '0.1.0'}</span>
                  </div>
                </div>
              </section>

              <section className="space-y-2">
                <div className={sectionHeading}>Maintenance</div>
                <div className={groupSurface}>
                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-ink text-[13.5px] font-medium">Thumbnail cache</div>
                      <div className="text-ink-faint text-[11px] tabular-nums">
                        {cacheStats
                          ? `${cacheStats.thumbFiles.toLocaleString()} cached · ${formatBytes(cacheStats.thumbBytes)}`
                          : 'Loading…'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearCache}
                      disabled={clearing}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors disabled:opacity-50"
                    >
                      <Broom size={13} weight="bold" />
                      {clearing ? 'Clearing…' : 'Clear'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-4 py-3">
                    <div>
                      <div className="text-ink text-[13.5px] font-medium">Recent history</div>
                      <div className="text-ink-faint text-[11px]">Clear recently opened items</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await onClearRecents();
                        onToast('History cleared');
                      }}
                      className="flex h-8 items-center gap-1.5 rounded-full bg-white/[0.07] light:bg-black/[0.06] px-3.5 text-xs font-medium text-ink hover:bg-rose-500/20 hover:text-rose-400 transition-colors"
                    >
                      <Trash size={13} weight="bold" />
                      Clear
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

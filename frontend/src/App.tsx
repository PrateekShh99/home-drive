import {
  CheckSquare,
  Columns,
  Copy,
  Eye,
  EyeSlash,
  FilmStrip,
  FolderPlus,
  House,
  List,
  MagnifyingGlass,
  Pause,
  Play,
  Plus,
  SortAscending,
  SquaresFour,
  Swap,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { TabBar as SdTabBar, TabBarItem } from '@spacedrive/primitives';
import clsx from 'clsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal, ConfirmDeleteModal, TextPromptModal, TransferModal } from './components/ActionModals';
import { AddressBar } from './components/AddressBar';
import { CommandPalette } from './components/CommandPalette';
import { DrivesDashboard } from './components/DrivesDashboard';
import { ExplorerView } from './components/ExplorerView';
import { FileIcon } from './components/FileIcon';
import { InspectorPanel } from './components/InspectorPanel';
import { PreviewModal } from './components/PreviewModal';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { api, getAuthToken, setAuthToken } from './lib/api';
import { formatBytes } from './lib/format';
import {
  emptySettings,
  getDriveAlias,
  normDriveKey,
  resolveFolderBlueprint,
  saveCachedCloudFolders,
} from './lib/settings';
import { getDriveIconSrc, sdIcons } from './lib/sdIcons';
import { applyTheme, getSavedTheme, type SdTheme } from './lib/theme';
import type {
  AppSettings,
  Breadcrumb,
  DriveInfo,
  EntryInfo,
  ExplorerTab,
  FolderBlueprint,
  RecentItem,
  SortDir,
  SortField,
  StateData,
  SystemInfo,
  TabRoute,
  ViewMode,
} from './lib/types';

function shortNameFromPath(p: string): string {
  const clean = p.replace(/[\\/]+$/, '');
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p || 'Drive';
}

function routeTitle(route: TabRoute): string {
  switch (route.type) {
    case 'home':
      return 'Home';
    case 'browse':
      return shortNameFromPath(route.path);
    case 'media':
      return 'Media';
    case 'large':
      return 'Large Files';
    case 'recents':
      return 'Recents';
    case 'tag':
      return 'Home';
  }
}

function safeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function makeTab(route: TabRoute = { type: 'home' }, title = 'Home'): ExplorerTab {
  return {
    id: safeId(),
    title,
    route,
    history: [route],
    historyIndex: 0,
  };
}

function hashToRoute(): TabRoute {
  const h = window.location.hash.replace(/^#/, '');
  if (!h || h === '/') return { type: 'home' };
  const [pathname, search] = h.split('?');
  const qs = new URLSearchParams(search ?? '');
  if (pathname === '/browse' && qs.get('path')) {
    return { type: 'browse', path: qs.get('path')! };
  }
  if (pathname === '/media') return { type: 'media' };
  if (pathname === '/large') return { type: 'large' };
  if (pathname === '/recents') return { type: 'recents' };
  return { type: 'home' };
}

export default function App() {
  const [theme, setTheme] = useState<SdTheme>(() => getSavedTheme());
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [drives, setDrives] = useState<DriveInfo[]>([]);
  const [state, setState] = useState<StateData>({
    tags: [],
    tagAssignments: {},
    pins: [],
    recents: [],
    folderColors: {},
    settings: emptySettings(),
  });
  const settings: AppSettings = state.settings ?? emptySettings();
  const [authNeeded, setAuthNeeded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('general');

  const displayDeviceName = settings.deviceName?.trim() || system?.hostname || 'Home Server';
  useEffect(() => {
    document.title = displayDeviceName;
  }, [displayDeviceName]);

  const [tabs, setTabs] = useState<ExplorerTab[]>(() => {
    const initial = hashToRoute();
    const t = makeTab(initial, initial.type === 'browse' ? shortNameFromPath(initial.path) : 'Home');
    return [t];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  const [entries, setEntries] = useState<EntryInfo[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([]);
  const [currentPath, setCurrentPath] = useState('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [listStats, setListStats] = useState({ folders: 0, files: 0, size: 0, elapsedMs: 0 });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    return (localStorage.getItem('spacedock_view') as ViewMode) || 'grid';
  });
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [mediaFilter, setMediaFilter] = useState<'media' | 'image' | 'video' | 'audio'>('media');
  const [recentsFilter, setRecentsFilter] = useState<'all' | 'files' | 'folders'>('all');
  const [multiSelectMode, setMultiSelectMode] = useState(false);

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [inspectorEntry, setInspectorEntry] = useState<EntryInfo | null>(null);
  const [inspectorMobileOpen, setInspectorMobileOpen] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [previewEntry, setPreviewEntry] = useState<EntryInfo | null>(null);

  // Persistent mini background audio player
  const [miniAudio, setMiniAudio] = useState<EntryInfo | null>(null);
  const [miniPaused, setMiniPaused] = useState(false);
  const miniAudioRef = useRef<HTMLAudioElement>(null);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<EntryInfo | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<string[]>([]);
  const [transfer, setTransfer] = useState<{ mode: 'move' | 'copy' | null; sources: string[] }>({
    mode: null,
    sources: [],
  });
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [draggingFiles, setDraggingFiles] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const recentsRef = useRef(state.recents);
  const navSeqRef = useRef(0);
  const defaultsAppliedRef = useRef(false);
  useEffect(() => {
    recentsRef.current = state.recents;
  }, [state.recents]);

  // Close Sort dropdown on outside click or Escape
  useEffect(() => {
    if (!sortMenuOpen) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSortMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [sortMenuOpen]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  useEffect(() => {
    localStorage.setItem('spacedock_view', viewMode);
  }, [viewMode]);

  const loadMeta = useCallback(async () => {
    try {
      const [sys, drv, st] = await Promise.all([api.getSystem(), api.getDrives(), api.getState()]);
      setSystem(sys);
      setDrives(drv);
      const mergedSettings: AppSettings = { ...emptySettings(), ...(st.settings ?? {}) };
      setState({ ...st, folderColors: st.folderColors ?? {}, settings: mergedSettings });
      if (!defaultsAppliedRef.current) {
        defaultsAppliedRef.current = true;
        if (mergedSettings.defaultView) setViewMode(mergedSettings.defaultView);
        if (mergedSettings.defaultSort) setSortField(mergedSettings.defaultSort);
        if (mergedSettings.defaultSortDir) setSortDir(mergedSettings.defaultSortDir);
      }
      setAuthNeeded(false);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401) {
        setAuthNeeded(true);
      } else {
        showToast(e instanceof Error ? e.message : 'Cannot reach server');
      }
    }
  }, [showToast]);

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    const tok = qs.get('token');
    if (tok) {
      setAuthToken(tok);
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    } else if (getAuthToken()) {
      setAuthToken(getAuthToken());
    }
    loadMeta();
  }, [loadMeta]);

  const activeRouteType = activeTab.route.type;
  const activeRoutePath = activeTab.route.type === 'browse' ? activeTab.route.path : '';

  const loadActiveView = useCallback(async () => {
    setErrorMsg(null);
    if (activeRouteType === 'home') {
      setEntries([]);
      setBreadcrumbs([]);
      setCurrentPath('');
      setParentPath(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      if (activeRouteType === 'browse') {
        const res = await api.listDir(activeRoutePath, sortField, sortDir, showHidden);
        setEntries(res.entries);
        setBreadcrumbs(res.breadcrumbs);
        setCurrentPath(res.path);
        setParentPath(res.parent);
        setListStats({
          folders: res.folderCount,
          files: res.fileCount,
          size: res.totalSizeBytes,
          elapsedMs: res.elapsedMs,
        });
        // Cache top-level folder names whenever a cloud drive root is opened (zero extra API calls on Home)
        const matchedCloud = drives.find(
          (d) => d.isCloud && normDriveKey(d.mountPoint) === normDriveKey(res.path),
        );
        if (matchedCloud) {
          const cached = res.entries
            .filter((e) => e.isDir && !e.isHidden)
            .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
            .slice(0, 5)
            .map((e) => ({ name: e.name, path: e.path }));
          saveCachedCloudFolders(matchedCloud.mountPoint, cached);
        }
        const label = shortNameFromPath(res.path);
        setTabs((prev) => {
          const cur = prev.find((t) => t.id === activeTab.id);
          if (!cur) return prev;
          if (cur.title === label && cur.route.type === 'browse' && cur.route.path === res.path) {
            return prev;
          }
          return prev.map((t) =>
            t.id === activeTab.id
              ? { ...t, title: label, route: { type: 'browse', path: res.path } }
              : t,
          );
        });
      } else if (activeRouteType === 'media') {
        const res = await api.search({
          kind: mediaFilter,
          limit: 200,
          hidden: showHidden,
          useMediaRoots: true,
        });
        setEntries(res.results);
        setBreadcrumbs([]);
        setCurrentPath('');
        setParentPath(null);
        setListStats({
          folders: 0,
          files: res.results.length,
          size: res.results.reduce((s, e) => s + e.sizeBytes, 0),
          elapsedMs: res.elapsedMs,
        });
      } else if (activeRouteType === 'large') {
        const res = await api.search({ kind: 'large', limit: 150, hidden: showHidden });
        setEntries(res.results);
        setBreadcrumbs([]);
        setCurrentPath('');
        setParentPath(null);
        setListStats({
          folders: 0,
          files: res.results.length,
          size: res.results.reduce((s, e) => s + e.sizeBytes, 0),
          elapsedMs: res.elapsedMs,
        });
      } else if (activeRouteType === 'recents') {
        const built = await Promise.all(
          recentsRef.current.slice(0, 40).map((item) => api.stat(item.path).catch(() => null)),
        );
        const list = built.filter((x): x is EntryInfo => x !== null);
        setEntries(list);
        setBreadcrumbs([]);
        setCurrentPath('');
        setParentPath(null);
        setListStats({
          folders: list.filter((e) => e.isDir).length,
          files: list.filter((e) => !e.isDir).length,
          size: list.reduce((s, e) => s + e.sizeBytes, 0),
          elapsedMs: 0,
        });
      }
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401) {
        setAuthNeeded(true);
      } else {
        setErrorMsg(e instanceof Error ? e.message : 'Failed to load view');
        setEntries([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab.id, activeRouteType, activeRoutePath, sortField, sortDir, showHidden, mediaFilter, drives]);

  useEffect(() => {
    loadActiveView();
  }, [loadActiveView]);

  const syncInspectorToRoute = useCallback((route: TabRoute) => {
    const seq = ++navSeqRef.current;
    if (route.type === 'browse') {
      api
        .stat(route.path)
        .then((info) => {
          if (navSeqRef.current === seq) setInspectorEntry(info);
        })
        .catch(() => {
          if (navSeqRef.current === seq) setInspectorEntry(null);
        });
    } else {
      setInspectorEntry(null);
    }
  }, []);

  const navigate = useCallback(
    (route: TabRoute) => {
      setSelectedPaths(new Set());
      setMultiSelectMode(false);
      setSortMenuOpen(false);
      setInspectorMobileOpen(false);
      syncInspectorToRoute(route);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTabId) return t;
          const nextHistory = [...t.history.slice(0, t.historyIndex + 1), route];
          return {
            ...t,
            route,
            title: routeTitle(route),
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
          };
        }),
      );
      if (route.type === 'browse') {
        api.addRecent(route.path).then((recents) => setState((s) => ({ ...s, recents }))).catch(() => {});
      }
    },
    [activeTabId, syncInspectorToRoute],
  );

  const goBack = useCallback(() => {
    const cur = tabs.find((t) => t.id === activeTabId);
    if (!cur || cur.historyIndex <= 0) return;
    const targetRoute = cur.history[cur.historyIndex - 1];
    setSelectedPaths(new Set());
    setMultiSelectMode(false);
    setInspectorMobileOpen(false);
    syncInspectorToRoute(targetRoute);
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTabId || t.historyIndex <= 0) return t;
        const idx = t.historyIndex - 1;
        return { ...t, historyIndex: idx, route: t.history[idx], title: routeTitle(t.history[idx]) };
      }),
    );
  }, [activeTabId, tabs, syncInspectorToRoute]);

  const goForward = useCallback(() => {
    const cur = tabs.find((t) => t.id === activeTabId);
    if (!cur || cur.historyIndex >= cur.history.length - 1) return;
    const targetRoute = cur.history[cur.historyIndex + 1];
    setSelectedPaths(new Set());
    setMultiSelectMode(false);
    setInspectorMobileOpen(false);
    syncInspectorToRoute(targetRoute);
    setTabs((prev) =>
      prev.map((t) => {
        if (t.id !== activeTabId || t.historyIndex >= t.history.length - 1) return t;
        const idx = t.historyIndex + 1;
        return { ...t, historyIndex: idx, route: t.history[idx], title: routeTitle(t.history[idx]) };
      }),
    );
  }, [activeTabId, tabs, syncInspectorToRoute]);

  const goUp = () => {
    if (parentPath) navigate({ type: 'browse', path: parentPath });
    else if (activeTab.route.type !== 'home') navigate({ type: 'home' });
  };

  const addTab = () => {
    const t = makeTab({ type: 'home' }, 'Home');
    setTabs((prev) => [...prev, t]);
    setActiveTabId(t.id);
  };

  const closeTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length === 1) return prev;
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) setActiveTabId(next[next.length - 1].id);
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        addTab();
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack, goForward]);

  const handleSelect = (entry: EntryInfo, multi = false) => {
    if (!multi) {
      setInspectorEntry(entry);
      setSelectedPaths(new Set([entry.path]));
      return;
    }
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(entry.path)) next.delete(entry.path);
      else next.add(entry.path);
      return next;
    });
  };

  const handleOpen = (entry: EntryInfo) => {
    if (entry.isDir) {
      navigate({ type: 'browse', path: entry.path });
    } else {
      setPreviewEntry(entry);
      api.addRecent(entry.path).then((recents) => setState((s) => ({ ...s, recents }))).catch(() => {});
    }
  };

  const handleOpenRecent = async (item: RecentItem) => {
    if (item.isDir) {
      navigate({ type: 'browse', path: item.path });
      return;
    }
    try {
      const entry = await api.stat(item.path);
      setPreviewEntry(entry);
    } catch {
      navigate({ type: 'browse', path: item.path.replace(/[\\/][^\\/]+$/, '') });
    }
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    if (!files.length) return;
    const dest = activeTab.route.type === 'browse' ? currentPath : drives[0]?.mountPoint;
    if (!dest) {
      showToast('Open a drive folder first');
      return;
    }
    setUploadPct(0);
    try {
      const res = await api.upload(dest, files, (pct) => setUploadPct(pct));
      showToast(`Uploaded ${res.count} ${res.count === 1 ? 'file' : 'files'}`);
      await loadActiveView();
      await loadMeta();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploadPct(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) handleUploadFiles(files);
  };

  const handleTogglePin = async (entry: EntryInfo) => {
    try {
      const pins = entry.isPinned
        ? await api.removePin(entry.path)
        : await api.addPin(entry.path, entry.name);
      setState((s) => ({ ...s, pins }));
      setEntries((prev) =>
        prev.map((e) => (e.path === entry.path ? { ...e, isPinned: !entry.isPinned } : e)),
      );
      setInspectorEntry((prev) =>
        prev && prev.path === entry.path ? { ...prev, isPinned: !entry.isPinned } : prev,
      );
      showToast(entry.isPinned ? 'Unpinned folder' : 'Pinned folder');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Pin action failed');
    }
  };

  const handleSetFolderColor = async (path: string, color: string | null) => {
    try {
      const folderColors = await api.setFolderColor(path, color);
      setState((s) => ({ ...s, folderColors }));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not update folder color');
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    try {
      const saved = await api.saveSettings(next);
      setState((s) => ({ ...s, settings: { ...emptySettings(), ...saved } }));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not save settings');
    }
  };

  const handleSetFolderBlueprint = async (path: string, bp: FolderBlueprint | null) => {
    const key = normDriveKey(path);
    const nextBlueprints: Record<string, FolderBlueprint> = {};
    for (const [k, v] of Object.entries(settings.folderBlueprints ?? {})) {
      if (normDriveKey(k) !== key) nextBlueprints[k] = v;
    }
    if (bp) nextBlueprints[path] = bp;
    await handleSaveSettings({ ...settings, folderBlueprints: nextBlueprints });
    showToast(bp ? 'Folder layout updated' : 'Folder layout reset to inherit');
  };

  const activeRoute = activeTab.route;
  const pageTitle = routeTitle(activeRoute);
  const currentRoot = activeRoute.type === 'browse' ? currentPath : null;
  const activeBlueprint: FolderBlueprint =
    activeRoute.type === 'browse' ? resolveFolderBlueprint(currentPath, settings) : 'files';
  const effectiveViewMode: ViewMode =
    activeRoute.type === 'media' && viewMode === 'grid' ? 'media' : viewMode;

  const displayedEntries = useMemo(() => {
    if (activeRoute.type !== 'recents' || recentsFilter === 'all') return entries;
    return entries.filter((e) => (recentsFilter === 'folders' ? e.isDir : !e.isDir));
  }, [entries, activeRoute.type, recentsFilter]);

  const activeDrive = useMemo(() => {
    if (!currentPath) return null;
    const norm = normDriveKey(currentPath);
    return (
      drives
        .filter((d) => {
          const m = normDriveKey(d.mountPoint);
          const sep = m.includes('\\') ? '\\' : '/';
          return norm === m || norm.startsWith(m.endsWith(sep) ? m : `${m}${sep}`);
        })
        .sort((a, b) => b.mountPoint.length - a.mountPoint.length)[0] ?? null
    );
  }, [drives, currentPath]);

  const driveAliasForMount = useCallback(
    (mountPath: string, fallback: string) => {
      const key = normDriveKey(mountPath);
      const found = drives.find((d) => normDriveKey(d.mountPoint) === key);
      return found ? getDriveAlias(found, settings) : fallback;
    },
    [drives, settings],
  );

  const driveIconForMount = useCallback(
    (mountPath: string, isDark: boolean) => {
      const key = normDriveKey(mountPath);
      const found = drives.find((d) => normDriveKey(d.mountPoint) === key);
      return found ? getDriveIconSrc(found, isDark) : sdIcons.hdd(isDark);
    },
    [drives],
  );
  const thumbsEnabled = activeDrive ? activeDrive.thumbnailsEnabled : true;
  const showInspectorEntry = activeRoute.type === 'home' ? null : inspectorEntry;

  const hasSubToolbar =
    activeRoute.type !== 'home' &&
    !(activeRoute.type === 'browse' && activeDrive?.isCloud && activeDrive.isMounted === false && displayedEntries.length === 0);

  return (
    /* Full-bleed shell sized to 100dvh via html/body (avoids nested fixed inset-0 iOS PWA clipping) */
    <div
      className="glass-canvas text-ink relative flex h-full w-full overflow-hidden p-0 md:p-3 md:gap-3"
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes('Files')) setDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDraggingFiles(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          handleUploadFiles(files);
        }}
      />

      <Sidebar
        system={system}
        drives={drives}
        pins={state.pins}
        folderColors={state.folderColors}
        settings={settings}
        activeRoute={activeRoute}
        mobileOpen={sidebarMobileOpen}
        onCloseMobile={() => setSidebarMobileOpen(false)}
        onNavigate={navigate}
        onOpenSettings={() => {
          setSettingsTab('general');
          setSettingsOpen(true);
        }}
        onRemovePin={async (path) => {
          const pins = await api.removePin(path);
          setState((s) => ({ ...s, pins }));
        }}
      />

      <div className="main-glass-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:rounded-[24px]">
        <AddressBar
          route={activeRoute}
          currentPath={currentPath}
          breadcrumbs={breadcrumbs}
          canBack={activeTab.historyIndex > 0}
          canForward={activeTab.historyIndex < activeTab.history.length - 1}
          canUp={activeRoute.type !== 'home'}
          loading={loading}
          pageTitle={pageTitle}
          hasSubToolbar={hasSubToolbar}
          driveAliasForMount={driveAliasForMount}
          driveIconForMount={driveIconForMount}
          onBack={goBack}
          onForward={goForward}
          onUp={goUp}
          onRefresh={() => {
            loadMeta();
            loadActiveView();
          }}
          onHome={() => navigate({ type: 'home' })}
          onNavigatePath={(path) => navigate({ type: 'browse', path })}
          onOpenMobileMenu={() => setSidebarMobileOpen(true)}
          onOpenSearch={() => setPaletteOpen(true)}
        />

        {tabs.length > 1 && (
          <div className="glass-divider-b hidden sm:block shrink-0 px-3 pt-1">
            <SdTabBar
              trailing={
                <button
                  onClick={addTab}
                  className="text-ink-dull hover:bg-white/[0.08] hover:text-ink flex size-7 shrink-0 items-center justify-center rounded-full transition-colors"
                  title="New tab (Ctrl+T)"
                >
                  <Plus size={14} weight="bold" />
                </button>
              }
            >
              {tabs.map((tab) => (
                <TabBarItem
                  key={tab.id}
                  label={tab.title}
                  active={tab.id === activeTab.id}
                  onClick={() => setActiveTabId(tab.id)}
                  onClose={() => closeTab(tab.id)}
                  closeIcon={<X size={10} weight="bold" />}
                />
              ))}
            </SdTabBar>
          </div>
        )}

        {/* Secondary Toolbar — space-separated on mobile (no stacked double border lines!) */}
        {hasSubToolbar && (
          <div
            className="relative z-10 flex h-12 mt-1.5 mb-1.5 md:mt-0 md:mb-0 shrink-0 items-center justify-between gap-2.5 sm:gap-3 md:glass-divider-b"
            style={{
              paddingLeft: 'max(0.875rem, env(safe-area-inset-left))',
              paddingRight: 'max(0.875rem, env(safe-area-inset-right))',
            }}
          >
            <div className="no-scrollbar flex min-w-0 items-center gap-2 overflow-x-auto">
              {activeRoute.type === 'browse' && (
                <>
                  {/* Desktop Upload (iPhone already has Upload in the bottom dock!) */}
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="hidden md:flex bg-accent hover:bg-accent-deep h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white transition-all active:scale-95"
                  >
                    <UploadSimple size={14} weight="bold" />
                    <span>Upload</span>
                  </button>
                  <button
                    onClick={() => setMkdirOpen(true)}
                    className="flex h-9 md:h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/[0.09] light:border-black/[0.08] bg-white/[0.05] light:bg-black/[0.03] px-3 text-xs font-medium text-ink transition-colors hover:bg-white/[0.09] active:scale-95"
                    title="New folder"
                  >
                    <FolderPlus size={14} weight="bold" />
                    <span>New</span>
                  </button>
                  <button
                    onClick={() => {
                      setMultiSelectMode((v) => {
                        if (v) setSelectedPaths(new Set());
                        return !v;
                      });
                    }}
                    className={clsx(
                      'md:hidden flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors',
                      multiSelectMode
                        ? 'bg-accent/20 text-accent border-accent/40'
                        : 'border-white/[0.09] light:border-black/[0.08] bg-white/[0.05] light:bg-black/[0.03] text-ink-dull',
                    )}
                  >
                    <CheckSquare size={14} weight={multiSelectMode ? 'fill' : 'bold'} />
                    <span>{multiSelectMode ? 'Done' : 'Select'}</span>
                  </button>
                </>
              )}

              {activeRoute.type === 'media' && (
                <div className="flex items-center gap-1.5">
                  {([
                    ['media', 'All'],
                    ['image', 'Photos'],
                    ['video', 'Videos'],
                    ['audio', 'Audio'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      onClick={() => setMediaFilter(val)}
                      className={clsx(
                        'h-8 shrink-0 rounded-full px-2.5 sm:px-3 text-[11.5px] sm:text-xs font-medium transition-colors',
                        mediaFilter === val
                          ? 'bg-accent text-white'
                          : 'bg-white/[0.05] light:bg-black/[0.04] text-ink-dull hover:text-ink',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {activeRoute.type === 'recents' && (
                <div className="flex items-center gap-1.5">
                  {([
                    ['all', 'All'],
                    ['files', 'Files'],
                    ['folders', 'Folders'],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      onClick={() => setRecentsFilter(val)}
                      className={clsx(
                        'h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors',
                        recentsFilter === val
                          ? 'bg-accent text-white'
                          : 'bg-white/[0.05] light:bg-black/[0.04] text-ink-dull hover:text-ink',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                  {state.recents.length > 0 && (
                    <button
                      onClick={async () => {
                        const recents = await api.clearRecents();
                        setState((s) => ({ ...s, recents }));
                        setEntries([]);
                        showToast('History cleared');
                      }}
                      className="text-ink-faint hover:text-rose-400 h-8 shrink-0 rounded-full px-2.5 text-xs font-medium"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}

              {selectedPaths.size > 0 && (
                <div className="hidden md:flex ml-1 items-center gap-1 border-l border-white/[0.1] light:border-black/[0.1] pl-2">
                  <span className="text-accent shrink-0 px-1 text-xs font-semibold tabular-nums">
                    {selectedPaths.size}
                  </span>
                  <button
                    onClick={() => setTransfer({ mode: 'move', sources: Array.from(selectedPaths) })}
                    className="text-ink-dull hover:bg-white/[0.08] hover:text-ink flex size-8 items-center justify-center rounded-full"
                    title="Move"
                  >
                    <Swap size={15} weight="bold" />
                  </button>
                  <button
                    onClick={() => setTransfer({ mode: 'copy', sources: Array.from(selectedPaths) })}
                    className="text-ink-dull hover:bg-white/[0.08] hover:text-ink flex size-8 items-center justify-center rounded-full"
                    title="Copy"
                  >
                    <Copy size={15} weight="bold" />
                  </button>
                  <button
                    onClick={() => setDeleteTargets(Array.from(selectedPaths))}
                    className="flex size-8 items-center justify-center rounded-full text-rose-400 hover:bg-rose-500/15"
                    title="Delete"
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                </div>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2">
              {/* Sort menu (works in Grid, List, Media on BOTH iPhone and desktop!) */}
              <div ref={sortMenuRef} className="relative">
                <button
                  onClick={() => setSortMenuOpen((v) => !v)}
                  className="text-ink-dull hover:bg-white/[0.07] light:hover:bg-black/[0.04] hover:text-ink flex size-9 md:size-8 items-center justify-center rounded-full transition-colors"
                  title="Sort"
                  aria-label="Sort items"
                >
                  <SortAscending size={16} weight="bold" />
                </button>
                {sortMenuOpen && (
                  <div className="animate-sd-pop glass-panel absolute right-0 top-10 z-30 w-40 rounded-2xl p-1.5 space-y-0.5">
                    {([
                      ['name', 'Name'],
                      ['modified', 'Modified'],
                      ['size', 'Size'],
                      ['kind', 'Type'],
                    ] as const).map(([field, label]) => (
                      <button
                        key={field}
                        onClick={() => {
                          handleSort(field);
                          setSortMenuOpen(false);
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium',
                          sortField === field ? 'bg-accent/18 text-accent' : 'text-ink hover:bg-white/[0.07]',
                        )}
                      >
                        <span>{label}</span>
                        {sortField === field && <span>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => setShowHidden((v) => !v)}
                className={clsx(
                  'hidden sm:flex size-8 items-center justify-center rounded-full transition-colors',
                  showHidden
                    ? 'bg-accent/18 text-accent'
                    : 'text-ink-dull hover:bg-white/[0.07] light:hover:bg-black/[0.04] hover:text-ink',
                )}
                title="Show hidden files"
              >
                {showHidden ? <Eye size={15} weight="bold" /> : <EyeSlash size={15} weight="bold" />}
              </button>

              <div className="flex h-9 md:h-8 items-center rounded-full border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-black/[0.03] p-0.5">
                {([
                  ['grid', SquaresFour, 'Grid', 'flex'],
                  ['list', List, 'List', 'flex'],
                  ['columns', Columns, 'Columns', 'hidden md:flex'],
                ] as const).map(([mode, Icon, label, vis]) => (
                  <button
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    className={clsx(
                      vis,
                      'size-8 md:size-7 items-center justify-center rounded-full transition-all',
                      effectiveViewMode === mode
                        ? 'bg-white/[0.14] light:bg-white text-ink shadow-sm'
                        : 'text-ink-faint hover:text-ink',
                    )}
                    title={`${label} view`}
                    aria-label={`${label} view`}
                  >
                    <Icon size={14} weight="bold" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Viewport */}
        <main className="relative min-h-0 flex-1">
          {errorMsg ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm text-rose-400">{errorMsg}</p>
              <button
                onClick={() => navigate({ type: 'home' })}
                className="glass-card text-ink rounded-full px-4 py-2 text-xs font-medium"
              >
                Back Home
              </button>
            </div>
          ) : activeRoute.type === 'home' ? (
            <div key="view-home" className="animate-sd-view h-full">
              <DrivesDashboard
                system={system}
                drives={drives}
                recents={state.recents}
                folderColors={state.folderColors}
                settings={settings}
                onNavigate={navigate}
                onOpenRecent={handleOpenRecent}
                onOpenCommandPalette={() => setPaletteOpen(true)}
                onOpenCloudSettings={() => {
                  setSettingsTab('cloud');
                  setSettingsOpen(true);
                }}
              />
            </div>
          ) : (
            <div
              key={`view-${activeRoute.type}-${activeRoute.type === 'browse' ? currentPath : mediaFilter}`}
              className="animate-sd-view h-full"
            >
              <ExplorerView
                entries={displayedEntries}
                viewMode={effectiveViewMode}
                sortField={sortField}
                sortDir={sortDir}
                selectedPaths={selectedPaths}
                loading={loading}
                thumbnailsEnabled={thumbsEnabled}
                folderColors={state.folderColors}
                gridDensity={settings.gridDensity ?? 'comfortable'}
                showExtensions={settings.showExtensions ?? true}
                multiSelectMode={multiSelectMode}
                activeDrive={activeDrive}
                settings={settings}
                folderBlueprint={activeBlueprint}
                onSort={handleSort}
                onSelect={handleSelect}
                onOpen={handleOpen}
                onContextOpen={(entry) => {
                  setInspectorEntry(entry);
                  setSelectedPaths(new Set([entry.path]));
                  setInspectorMobileOpen(true);
                }}
                onRefresh={() => {
                  loadMeta();
                  loadActiveView();
                }}
                onOpenCloudSettings={() => {
                  setSettingsTab('cloud');
                  setSettingsOpen(true);
                }}
              />
            </div>
          )}
        </main>

        {/* Quiet Footer aligned with Sidebar footer (h-12) */}
        {activeRoute.type !== 'home' && (
          <footer className="glass-divider-t text-ink-faint hidden h-12 md:flex shrink-0 items-center justify-between px-4 text-[11px] tabular-nums">
            <span>
              {listStats.folders} {listStats.folders === 1 ? 'folder' : 'folders'}, {listStats.files}{' '}
              {listStats.files === 1 ? 'file' : 'files'}
              {listStats.size > 0 ? ` · ${formatBytes(listStats.size)}` : ''}
            </span>
            <span className="max-w-[320px] truncate font-mono text-[10.5px]">
              {currentPath || pageTitle}
            </span>
          </footer>
        )}
      </div>

      {/* Floating Inspector Panel */}
      <InspectorPanel
        entry={showInspectorEntry}
        drives={drives}
        settings={settings}
        thumbnailsEnabled={thumbsEnabled}
        folderColors={state.folderColors}
        mobileOpen={inspectorMobileOpen}
        onClose={() => {
          setInspectorMobileOpen(false);
          setInspectorEntry(null);
        }}
        onOpen={handleOpen}
        onPlayMiniAudio={(entry) => {
          setMiniAudio(entry);
          setMiniPaused(false);
        }}
        onTogglePin={handleTogglePin}
        onSetFolderColor={handleSetFolderColor}
        onSetFolderBlueprint={handleSetFolderBlueprint}
        onRename={(entry) => setRenameTarget(entry)}
        onMove={(entry) => setTransfer({ mode: 'move', sources: [entry.path] })}
        onCopy={(entry) => setTransfer({ mode: 'copy', sources: [entry.path] })}
        onDelete={(entry) => setDeleteTargets([entry.path])}
        onRefresh={loadActiveView}
        onToast={showToast}
      />

      {/* Floating iPhone bulk selection bar above dock (absolute inside full-height shell avoids iOS fixed bug) */}
      {selectedPaths.size > 0 && activeRoute.type !== 'home' && (
        <div
          className="glass-dock absolute inset-x-3 z-40 flex items-center justify-between gap-2 rounded-full px-3 py-1.5 md:hidden"
          style={{ bottom: 'calc(max(0.75rem, calc(env(safe-area-inset-bottom) - 0.85rem)) + 64px)' }}
        >
          <span className="text-ink pl-1.5 text-xs font-semibold tabular-nums">
            {selectedPaths.size} selected
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setTransfer({ mode: 'move', sources: Array.from(selectedPaths) })}
              className="text-ink hover:bg-white/[0.1] flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
            >
              <Swap size={14} weight="bold" /> Move
            </button>
            <button
              onClick={() => setTransfer({ mode: 'copy', sources: Array.from(selectedPaths) })}
              className="text-ink hover:bg-white/[0.1] flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium"
            >
              <Copy size={14} weight="bold" /> Copy
            </button>
            <button
              onClick={() => setDeleteTargets(Array.from(selectedPaths))}
              className="flex h-9 items-center gap-1.5 rounded-full bg-rose-500/15 px-3 text-xs font-medium text-rose-400"
            >
              <Trash size={14} weight="bold" /> Delete
            </button>
          </div>
        </div>
      )}

      {/* Persistent Mini Background Audio Player */}
      {miniAudio && (
        <div
          className={clsx(
            'glass-dock absolute md:fixed md:bottom-5 left-3 right-3 md:left-auto md:right-5 md:w-[320px] z-40 flex items-center gap-3 rounded-full px-3 py-2',
          )}
          style={{
            bottom:
              typeof window !== 'undefined' && window.innerWidth >= 768
                ? undefined
                : selectedPaths.size > 0 && activeRoute.type !== 'home'
                  ? 'calc(max(0.75rem, calc(env(safe-area-inset-bottom) - 0.85rem)) + 124px)'
                  : 'calc(max(0.75rem, calc(env(safe-area-inset-bottom) - 0.85rem)) + 64px)',
          }}
        >
          <audio
            ref={miniAudioRef}
            src={api.previewUrl(miniAudio.path)}
            autoPlay
            onPlay={() => setMiniPaused(false)}
            onPause={() => setMiniPaused(true)}
            onEnded={() => setMiniPaused(true)}
          />
          <FileIcon kind="audio" size={28} />
          <button
            onClick={() => setPreviewEntry(miniAudio)}
            className="min-w-0 flex-1 text-left"
          >
            <div className="text-ink truncate text-xs font-semibold">{miniAudio.name}</div>
            <div className="text-ink-faint text-[10.5px]">{miniPaused ? 'Paused' : 'Playing…'}</div>
          </button>
          <button
            onClick={() => {
              const a = miniAudioRef.current;
              if (!a) return;
              if (a.paused) a.play().catch(() => {});
              else a.pause();
            }}
            className="bg-accent text-white flex size-8 shrink-0 items-center justify-center rounded-full"
            aria-label={miniPaused ? 'Play' : 'Pause'}
          >
            {miniPaused ? <Play size={13} weight="fill" /> : <Pause size={13} weight="fill" />}
          </button>
          <button
            onClick={() => setMiniAudio(null)}
            className="text-ink-dull hover:text-ink flex size-7 shrink-0 items-center justify-center rounded-full"
            aria-label="Close mini player"
          >
            <X size={14} weight="bold" />
          </button>
        </div>
      )}

      {/* Delicate soft scroll-edge feather behind floating dock (fades out cleanly behind drawer/modals) */}
      <div
        className={clsx(
          'dock-scrim pointer-events-none absolute inset-x-0 bottom-0 z-30 h-16 md:hidden transition-opacity duration-200',
          sidebarMobileOpen || settingsOpen || paletteOpen || inspectorMobileOpen
            ? 'opacity-0'
            : 'opacity-100',
        )}
      />

      {/* Floating Apple-style iPhone Glass Capsule Dock — absolute inside 100lvh shell so iOS standalone never traps it high */}
      <nav
        className={clsx(
          'glass-dock absolute z-40 grid grid-cols-4 gap-0.5 rounded-full p-1 md:hidden transition-[opacity,transform] duration-200 ease-out',
          sidebarMobileOpen || settingsOpen || paletteOpen || inspectorMobileOpen
            ? 'opacity-0 translate-y-4 pointer-events-none'
            : 'opacity-100 translate-y-0',
        )}
        style={{
          left: 'max(0.875rem, env(safe-area-inset-left))',
          right: 'max(0.875rem, env(safe-area-inset-right))',
          bottom: 'max(0.75rem, calc(env(safe-area-inset-bottom) - 0.85rem))',
        }}
      >
        <button
          onClick={() => navigate({ type: 'home' })}
          className={clsx(
            'flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors duration-150 active:scale-95',
            activeRoute.type === 'home' ? 'bg-accent/18 text-accent' : 'text-ink-dull',
          )}
        >
          <House size={19} weight={activeRoute.type === 'home' ? 'fill' : 'bold'} />
          <span>Home</span>
        </button>
        <button
          onClick={() => navigate({ type: 'media' })}
          className={clsx(
            'flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors duration-150 active:scale-95',
            activeRoute.type === 'media' ? 'bg-accent/18 text-accent' : 'text-ink-dull',
          )}
        >
          <FilmStrip size={19} weight={activeRoute.type === 'media' ? 'fill' : 'bold'} />
          <span>Media</span>
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="text-ink-dull flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors duration-150 active:scale-95"
        >
          <UploadSimple size={19} weight="bold" />
          <span>Upload</span>
        </button>
        <button
          onClick={() => setPaletteOpen(true)}
          className="text-ink-dull flex h-12 flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-medium transition-colors duration-150 active:scale-95"
        >
          <MagnifyingGlass size={19} weight="bold" />
          <span>Search</span>
        </button>
      </nav>

      {/* Drag-and-drop overlay */}
      {draggingFiles && (
        <div className="bg-accent/20 pointer-events-none fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md">
          <div className="glass-panel border-accent flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-12 py-10">
            <UploadSimple size={36} weight="bold" className="text-accent" />
            <div className="text-ink text-lg font-semibold">Drop to upload</div>
            <div className="text-ink-dull font-mono text-xs">
              {currentPath || drives[0]?.mountPoint || ''}
            </div>
          </div>
        </div>
      )}

      {/* Upload progress pill */}
      {uploadPct !== null && (
        <div className="glass-panel fixed bottom-24 right-4 z-50 w-60 rounded-2xl p-3.5 md:bottom-6">
          <div className="flex justify-between text-xs font-medium text-ink">
            <span>Uploading…</span>
            <span className="text-accent tabular-nums">{uploadPct}%</span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
            <div className="bg-accent h-full rounded-full transition-all" style={{ width: `${uploadPct}%` }} />
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="glass-panel text-ink fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2 text-xs font-medium md:bottom-6">
          {toast}
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        drives={drives}
        settings={settings}
        currentRoot={currentRoot}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
        onOpenEntry={handleOpen}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        system={system}
        drives={drives}
        settings={settings}
        theme={theme}
        onClose={() => setSettingsOpen(false)}
        onChangeTheme={setTheme}
        onSaveSettings={handleSaveSettings}
        onClearRecents={async () => {
          const recents = await api.clearRecents();
          setState((s) => ({ ...s, recents }));
        }}
        onToast={showToast}
      />

      <PreviewModal
        entry={previewEntry}
        siblings={displayedEntries}
        drives={drives}
        thumbnailsEnabled={thumbsEnabled}
        settings={settings}
        onClose={() => setPreviewEntry(null)}
        onChangeEntry={(e) => {
          setPreviewEntry(e);
          setInspectorEntry(e);
        }}
        onPlayMiniAudio={(entry) => {
          setMiniAudio(entry);
          setMiniPaused(false);
          setPreviewEntry(null);
        }}
        onRefresh={loadActiveView}
        onToast={showToast}
      />

      <TextPromptModal
        open={mkdirOpen}
        title="New Folder"
        label="Folder name"
        initialValue=""
        submitLabel="Create"
        onClose={() => setMkdirOpen(false)}
        onSubmit={async (name) => {
          if (!currentPath) return;
          await api.mkdir(currentPath, name);
          showToast(`Created "${name}"`);
          await loadActiveView();
        }}
      />

      <TextPromptModal
        open={!!renameTarget}
        title="Rename"
        label="New name"
        initialValue={renameTarget?.name ?? ''}
        submitLabel="Rename"
        onClose={() => setRenameTarget(null)}
        onSubmit={async (name) => {
          if (!renameTarget) return;
          await api.rename(renameTarget.path, name);
          showToast(`Renamed to "${name}"`);
          await loadActiveView();
        }}
      />

      <ConfirmDeleteModal
        paths={deleteTargets}
        onClose={() => setDeleteTargets([])}
        onConfirm={async () => {
          await api.deletePaths(deleteTargets);
          setSelectedPaths(new Set());
          setInspectorEntry(null);
          showToast(`Deleted ${deleteTargets.length} ${deleteTargets.length === 1 ? 'item' : 'items'}`);
          await loadActiveView();
        }}
      />

      <TransferModal
        mode={transfer.mode}
        drives={drives}
        settings={settings}
        sources={transfer.sources}
        onClose={() => setTransfer({ mode: null, sources: [] })}
        onConfirm={async (destination) => {
          if (!transfer.mode) return;
          if (transfer.mode === 'move') await api.move(transfer.sources, destination);
          else await api.copy(transfer.sources, destination);
          setSelectedPaths(new Set());
          showToast(`${transfer.mode === 'move' ? 'Moved' : 'Copied'} successfully`);
          await loadActiveView();
        }}
      />

      <AuthModal
        open={authNeeded}
        onSubmit={(token) => {
          setAuthToken(token);
          setAuthNeeded(false);
          loadMeta();
          loadActiveView();
        }}
      />
    </div>
  );
}

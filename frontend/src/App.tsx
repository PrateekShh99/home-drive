import {
  Columns,
  Copy,
  Eye,
  EyeSlash,
  FilmStrip,
  FolderPlus,
  House,
  List,
  MagnifyingGlass,
  Plus,
  SquaresFour,
  Swap,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { TabBar as SdTabBar, TabBarItem } from '@spacedrive/primitives';
import clsx from 'clsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionModalsPlaceholder } from './components/ActionModalsHelper';
import { AddressBar } from './components/AddressBar';
import { CommandPalette } from './components/CommandPalette';
import { DrivesDashboard } from './components/DrivesDashboard';
import { ExplorerView } from './components/ExplorerView';
import { InspectorPanel } from './components/InspectorPanel';
import { PreviewModal } from './components/PreviewModal';
import { Sidebar } from './components/Sidebar';
import { api, setAuthToken } from './lib/api';
import { formatBytes, shortNameFromPath } from './lib/format';
import { applyTheme, getSavedTheme, type SdTheme } from './lib/theme';
import type {
  Breadcrumb,
  DriveInfo,
  EntryInfo,
  ExplorerTab,
  SortDir,
  SortField,
  StateData,
  SystemInfo,
  TabRoute,
  ViewMode,
} from './lib/types';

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

function routeToHash(route: TabRoute): string {
  if (route.type === 'home') return '#/';
  if (route.type === 'browse') return `#/browse?path=${encodeURIComponent(route.path)}`;
  return `#/${route.type}`;
}

function hashToRoute(): TabRoute {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw || raw === '/') return { type: 'home' };
  const [pathname, search = ''] = raw.split('?');
  const qs = new URLSearchParams(search);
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
  });
  const [authNeeded, setAuthNeeded] = useState(false);

  // Sync browser tab title to real device name
  useEffect(() => {
    if (system?.hostname) {
      document.title = system.hostname;
    }
  }, [system?.hostname]);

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
  const [showHidden, setShowHidden] = useState(false);

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [inspectorEntry, setInspectorEntry] = useState<EntryInfo | null>(null);
  const [inspectorMobileOpen, setInspectorMobileOpen] = useState(false);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [previewEntry, setPreviewEntry] = useState<EntryInfo | null>(null);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<EntryInfo | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<string[]>([]);
  const [transfer, setTransfer] = useState<{ mode: 'move' | 'copy' | null; sources: string[] }>({
    mode: null,
    sources: [],
  });

  const [draggingFiles, setDraggingFiles] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    localStorage.setItem('spacedock_view', viewMode);
  }, [viewMode]);

  const loadMeta = useCallback(async () => {
    try {
      const [sys, drv, st] = await Promise.all([api.getSystem(), api.getDrives(), api.getState()]);
      setSystem(sys);
      setDrives(drv);
      setState(st);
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
    loadMeta();
  }, [loadMeta]);

  const recentsRef = useRef(state.recents);
  const navSeqRef = useRef(0);
  useEffect(() => {
    recentsRef.current = state.recents;
  }, [state.recents]);

  const loadActiveView = useCallback(async () => {
    const r = activeTab.route;
    window.history.replaceState(null, '', routeToHash(r));
    setErrorMsg(null);

    if (r.type === 'home') {
      setEntries([]);
      setBreadcrumbs([]);
      setCurrentPath('');
      setParentPath(null);
      setSelectedPaths(new Set());
      return;
    }

    setLoading(true);
    try {
      if (r.type === 'browse') {
        const res = await api.listDir(r.path, sortField, sortDir, showHidden);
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
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTab.id
              ? { ...t, title: res.breadcrumbs[res.breadcrumbs.length - 1]?.label ?? shortNameFromPath(res.path) }
              : t,
          ),
        );
      } else if (r.type === 'media') {
        const res = await api.search({ kind: 'media', limit: 200, hidden: showHidden });
        setEntries(res.results);
        setBreadcrumbs([]);
        setCurrentPath('');
        setParentPath(null);
        setListStats({ folders: 0, files: res.results.length, size: res.results.reduce((s, e) => s + e.sizeBytes, 0), elapsedMs: res.elapsedMs });
      } else if (r.type === 'large') {
        const res = await api.search({ kind: 'large', limit: 150, hidden: showHidden });
        setEntries(res.results);
        setBreadcrumbs([]);
        setCurrentPath('');
        setParentPath(null);
        setListStats({ folders: 0, files: res.results.length, size: res.results.reduce((s, e) => s + e.sizeBytes, 0), elapsedMs: res.elapsedMs });
      } else if (r.type === 'recents') {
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
  }, [activeTab.id, activeTab.route, sortField, sortDir, showHidden]);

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
    if (parentPath) {
      navigate({ type: 'browse', path: parentPath });
    } else if (activeTab.route.type !== 'home') {
      navigate({ type: 'home' });
    }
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
      if (activeTabId === id) {
        setActiveTabId(next[next.length - 1].id);
      }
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
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack, goForward, paletteOpen]);

  const handleSelect = (entry: EntryInfo, multi = false) => {
    setInspectorEntry(entry);
    setSelectedPaths((prev) => {
      const next = new Set(multi ? prev : []);
      if (multi && next.has(entry.path)) {
        next.delete(entry.path);
      } else {
        next.add(entry.path);
      }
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

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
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

  const activeRoute = activeTab.route;
  const pageTitle = routeTitle(activeRoute);
  const currentRoot = activeRoute.type === 'browse' ? currentPath : null;
  const effectiveViewMode: ViewMode =
    activeRoute.type === 'media' && viewMode === 'grid' ? 'media' : viewMode;

  const activeDrive = useMemo(() => {
    if (!currentPath) return null;
    const norm = currentPath.replace(/\//g, '\\').toLowerCase();
    return (
      drives
        .filter((d) => {
          const m = d.mountPoint.replace(/\//g, '\\').toLowerCase();
          return norm === m || norm.startsWith(m.endsWith('\\') ? m : `${m}\\`);
        })
        .sort((a, b) => b.mountPoint.length - a.mountPoint.length)[0] ?? null
    );
  }, [drives, currentPath]);
  const thumbsEnabled = activeDrive ? activeDrive.thumbnailsEnabled : true;
  const showInspectorEntry = activeRoute.type === 'home' ? null : inspectorEntry;

  return (
    /* Floating-only Apple frosted glass workspace with uniform p-2.5 / gap-3 framing */
    <div
      className="glass-canvas text-ink relative flex h-screen w-full overflow-hidden p-0 md:p-3 md:gap-3"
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

      {/* Floating Sidebar */}
      <Sidebar
        system={system}
        drives={drives}
        pins={state.pins}
        folderColors={state.folderColors}
        activeRoute={activeRoute}
        theme={theme}
        mobileOpen={sidebarMobileOpen}
        onCloseMobile={() => setSidebarMobileOpen(false)}
        onNavigate={navigate}
        onChangeTheme={setTheme}
        onRemovePin={async (path) => {
          const pins = await api.removePin(path);
          setState((s) => ({ ...s, pins }));
        }}
      />

      {/* Floating Main Glass Panel */}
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

        {/* Minimal Secondary Toolbar */}
        {activeRoute.type !== 'home' && (
          <div className="glass-divider-b flex h-12 shrink-0 items-center justify-between gap-2 px-3 sm:px-4">
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
              {activeRoute.type === 'browse' && (
                <>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-accent hover:bg-accent-deep flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white transition-all active:scale-95"
                  >
                    <UploadSimple size={14} weight="bold" />
                    <span>Upload</span>
                  </button>
                  <button
                    onClick={() => setMkdirOpen(true)}
                    className="flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.09] light:border-black/[0.08] bg-white/[0.05] light:bg-black/[0.03] px-2.5 sm:px-3 text-xs font-medium text-ink transition-colors hover:bg-white/[0.09] active:scale-95"
                    title="New folder"
                  >
                    <FolderPlus size={14} weight="bold" />
                    <span className="hidden sm:inline">New folder</span>
                  </button>
                </>
              )}

              {selectedPaths.size > 0 && (
                <div className="ml-1 flex items-center gap-1 border-l border-white/[0.1] light:border-black/[0.1] pl-2">
                  <span className="text-accent shrink-0 px-1 text-xs font-semibold tabular-nums">
                    {selectedPaths.size}
                  </span>
                  <button
                    onClick={() => setTransfer({ mode: 'move', sources: Array.from(selectedPaths) })}
                    className="text-ink-dull hover:bg-white/[0.08] hover:text-ink flex size-8 items-center justify-center rounded-xl"
                    title="Move"
                  >
                    <Swap size={15} weight="bold" />
                  </button>
                  <button
                    onClick={() => setTransfer({ mode: 'copy', sources: Array.from(selectedPaths) })}
                    className="text-ink-dull hover:bg-white/[0.08] hover:text-ink flex size-8 items-center justify-center rounded-xl"
                    title="Copy"
                  >
                    <Copy size={15} weight="bold" />
                  </button>
                  <button
                    onClick={() => setDeleteTargets(Array.from(selectedPaths))}
                    className="flex size-8 items-center justify-center rounded-xl text-rose-400 hover:bg-rose-500/15"
                    title="Delete"
                  >
                    <Trash size={15} weight="bold" />
                  </button>
                </div>
              )}
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1.5">
              <button
                onClick={() => setShowHidden((v) => !v)}
                className={clsx(
                  'flex size-8 items-center justify-center rounded-xl transition-colors',
                  showHidden
                    ? 'bg-accent/18 text-accent'
                    : 'text-ink-dull hover:bg-white/[0.07] light:hover:bg-black/[0.04] hover:text-ink',
                )}
                title="Show hidden files"
              >
                {showHidden ? <Eye size={15} weight="bold" /> : <EyeSlash size={15} weight="bold" />}
              </button>

              <div className="flex h-8 items-center rounded-xl border border-white/[0.08] light:border-black/[0.08] bg-white/[0.04] light:bg-black/[0.03] p-0.5">
                {([
                  ['grid', SquaresFour, 'Grid'],
                  ['list', List, 'List'],
                  ['columns', Columns, 'Columns'],
                ] as const).map(([mode, Icon, label]) => (
                  <button
                    key={mode}
                    onClick={() => setViewMode(mode)}
                    className={clsx(
                      'flex h-7 w-7 items-center justify-center rounded-[9px] transition-all',
                      effectiveViewMode === mode
                        ? 'bg-white/[0.12] light:bg-white text-ink shadow-sm'
                        : 'text-ink-faint hover:text-ink',
                    )}
                    title={`${label} view`}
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
            <DrivesDashboard
              system={system}
              drives={drives}
              recents={state.recents}
              folderColors={state.folderColors}
              onNavigate={navigate}
              onOpenCommandPalette={() => setPaletteOpen(true)}
            />
          ) : (
            <ExplorerView
              entries={entries}
              viewMode={effectiveViewMode}
              sortField={sortField}
              sortDir={sortDir}
              selectedPaths={selectedPaths}
              loading={loading}
              thumbnailsEnabled={thumbsEnabled}
              folderColors={state.folderColors}
              onSort={handleSort}
              onSelect={handleSelect}
              onOpen={handleOpen}
              onContextOpen={(entry) => {
                setInspectorEntry(entry);
                setSelectedPaths(new Set([entry.path]));
                setInspectorMobileOpen(true);
              }}
            />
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
        thumbnailsEnabled={thumbsEnabled}
        folderColors={state.folderColors}
        mobileOpen={inspectorMobileOpen}
        onClose={() => {
          setInspectorMobileOpen(false);
          setInspectorEntry(null);
        }}
        onOpen={handleOpen}
        onTogglePin={handleTogglePin}
        onSetFolderColor={handleSetFolderColor}
        onRename={(entry) => setRenameTarget(entry)}
        onMove={(entry) => setTransfer({ mode: 'move', sources: [entry.path] })}
        onCopy={(entry) => setTransfer({ mode: 'copy', sources: [entry.path] })}
        onDelete={(entry) => setDeleteTargets([entry.path])}
        onToast={showToast}
      />

      {/* Floating Apple-style Mobile Glass Dock */}
      <nav
        className="glass-dock fixed bottom-3 inset-x-3 z-40 grid grid-cols-4 rounded-[22px] p-1 md:hidden"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        <button
          onClick={() => navigate({ type: 'home' })}
          className={clsx(
            'flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] font-medium transition-colors active:scale-95',
            activeRoute.type === 'home' ? 'bg-accent/16 text-accent' : 'text-ink-dull',
          )}
        >
          <House size={19} weight={activeRoute.type === 'home' ? 'fill' : 'bold'} />
          <span>Home</span>
        </button>
        <button
          onClick={() => navigate({ type: 'media' })}
          className={clsx(
            'flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] font-medium transition-colors active:scale-95',
            activeRoute.type === 'media' ? 'bg-accent/16 text-accent' : 'text-ink-dull',
          )}
        >
          <FilmStrip size={19} weight={activeRoute.type === 'media' ? 'fill' : 'bold'} />
          <span>Media</span>
        </button>
        <button
          onClick={() => fileInputRef.current?.click()}
          className="text-ink-dull hover:text-ink flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] font-medium transition-colors active:scale-95"
        >
          <UploadSimple size={19} weight="bold" />
          <span>Upload</span>
        </button>
        <button
          onClick={() => setPaletteOpen(true)}
          className="text-ink-dull hover:text-ink flex h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[10px] font-medium transition-colors active:scale-95"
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
        currentRoot={currentRoot}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
        onOpenEntry={handleOpen}
      />

      <PreviewModal
        entry={previewEntry}
        siblings={entries}
        thumbnailsEnabled={thumbsEnabled}
        onClose={() => setPreviewEntry(null)}
        onChangeEntry={(e) => {
          setPreviewEntry(e);
          setInspectorEntry(e);
        }}
      />

      <ActionModalsPlaceholder
        mkdirOpen={mkdirOpen}
        onCloseMkdir={() => setMkdirOpen(false)}
        onCreateFolder={async (name) => {
          try {
            await api.mkdir(currentPath, name);
            showToast(`Created "${name}"`);
            await loadActiveView();
          } catch (e) {
            showToast(e instanceof Error ? e.message : 'Create folder failed');
          }
        }}
        renameTarget={renameTarget}
        onCloseRename={() => setRenameTarget(null)}
        onRename={async (target, newName) => {
          try {
            const updated = await api.rename(target.path, newName);
            setInspectorEntry(updated);
            showToast(`Renamed to "${newName}"`);
            await loadActiveView();
          } catch (e) {
            showToast(e instanceof Error ? e.message : 'Rename failed');
          }
        }}
        deleteTargets={deleteTargets}
        onCloseDelete={() => setDeleteTargets([])}
        onDelete={async () => {
          try {
            await api.deletePaths(deleteTargets);
            setSelectedPaths(new Set());
            if (inspectorEntry && deleteTargets.includes(inspectorEntry.path)) {
              setInspectorEntry(null);
            }
            showToast(`Deleted ${deleteTargets.length} item(s)`);
            await loadActiveView();
            await loadMeta();
          } catch (e) {
            showToast(e instanceof Error ? e.message : 'Delete failed');
          }
        }}
        transfer={transfer}
        drives={drives}
        onCloseTransfer={() => setTransfer({ mode: null, sources: [] })}
        onTransfer={async (destination) => {
          try {
            if (transfer.mode === 'move') {
              await api.move(transfer.sources, destination);
              showToast(`Moved ${transfer.sources.length} item(s)`);
            } else {
              await api.copy(transfer.sources, destination);
              showToast(`Copied ${transfer.sources.length} item(s)`);
            }
            setSelectedPaths(new Set());
            await loadActiveView();
          } catch (e) {
            showToast(e instanceof Error ? e.message : 'Transfer failed');
          }
        }}
        authNeeded={authNeeded}
        onUnlock={(token) => {
          setAuthToken(token);
          loadMeta();
          loadActiveView();
        }}
      />
    </div>
  );
}

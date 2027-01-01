import type {
  AppSettings,
  ArchiveListResponse,
  CacheStatsResponse,
  DriveInfo,
  EntryInfo,
  HashResponse,
  ListResponse,
  MediaProbe,
  PinItem,
  RecentItem,
  RichMetadata,
  SearchResponse,
  SortDir,
  SortField,
  StateData,
  SystemInfo,
  TagDef,
  TaggedEntriesResponse,
  TextPreviewResponse,
} from './types';

let authToken: string | null = localStorage.getItem('spacedock_token');

export function setAuthToken(token: string | null) {
  authToken = token;
  if (token) {
    localStorage.setItem('spacedock_token', token);
    document.cookie = `spacedock_token=${encodeURIComponent(token)}; path=/; SameSite=Lax`;
  } else {
    localStorage.removeItem('spacedock_token');
    document.cookie = 'spacedock_token=; path=/; max-age=0';
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

function buildHeaders(extra?: HeadersInit): Headers {
  const h = new Headers(extra);
  if (authToken) {
    h.set('Authorization', `Bearer ${authToken}`);
  }
  return h;
}

function withTokenQuery(url: string): string {
  if (!authToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}token=${encodeURIComponent(authToken)}`;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildHeaders(init?.headers),
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // ignore non-json error
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

export const api = {
  getSystem: () => request<SystemInfo>('/api/system'),
  getDrives: () => request<DriveInfo[]>('/api/drives'),
  getState: () => request<StateData>('/api/state'),

  listDir: (path: string, sort: SortField = 'name', dir: SortDir = 'asc', hidden = false) => {
    const qs = new URLSearchParams({ path, sort, dir, hidden: String(hidden) });
    return request<ListResponse>(`/api/fs/list?${qs}`);
  },

  stat: (path: string) =>
    request<EntryInfo>(`/api/fs/stat?${new URLSearchParams({ path })}`),

  getMetadata: (path: string) =>
    request<RichMetadata>(`/api/fs/metadata?${new URLSearchParams({ path })}`),

  hash: (path: string) =>
    request<HashResponse>(`/api/fs/hash?${new URLSearchParams({ path })}`),

  textPreview: (path: string) =>
    request<TextPreviewResponse>(`/api/fs/text?${new URLSearchParams({ path })}`),

  probeMedia: (path: string) =>
    request<MediaProbe>(`/api/fs/probe?${new URLSearchParams({ path })}`),

  streamUrl: (path: string, opts?: { start?: number; quality?: string; audio?: number }) => {
    const qs = new URLSearchParams({ path });
    if (opts?.start && opts.start > 0.5) qs.set('start', opts.start.toFixed(1));
    if (opts?.quality) qs.set('quality', opts.quality);
    if (opts?.audio !== undefined) qs.set('audio', String(opts.audio));
    return withTokenQuery(`/api/fs/stream?${qs}`);
  },

  subtitleUrl: (opts: {
    path?: string;
    track?: number;
    file?: string;
    start?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (opts.file) {
      qs.set('file', opts.file);
    } else if (opts.path) {
      qs.set('path', opts.path);
      qs.set('track', String(opts.track ?? 0));
    }
    if (opts.start && opts.start > 0.5) qs.set('start', opts.start.toFixed(2));
    if (opts.offset && Math.abs(opts.offset) >= 0.05) qs.set('offset', opts.offset.toFixed(2));
    return withTokenQuery(`/api/fs/subtitle?${qs}`);
  },

  search: (opts: {
    q?: string;
    root?: string;
    kind?: string;
    limit?: number;
    hidden?: boolean;
    useMediaRoots?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (opts.q) qs.set('q', opts.q);
    if (opts.root) qs.set('root', opts.root);
    if (opts.kind) qs.set('kind', opts.kind);
    if (opts.limit) qs.set('limit', String(opts.limit));
    if (opts.hidden) qs.set('hidden', 'true');
    if (opts.useMediaRoots) qs.set('use_media_roots', 'true');
    return request<SearchResponse>(`/api/fs/search?${qs}`);
  },

  listArchive: (path: string) =>
    request<ArchiveListResponse>(`/api/fs/archive/list?${new URLSearchParams({ path })}`),

  extractArchive: (path: string) =>
    request<{ destination: string; extractedFiles: number }>('/api/fs/archive/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),

  archiveEntryUrl: (path: string, index: number) =>
    withTokenQuery(`/api/fs/archive/entry?${new URLSearchParams({ path, index: String(index) })}`),

  saveSettings: (settings: AppSettings) =>
    request<AppSettings>('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    }),

  clearRecents: () =>
    request<RecentItem[]>('/api/recents/clear', { method: 'POST' }),

  getCacheStats: () => request<CacheStatsResponse>('/api/cache/stats'),

  clearCache: () => request<CacheStatsResponse>('/api/cache/clear', { method: 'POST' }),

  mkdir: (parent: string, name: string) =>
    request<EntryInfo>('/api/fs/mkdir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent, name }),
    }),

  rename: (path: string, newName: string) =>
    request<EntryInfo>('/api/fs/rename', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, newName }),
    }),

  copy: (sources: string[], destination: string) =>
    request<EntryInfo[]>('/api/fs/copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources, destination }),
    }),

  move: (sources: string[], destination: string) =>
    request<EntryInfo[]>('/api/fs/move', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sources, destination }),
    }),

  deletePaths: (paths: string[]) =>
    request<{ deleted: string[] }>('/api/fs/delete', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
    }),

  upload: (
    dir: string,
    files: File[],
    onProgress?: (pct: number) => void,
    overwrite = false,
  ): Promise<{ uploaded: EntryInfo[]; count: number }> => {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      files.forEach((f) => form.append('files', f, f.name));
      const xhr = new XMLHttpRequest();
      const qs = new URLSearchParams({ dir, overwrite: String(overwrite) });
      xhr.open('POST', `/api/fs/upload?${qs}`);
      if (authToken) {
        xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);
      }
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.round((ev.loaded / ev.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            reject(new Error('Invalid upload response'));
          }
        } else {
          try {
            const err = JSON.parse(xhr.responseText) as { error?: string };
            reject(new Error(err.error || `Upload failed (${xhr.status})`));
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(form);
    });
  },

  createTag: (name: string, color: string) =>
    request<TagDef>('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    }),

  deleteTag: (id: string) =>
    request<StateData>(`/api/tags?${new URLSearchParams({ id })}`, {
      method: 'DELETE',
    }),

  assignTag: (path: string, tagId: string, assigned: boolean) =>
    request<string[]>('/api/tags/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, tagId, assigned }),
    }),

  getTaggedEntries: (id: string) =>
    request<TaggedEntriesResponse>(`/api/tags/entries?${new URLSearchParams({ id })}`),

  addPin: (path: string, label?: string) =>
    request<PinItem[]>('/api/pins', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, label }),
    }),

  removePin: (path: string) =>
    request<PinItem[]>('/api/pins', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),

  addRecent: (path: string) =>
    request<RecentItem[]>('/api/recents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),

  setFolderColor: (path: string, color: string | null) =>
    request<Record<string, string>>('/api/folders/color', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, color }),
    }),

  thumbUrl: (path: string, w = 320) =>
    withTokenQuery(`/api/fs/thumb?${new URLSearchParams({ path, w: String(w) })}`),

  previewUrl: (path: string) =>
    withTokenQuery(`/api/fs/preview?${new URLSearchParams({ path })}`),

  downloadUrl: (path: string) =>
    withTokenQuery(`/api/fs/download?${new URLSearchParams({ path })}`),
};

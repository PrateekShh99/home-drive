import type { AppSettings, CloudProvider, DriveInfo, FolderBlueprint, QuickFolder } from './types';

export const FOLDER_BLUEPRINTS: {
  id: FolderBlueprint;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  { id: 'files', label: 'Files (Default)', shortLabel: 'Files', hint: 'Balanced 16:10 mixed grid' },
  { id: 'books', label: 'Bookshelf', shortLabel: 'Books', hint: '2:3 portrait covers with spine bevel' },
  { id: 'movies', label: 'Movies & Shows (Wide)', shortLabel: 'Movies', hint: '16:10 cards (folders open normally)' },
  { id: 'movies-poster', label: 'Movies & Shows (Poster)', shortLabel: 'Posters', hint: '2:3 posters (folders open normally)' },
  { id: 'music', label: 'Music', shortLabel: 'Music', hint: '1:1 square album art' },
  { id: 'photos', label: 'Photos & Gallery', shortLabel: 'Photos', hint: 'Tight frameless square tiles' },
  { id: 'docs', label: 'Documents', shortLabel: 'Docs', hint: 'Compact list with ext chips' },
];

export function resolveFolderBlueprint(path: string | null | undefined, settings: AppSettings): FolderBlueprint {
  if (!path) return 'files';
  const rules = settings.folderBlueprints ?? {};
  const target = normDriveKey(path);
  const sep = target.includes('\\') ? '\\' : '/';
  let bestLen = -1;
  let best: FolderBlueprint = 'files';
  for (const [rawPath, bp] of Object.entries(rules)) {
    if (!bp) continue;
    const key = normDriveKey(rawPath);
    const matches =
      target === key || target.startsWith(key.endsWith(sep) ? key : `${key}${sep}`);
    if (matches && key.length > bestLen) {
      bestLen = key.length;
      best = bp;
    }
  }
  return best;
}

export function getExactFolderBlueprint(path: string, settings: AppSettings): FolderBlueprint | null {
  const rules = settings.folderBlueprints ?? {};
  const target = normDriveKey(path);
  for (const [k, v] of Object.entries(rules)) {
    if (normDriveKey(k) === target) return v;
  }
  return null;
}

export const CLOUD_PROVIDERS: {
  id: CloudProvider;
  label: string;
  defaultUrl: string;
  rcloneHint: string;
}[] = [
  { id: 'gdrive', label: 'Google Drive', defaultUrl: 'https://drive.google.com', rcloneHint: 'gdrive:' },
  { id: 'onedrive', label: 'OneDrive', defaultUrl: 'https://onedrive.live.com', rcloneHint: 'onedrive:' },
  { id: 'dropbox', label: 'Dropbox', defaultUrl: 'https://www.dropbox.com/home', rcloneHint: 'dropbox:' },
  { id: 's3', label: 'S3 / R2 / Backblaze', defaultUrl: '', rcloneHint: 's3:bucket-name' },
  { id: 'nextcloud', label: 'Nextcloud', defaultUrl: '', rcloneHint: 'nextcloud:' },
  { id: 'webdav', label: 'WebDAV', defaultUrl: '', rcloneHint: 'webdav:' },
  { id: 'custom', label: 'Custom / rclone', defaultUrl: '', rcloneHint: 'remote:' },
];

export function emptySettings(): AppSettings {
  return {
    deviceName: '',
    driveAliases: {},
    hiddenDrives: [],
    driveLinks: {},
    mediaRoots: [],
    cloudConnections: [],
    folderBlueprints: {},
    defaultView: 'grid',
    defaultSort: 'name',
    defaultSortDir: 'asc',
    gridDensity: 'comfortable',
    showExtensions: true,
    autoSubLang: 'off',
    autoplayVideo: false,
  };
}

export function normDriveKey(mountPoint: string): string {
  const isWin = /^[a-zA-Z]:/.test(mountPoint) || mountPoint.includes('\\');
  const s = isWin ? mountPoint.replace(/\//g, '\\').toLowerCase() : mountPoint.replace(/\\+/g, '/');
  if (isWin && /^[a-z]:\\?$/.test(s)) return `${s[0]}:\\`;
  if (!isWin && s === '/') return '/';
  return s.replace(isWin ? /\\+$/ : /\/+$/, '');
}

export function getDriveAlias(drive: DriveInfo, settings: AppSettings): string {
  const key = normDriveKey(drive.mountPoint);
  const direct = settings.driveAliases[key] ?? settings.driveAliases[drive.mountPoint];
  if (direct && direct.trim()) return direct.trim();
  for (const [k, v] of Object.entries(settings.driveAliases)) {
    if (normDriveKey(k) === key && v.trim()) return v.trim();
  }
  // Friendly fallback for auto-generated rclone mount folder names like user_google_drive_123456
  if (drive.isCloud && /google[_-]?drive|gdrive/i.test(drive.label)) return 'Google Drive';
  return drive.label;
}

export function getDriveLink(drive: DriveInfo, settings: AppSettings): string | null {
  const key = normDriveKey(drive.mountPoint);
  const direct = settings.driveLinks[key] ?? settings.driveLinks[drive.mountPoint];
  if (direct && direct.trim()) return direct.trim();
  for (const [k, v] of Object.entries(settings.driveLinks)) {
    if (normDriveKey(k) === key && v.trim()) return v.trim();
  }
  // Also match any configured cloud connection mapped to this mount path
  const conn = (settings.cloudConnections ?? []).find(
    (c) => c.mountPath && normDriveKey(c.mountPath) === key && c.webUrl?.trim(),
  );
  if (conn?.webUrl) return conn.webUrl.trim();
  return null;
}

export function getDefaultCloudWebUrl(drive: DriveInfo): string | null {
  if (!drive.isCloud) return null;
  const label = `${drive.label} ${drive.mountPoint}`.toLowerCase();
  if (/google[_-]?drive|gdrive/.test(label)) return 'https://drive.google.com';
  if (/onedrive/.test(label)) return 'https://onedrive.live.com';
  if (/dropbox/.test(label)) return 'https://www.dropbox.com/home';
  return null;
}

export function isDriveHidden(drive: DriveInfo, settings: AppSettings): boolean {
  const key = normDriveKey(drive.mountPoint);
  return settings.hiddenDrives.some((h) => normDriveKey(h) === key);
}

/** Displays friendly drive alias whenever `path` points at a drive root (fixes raw cloud mount IDs in Inspector/Preview/Recents). */
export function getEntryDisplayName(
  path: string,
  fallbackName: string,
  drives: DriveInfo[],
  settings: AppSettings,
): string {
  const key = normDriveKey(path);
  const matched = drives.find((d) => normDriveKey(d.mountPoint) === key);
  if (matched) return getDriveAlias(matched, settings);
  return fallbackName;
}

export function formatEntryLabel(name: string, isDir: boolean, showExtensions = true): string {
  if (isDir || showExtensions) return name;
  const idx = name.lastIndexOf('.');
  if (idx <= 0) return name;
  return name.slice(0, idx);
}

const CLOUD_FOLDERS_KEY = 'spacedock_cloud_folders_v1';

export function getCachedCloudFolders(mountPoint: string): QuickFolder[] {
  try {
    const raw = localStorage.getItem(CLOUD_FOLDERS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, QuickFolder[]>;
    const list = map[normDriveKey(mountPoint)];
    return Array.isArray(list) ? list.slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function saveCachedCloudFolders(mountPoint: string, folders: QuickFolder[]): void {
  try {
    const raw = localStorage.getItem(CLOUD_FOLDERS_KEY);
    const map: Record<string, QuickFolder[]> = raw ? JSON.parse(raw) : {};
    map[normDriveKey(mountPoint)] = folders.slice(0, 5);
    localStorage.setItem(CLOUD_FOLDERS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

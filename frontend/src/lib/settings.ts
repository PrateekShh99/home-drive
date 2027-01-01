import type { AppSettings, DriveInfo } from './types';

export function emptySettings(): AppSettings {
  return {
    deviceName: '',
    driveAliases: {},
    hiddenDrives: [],
    driveLinks: {},
    mediaRoots: [],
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
  return null;
}

export function isDriveHidden(drive: DriveInfo, settings: AppSettings): boolean {
  const key = normDriveKey(drive.mountPoint);
  return settings.hiddenDrives.some((h) => normDriveKey(h) === key);
}

export function formatEntryLabel(name: string, isDir: boolean, showExtensions = true): string {
  if (isDir || showExtensions) return name;
  const idx = name.lastIndexOf('.');
  if (idx <= 0) return name;
  return name.slice(0, idx);
}

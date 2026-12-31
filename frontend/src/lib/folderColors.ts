export interface FolderColorPreset {
  id: string;
  label: string;
  swatch: string;
  filter?: string;
}

/**
 * Hue-shifts Spacedrive's blue 3D Folder.png / Folder_Light.png while keeping
 * all 3D shading, specular highlights, and crisp edges intact.
 */
export const FOLDER_COLORS: FolderColorPreset[] = [
  { id: 'blue', label: 'Blue', swatch: '#2b9aff' },
  { id: 'purple', label: 'Purple', swatch: '#9b6bff', filter: 'hue-rotate(55deg) saturate(0.95)' },
  { id: 'pink', label: 'Pink', swatch: '#f45fa8', filter: 'hue-rotate(115deg) saturate(1.05)' },
  { id: 'red', label: 'Red', swatch: '#f45b5b', filter: 'hue-rotate(148deg) saturate(1.12)' },
  { id: 'orange', label: 'Orange', swatch: '#f98b3f', filter: 'hue-rotate(176deg) saturate(1.08)' },
  { id: 'amber', label: 'Yellow', swatch: '#eab308', filter: 'hue-rotate(196deg) saturate(1.08) brightness(1.06)' },
  { id: 'green', label: 'Green', swatch: '#22c55e', filter: 'hue-rotate(-78deg) saturate(0.92)' },
  { id: 'graphite', label: 'Graphite', swatch: '#8b95a5', filter: 'saturate(0) brightness(1.04)' },
];

export function normalizeColorKey(p: string): string {
  const isWin = /^[a-zA-Z]:/.test(p) || p.includes('\\');
  const s = isWin ? p.replace(/\//g, '\\').toLowerCase() : p.replace(/\\+/g, '/');
  if (isWin && /^[a-z]:\\?$/.test(s)) return `${s[0]}:\\`;
  if (!isWin && s === '/') return '/';
  return s.replace(isWin ? /\\+$/ : /\/+$/, '');
}

export function getFolderColorId(
  path: string,
  folderColors?: Record<string, string>,
): string {
  if (!folderColors) return 'blue';
  const key = normalizeColorKey(path);
  const direct = folderColors[key] ?? folderColors[path];
  if (direct) return direct;
  // Also match if backend stored a slightly different slash/case variant
  for (const [k, v] of Object.entries(folderColors)) {
    if (normalizeColorKey(k) === key) return v;
  }
  return 'blue';
}

export function getFolderColorFilter(
  path: string,
  folderColors?: Record<string, string>,
): string | undefined {
  const id = getFolderColorId(path, folderColors);
  if (id === 'blue') return undefined;
  return FOLDER_COLORS.find((c) => c.id === id)?.filter;
}

import { useEffect, useState } from 'react';

export type SdTheme =
  | 'obsidian'
  | 'graphite'
  | 'aurora'
  | 'forest'
  | 'rosewood'
  | 'nord'
  | 'alabaster'
  | 'light';

export type ShellLayoutMode = 'floating' | 'inset';

export interface SdThemeMeta {
  id: SdTheme;
  label: string;
  swatch: string;
  accent: string;
  dark: boolean;
  barColor: string;
}

export const SD_THEMES: SdThemeMeta[] = [
  { id: 'obsidian', label: 'Obsidian', swatch: '#0b0c10', accent: '#3b82f6', dark: true, barColor: '#050507' },
  { id: 'graphite', label: 'Graphite', swatch: '#18191e', accent: '#60a5fa', dark: true, barColor: '#101115' },
  { id: 'aurora', label: 'Aurora', swatch: '#101428', accent: '#818cf8', dark: true, barColor: '#080b18' },
  { id: 'forest', label: 'Forest', swatch: '#0d1914', accent: '#34d399', dark: true, barColor: '#07100c' },
  { id: 'rosewood', label: 'Rosewood', swatch: '#191016', accent: '#fb7185', dark: true, barColor: '#10090e' },
  { id: 'nord', label: 'Nord', swatch: '#2e3440', accent: '#88c0d0', dark: true, barColor: '#242933' },
  { id: 'alabaster', label: 'Alabaster', swatch: '#f6f4ef', accent: '#4f46e5', dark: false, barColor: '#f6f4ef' },
  { id: 'light', label: 'Frost Light', swatch: '#eef2f7', accent: '#007aff', dark: false, barColor: '#eef2f7' },
];

const THEME_CLASS_LIST = [
  'dark',
  'light',
  'theme-obsidian',
  'theme-graphite',
  'theme-aurora',
  'theme-forest',
  'theme-rosewood',
  'theme-nord',
  'theme-alabaster',
  'theme-light',
  // legacy cleanup
  'midnight-theme',
  'noir-theme',
  'slate-theme',
  'nord-theme',
  'mocha-theme',
];

function normalizeSavedTheme(raw: string | null): SdTheme {
  if (!raw) return 'obsidian';
  if (SD_THEMES.some((t) => t.id === raw)) return raw as SdTheme;
  if (raw === 'dark' || raw === 'noir') return 'obsidian';
  if (raw === 'slate') return 'graphite';
  if (raw === 'midnight' || raw === 'mocha') return 'aurora';
  return 'obsidian';
}

export function applyTheme(theme: SdTheme) {
  const el = document.documentElement;
  el.classList.remove(...THEME_CLASS_LIST);
  const meta = SD_THEMES.find((t) => t.id === theme) ?? SD_THEMES[0];
  if (meta.dark) {
    el.classList.add('dark', `theme-${meta.id}`);
    el.style.colorScheme = 'dark';
  } else {
    el.classList.add('light', `theme-${meta.id}`);
    el.style.colorScheme = 'light';
  }
  document.querySelectorAll('meta[name="theme-color"]').forEach((tag) => {
    tag.setAttribute('content', meta.barColor);
  });
  const statusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (statusBar) statusBar.setAttribute('content', 'black-translucent');
  localStorage.setItem('spacedock_theme', meta.id);
  window.dispatchEvent(new CustomEvent('spacedock-theme-change', { detail: meta.id }));
}

export function getSavedTheme(): SdTheme {
  return normalizeSavedTheme(localStorage.getItem('spacedock_theme'));
}

export function useIsDarkTheme(): boolean {
  const [dark, setDark] = useState(() => {
    const id = getSavedTheme();
    return (SD_THEMES.find((t) => t.id === id) ?? SD_THEMES[0]).dark;
  });
  useEffect(() => {
    const onChange = (e: Event) => {
      const id = (e as CustomEvent<SdTheme>).detail;
      const meta = SD_THEMES.find((t) => t.id === id) ?? SD_THEMES[0];
      setDark(meta.dark);
    };
    window.addEventListener('spacedock-theme-change', onChange);
    return () => window.removeEventListener('spacedock-theme-change', onChange);
  }, []);
  return dark;
}

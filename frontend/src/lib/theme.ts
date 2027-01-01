import { useEffect, useState } from 'react';

export type SdTheme = 'dark' | 'midnight' | 'noir' | 'slate' | 'nord' | 'mocha' | 'light';
export type ShellLayoutMode = 'floating' | 'inset';

export const SD_THEMES: { id: SdTheme; label: string; swatch: string; dark: boolean; barColor: string }[] = [
  { id: 'dark', label: 'Spacedrive Dark', swatch: '#1d1f26', dark: true, barColor: '#0d111a' },
  { id: 'midnight', label: 'Midnight', swatch: '#111625', dark: true, barColor: '#0b0f1c' },
  { id: 'noir', label: 'Noir', swatch: '#0e0e10', dark: true, barColor: '#0a0a0c' },
  { id: 'slate', label: 'Slate', swatch: '#1f252e', dark: true, barColor: '#13171e' },
  { id: 'nord', label: 'Nord', swatch: '#2e3440', dark: true, barColor: '#232832' },
  { id: 'mocha', label: 'Mocha', swatch: '#1e1e2e', dark: true, barColor: '#151521' },
  { id: 'light', label: 'Light', swatch: '#f3f4f6', dark: false, barColor: '#edf1f6' },
];

const THEME_CLASS_LIST = [
  'dark',
  'light',
  'midnight-theme',
  'noir-theme',
  'slate-theme',
  'nord-theme',
  'mocha-theme',
];

export function applyTheme(theme: SdTheme) {
  const el = document.documentElement;
  el.classList.remove(...THEME_CLASS_LIST);
  const meta = SD_THEMES.find((t) => t.id === theme) ?? SD_THEMES[0];
  if (theme === 'light') {
    el.classList.add('light');
    el.style.colorScheme = 'light';
  } else {
    el.classList.add('dark');
    if (theme !== 'dark') {
      el.classList.add(`${theme}-theme`);
    }
    el.style.colorScheme = 'dark';
  }
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute('content', meta.barColor);
  const statusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
  if (statusBar) statusBar.setAttribute('content', 'black-translucent');
  localStorage.setItem('spacedock_theme', theme);
  window.dispatchEvent(new CustomEvent('spacedock-theme-change', { detail: theme }));
}

export function getSavedTheme(): SdTheme {
  const saved = localStorage.getItem('spacedock_theme') as SdTheme | null;
  if (saved && SD_THEMES.some((t) => t.id === saved)) return saved;
  return 'dark';
}

export function useIsDarkTheme(): boolean {
  const [dark, setDark] = useState(() => getSavedTheme() !== 'light');
  useEffect(() => {
    const onChange = (e: Event) => {
      const theme = (e as CustomEvent<SdTheme>).detail;
      setDark(theme !== 'light');
    };
    window.addEventListener('spacedock-theme-change', onChange);
    return () => window.removeEventListener('spacedock-theme-change', onChange);
  }, []);
  return dark;
}

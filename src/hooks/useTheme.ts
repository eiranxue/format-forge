import { useState, useEffect, useCallback } from 'react';
import type { AccentTheme } from '@/types/converter';

export type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'formatforge-theme';
const ACCENT_STORAGE_KEY = 'formatforge-accent';

export const ACCENT_THEMES: readonly {
  id: AccentTheme;
  labelEn: string;
  labelZh: string;
  swatch: string;
  swatchRing: string;
}[] = [
  { id: 'indigo', labelEn: 'Obsidian Indigo', labelZh: '幻影靛蓝', swatch: '#6366f1', swatchRing: 'rgba(99,102,241,0.45)' },
  { id: 'emerald', labelEn: 'Cyber Emerald', labelZh: '翡翠流光', swatch: '#10b981', swatchRing: 'rgba(16,185,129,0.45)' },
  { id: 'amber', labelEn: 'Forge Amber', labelZh: '熔炉琥珀', swatch: '#f59e0b', swatchRing: 'rgba(245,158,11,0.45)' },
  { id: 'rose', labelEn: 'Crimson Studio', labelZh: '绯红星云', swatch: '#f43f5e', swatchRing: 'rgba(244,63,94,0.45)' },
  { id: 'cyan', labelEn: 'Arctic Cyan', labelZh: '极光冰蓝', swatch: '#06b6d4', swatchRing: 'rgba(6,182,212,0.45)' },
];

function readInitialTheme(): Theme {
  if (typeof window === 'undefined') {
    return 'dark';
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function readInitialAccent(): AccentTheme {
  if (typeof window === 'undefined') {
    return 'indigo';
  }
  try {
    const stored = window.localStorage.getItem(ACCENT_STORAGE_KEY);
    if (
      stored === 'indigo' ||
      stored === 'emerald' ||
      stored === 'amber' ||
      stored === 'rose' ||
      stored === 'cyan'
    ) {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  const attr = document.documentElement.dataset.accent;
  if (attr === 'indigo' || attr === 'emerald' || attr === 'amber' || attr === 'rose' || attr === 'cyan') {
    return attr;
  }
  return 'indigo';
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(readInitialTheme);
  const [accent, setAccentState] = useState<AccentTheme>(readInitialAccent);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = accent;
    try {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, accent);
    } catch {
      // Ignore storage write errors
    }
  }, [accent]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setAccent = useCallback((next: AccentTheme) => {
    setAccentState(next);
  }, []);

  return { theme, setTheme, toggleTheme, accent, setAccent };
}

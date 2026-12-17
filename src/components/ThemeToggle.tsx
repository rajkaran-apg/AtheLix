'use client';

import { useLayoutEffect, useSyncExternalStore } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import {
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  type ThemeMode,
  applyThemeToDocument,
  getStoredThemeMode,
  resolveIsDark,
  setThemeMode,
} from '@/lib/theme';

function subscribe(callback: () => void) {
  if (typeof window === 'undefined') return () => {};

  const media = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

  const handleThemeChange = () => callback();
  const handleStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY) {
      applyThemeToDocument(getStoredThemeMode());
      callback();
    }
  };
  const handleMediaChange = () => {
    const mode = getStoredThemeMode();
    if (mode === 'system') {
      applyThemeToDocument('system');
    }
    callback();
  };

  window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange);
  window.addEventListener('storage', handleStorage);
  media?.addEventListener('change', handleMediaChange);

  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange);
    window.removeEventListener('storage', handleStorage);
    media?.removeEventListener('change', handleMediaChange);
  };
}

function getClientSnapshot(): string {
  const mode = getStoredThemeMode();
  const isDark = resolveIsDark(mode);
  return `${mode}:${isDark ? 'dark' : 'light'}`;
}

function getServerSnapshot(): string {
  return 'system:light';
}

export function useThemeState(): { mode: ThemeMode; isDark: boolean; setMode: (mode: ThemeMode) => void } {
  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const [mode, resolved] = snapshot.split(':') as [ThemeMode, 'dark' | 'light'];

  useLayoutEffect(() => {
    applyThemeToDocument(getStoredThemeMode());
  }, []);

  return {
    mode,
    isDark: resolved === 'dark',
    setMode: setThemeMode,
  };
}

export function ThemeSync() {
  useLayoutEffect(() => {
    applyThemeToDocument(getStoredThemeMode());
  }, []);
  return null;
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, isDark, setMode } = useThemeState();

  function handleCycle() {
    const next: ThemeMode = isDark ? 'light' : 'dark';
    setMode(next);
  }

  const label = isDark ? 'Light mode' : 'Dark mode';

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleCycle}
        aria-label={`Switch to ${label.toLowerCase()} (current: ${mode})`}
        title={`Switch to ${label.toLowerCase()}`}
        className="theme-toggle-icon"
      >
        {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCycle}
      aria-label={`Switch to ${label.toLowerCase()} (current: ${mode})`}
      className="theme-toggle-pill"
    >
      {mode === 'system' ? (
        <Monitor size={16} aria-hidden="true" />
      ) : isDark ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
      <span>{label}</span>
    </button>
  );
}

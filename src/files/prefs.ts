import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

import type { Arrangement } from './arrange';
import { getSecureItem, setSecureItem } from '@/shared/secureStorage';

/** The user's preferences, saved on the device so they survive a restart. */
export type Prefs = Arrangement & {
  colorIcons: boolean;
  showSize: boolean;
  showModified: boolean;
  /** Smaller rows, tiles and search bar, so more files fit on screen. */
  compact: boolean;
  /** "system" follows the phone's dark mode setting. */
  theme: 'system' | 'light' | 'dark';
  /** Folder picked for "Download a copy" (a content:// URI); empty until the first save. */
  saveFolder: string;
};

const KEY = 'prefs';
const DEFAULTS: Prefs = {
  colorIcons: true,
  showSize: true,
  showModified: true,
  compact: false,
  theme: 'system',
  saveFolder: '',
  sort: 'name',
  reverse: false,
  foldersFirst: true,
};

let prefs = DEFAULTS;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Overrides light/dark for this app only; PlatformColors and useColorScheme follow. */
const applyTheme = () => Appearance.setColorScheme(prefs.theme === 'system' ? 'auto' : prefs.theme);

// Loads once at startup; until then the defaults show, which is what most people keep anyway
void getSecureItem(KEY).then((saved) => {
  if (!saved) return;
  try {
    prefs = { ...DEFAULTS, ...(JSON.parse(saved) as Partial<Prefs>) };
    applyTheme();
    emit();
  } catch {
    // A broken saved value just means the defaults
  }
});

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => prefs,
  );
}

/** The current preferences, for code outside React. */
export function getPrefs(): Prefs {
  return prefs;
}

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  prefs = { ...prefs, [key]: value };
  if (key === 'theme') applyTheme();
  emit();
  void setSecureItem(KEY, JSON.stringify(prefs));
}

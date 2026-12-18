import { useSyncExternalStore } from 'react';

import type { Arrangement } from './arrange';
import { getItem, setItem } from './storage';

/** The user's preferences, saved on the device so they survive a restart. */
export type Prefs = Arrangement & {
  colorIcons: boolean;
  showSize: boolean;
  showModified: boolean;
};

const KEY = 'prefs';
const DEFAULTS: Prefs = { colorIcons: true, showSize: true, showModified: true, sort: 'name', reverse: false, foldersFirst: true };

let prefs = DEFAULTS;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// Loads once at startup; until then the defaults show, which is what most people keep anyway
void getItem(KEY).then((saved) => {
  if (!saved) return;
  try {
    prefs = { ...DEFAULTS, ...(JSON.parse(saved) as Partial<Prefs>) };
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

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  prefs = { ...prefs, [key]: value };
  emit();
  void setItem(KEY, JSON.stringify(prefs));
}

import { useSyncExternalStore } from 'react';

import type { LocalFile } from '@/api/types';

/** Files shared into the app from another app, waiting for the user to pick a folder. */
let pending: LocalFile[] = [];
const listeners = new Set<() => void>();

export function setPendingShare(files: LocalFile[]) {
  pending = files;
  listeners.forEach((l) => l());
}

export function usePendingShare(): LocalFile[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => pending,
    () => pending,
  );
}

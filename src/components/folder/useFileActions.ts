import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, ToastAndroid } from 'react-native';

import { chooseSaveFolder, pickedFolderName, openEntry, saveEntry, shareEntry } from '@/files/actions';
import { errorMessage, isDisconnected } from '@/store/data';
import { dropOffline } from '@/offline/offline';
import { keepOnPhone } from '@/offline/offlineSync';
import { getPrefs } from '@/files/prefs';
import { isViewable } from '@/files/viewer';
import type { Client, Drive, Entry } from '@/api/types';
import { countOf } from '@/shared/format';

/**
 * Actions on files in one drive that show a progress ring on the item while they download,
 * and deleting with a confirmation. `reload` refreshes the folder after a delete.
 */
export function useFileActions(client: Client, drive: Drive, reload: () => void) {
  // Download progress per path, 0..1, while a ring shows on the item
  const [progress, setProgress] = useState<Record<string, number>>({});

  // Paths with a download in flight; a ref so callers stay stable while progress ticks.
  const busyPaths = useRef(new Set<string>());
  const withProgress = useCallback(async (entry: Entry, fn: (onProgress: (p: number) => void) => Promise<void>) => {
    if (busyPaths.current.has(entry.path)) return;
    busyPaths.current.add(entry.path);
    setProgress((p) => ({ ...p, [entry.path]: 0 }));
    let lastTick = 0;
    try {
      await fn((value) => {
        const now = Date.now();
        if (now - lastTick < 100 && value < 1) return;
        lastTick = now;
        setProgress((p) => (entry.path in p ? { ...p, [entry.path]: value } : p));
      });
    } finally {
      busyPaths.current.delete(entry.path);
      setProgress(({ [entry.path]: _, ...rest }) => rest);
    }
  }, []);

  /** Photos, videos and audio open in Cloudy's viewer, everything else in another app. */
  const open = useCallback(
    (entry: Entry) => {
      if (isViewable(entry)) router.push({ pathname: '/viewer', params: { driveId: drive.id, path: entry.path } });
      else void withProgress(entry, (p) => openEntry(client, drive, entry, p));
    },
    [client, drive, withProgress],
  );
  const share = (entry: Entry) => withProgress(entry, (p) => shareEntry(client, drive, entry, p));
  const save = (entry: Entry) => withProgress(entry, async (p) => void (await saveEntry(client, drive, entry, p)));

  /** Turns "Keep on this phone" on (a folder: for everything in it) or off (deleting the phone's copies). */
  const setOffline = (entry: Entry, on: boolean) => {
    if (!on) return dropOffline(client, drive, entry);
    keepOnPhone(drive, entry);
    if (isDisconnected()) ToastAndroid.show(`${entry.name} downloads once you're back online`, ToastAndroid.LONG);
  };

  /** Files only: saving a folder needs a zip (#17). One at a time, each with its own ring, then one message. */
  const saveMany = async (entries: Entry[]) => {
    const files = entries.filter((e) => !e.isDir);
    if (!getPrefs().saveFolder && !(await chooseSaveFolder())) return;
    let saved = 0;
    for (const file of files) {
      await withProgress(file, async (p) => {
        if (await saveEntry(client, drive, file, p, true)) saved++;
      });
    }
    if (!saved) return;
    const what = saved === 1 ? files[0].name : countOf(saved, 'file');
    ToastAndroid.show(`Saved ${what} to ${pickedFolderName(getPrefs().saveFolder)}`, ToastAndroid.SHORT);
  };

  /** Asks first, then moves the items to the drive's trash bin. `onConfirm` runs as soon as the user agrees. */
  const confirmDelete = (items: Entry[], onConfirm?: () => void) => {
    const [first] = items;
    const isOne = items.length === 1;
    const kind = first.isDir ? 'folder' : 'file';
    const quoted = `"${first.name}"`;
    Alert.alert(
      isOne ? `Delete ${kind}?` : `Delete ${countOf(items.length, 'item')}?`,
      `${isOne ? quoted : 'They'} will be moved to the trash bin of ${drive.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            onConfirm?.();
            let current = items[0];
            try {
              for (const entry of items) {
                current = entry;
                await client.remove(drive, entry);
              }
            } catch (e) {
              Alert.alert(`Couldn't delete ${current.name}`, errorMessage(e));
            } finally {
              reload();
            }
          },
        },
      ],
    );
  };

  return { progress, open, share, save, saveMany, setOffline, confirmDelete };
}

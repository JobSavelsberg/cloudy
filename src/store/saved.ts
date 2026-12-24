import { Directory, File, Paths } from 'expo-file-system';

import { reviveDates, savedFileName } from './savedFormat';

/**
 * Drive lists and folder listings saved on the phone, so they show at once on the next start and
 * can still be browsed without a connection. Small JSON files, one per listing, in app storage.
 */

const root = new Directory(Paths.document, 'listings');
const fileFor = (key: string) => new File(root, savedFileName(key));

export function writeSaved(key: string, data: unknown) {
  try {
    root.create({ intermediates: true, idempotent: true });
    fileFor(key).writeSync(JSON.stringify({ key, data }));
  } catch {}
}

export function readSaved<T>(key: string): T | undefined {
  try {
    const file = fileFor(key);
    if (!file.exists) return undefined;
    const saved = JSON.parse(file.textSync(), reviveDates) as { key: string; data: T };
    return saved.key === key ? saved.data : undefined; // the name is a hash; the key inside settles it
  } catch {
    return undefined;
  }
}

export function hasSaved(key: string): boolean {
  try {
    return fileFor(key).exists;
  } catch {
    return false;
  }
}

/** On signing out: the next account on this phone must not see these. */
export function clearSaved() {
  try {
    if (root.exists) root.delete();
  } catch {}
}

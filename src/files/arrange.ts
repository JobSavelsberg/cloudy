import type { Entry } from '@/api/types';

export type SortKey = 'name' | 'modified' | 'size';
export type TypeFilter = 'all' | 'folders' | 'images' | 'media' | 'documents';

export type Arrangement = {
  sort: SortKey;
  /** Flips each key's natural order: A–Z, newest first, largest first. */
  reverse: boolean;
  foldersFirst: boolean;
};

const DOCUMENT_MIME =
  /^(text\/|application\/(pdf|rtf|msword|vnd\.ms-|vnd\.openxmlformats-officedocument|vnd\.oasis\.opendocument))/;

export function matchesFilter(entry: Entry, filter: TypeFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'folders':
      return entry.isDir;
    case 'images':
      return !entry.isDir && entry.mime.startsWith('image/');
    case 'media':
      return !entry.isDir && /^(audio|video)\//.test(entry.mime);
    case 'documents':
      return !entry.isDir && DOCUMENT_MIME.test(entry.mime);
  }
}

const byName = (a: Entry, b: Entry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

/** Filters and sorts a folder listing. Ties fall back to name order, so the result is stable. */
export function arrange(
  entries: readonly Entry[],
  { sort, reverse, foldersFirst }: Arrangement,
  filter: TypeFilter = 'all',
): Entry[] {
  const natural = (a: Entry, b: Entry) => {
    // Unknown dates sort as oldest
    if (sort === 'modified') return (b.modified?.getTime() ?? 0) - (a.modified?.getTime() ?? 0);
    if (sort === 'size') return b.size - a.size;
    return byName(a, b);
  };
  return entries
    .filter((e) => matchesFilter(e, filter))
    .sort((a, b) => {
      if (foldersFirst && a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      const order = natural(a, b) * (reverse ? -1 : 1);
      return order || byName(a, b);
    });
}

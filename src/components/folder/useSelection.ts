import { useCallback, useMemo, useState } from 'react';

import type { Entry } from '@/api/types';

/**
 * Items picked in one folder, to act on together. Selected paths belong to the folder they were
 * picked in: elsewhere, and for items that went away, nothing is selected.
 * `entries` is the whole listing; `visibleEntries` is what the filter leaves, which Select all works on.
 */
export function useSelection(path: string, entries: Entry[] | undefined, visibleEntries: Entry[] | undefined) {
  const [selection, setSelection] = useState<{ path: string; items: ReadonlySet<string> }>({
    path: '',
    items: new Set(),
  });
  const selected = useMemo(
    () => (selection.path === path ? (entries ?? []).filter((e) => selection.items.has(e.path)) : []),
    [selection, path, entries],
  );
  const selecting = selected.length > 0;

  const toggle = useCallback(
    (entry: Entry) =>
      setSelection((s) => {
        const items = new Set(s.path === path ? s.items : []);
        if (items.has(entry.path)) items.delete(entry.path);
        else items.add(entry.path);
        return { path, items };
      }),
    [path],
  );
  const clear = () => setSelection({ path: '', items: new Set() });
  const selectAll = () => setSelection({ path, items: new Set((visibleEntries ?? []).map((e) => e.path)) });
  const selectInverse = () => {
    const now = new Set(selected.map((e) => e.path));
    setSelection({ path, items: new Set((visibleEntries ?? []).filter((e) => !now.has(e.path)).map((e) => e.path)) });
  };
  /** For an item: undefined while nothing is selected, so items show their menu button instead of a check. */
  const isSelected = (entry: Entry) => (selecting ? selection.items.has(entry.path) : undefined);

  return { selected, selecting, toggle, clear, selectAll, selectInverse, isSelected };
}

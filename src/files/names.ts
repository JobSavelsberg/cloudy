import { invalidNameReason } from '@/shared/paths';
import type { Entry } from '@/api/types';

/**
 * Checks a new name in a folder: why it can't be used, or null if it can. Names that differ only in
 * capitals count as taken. `current` is the item's own name when renaming, which is always free.
 */
export function newNameValidator(entries: readonly Entry[] | undefined, current?: string) {
  const taken = new Set((entries ?? []).map((e) => e.name.toLowerCase()));
  if (current) taken.delete(current.toLowerCase());
  return (name: string): string | null =>
    invalidNameReason(name) ?? (taken.has(name.toLowerCase()) ? 'That name is already taken' : null);
}

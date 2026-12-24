import { formatSize } from '@/shared/format';
import type { Entry } from '@/api/types';

/** "3 files, 1 folder · 51 MB", for the bar above a selection. */
export function selectionSummary(items: Entry[]): string {
  const files = items.filter((e) => !e.isDir).length;
  const folders = items.length - files;
  const counts = [
    files ? `${files} ${files === 1 ? 'file' : 'files'}` : '',
    folders ? `${folders} ${folders === 1 ? 'folder' : 'folders'}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const size = items.reduce((sum, e) => sum + (e.size || 0), 0);
  return [counts, size ? formatSize(size) : ''].filter(Boolean).join(' · ');
}

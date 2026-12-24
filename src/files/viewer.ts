import { type Arrangement, arrange } from './arrange';
import type { Entry } from '@/api/types';

/** Photos open in Cloudy's own viewer; everything else goes to other apps. */
export const isViewable = (entry: Pick<Entry, 'isDir' | 'mime'>) => !entry.isDir && entry.mime.startsWith('image/');

/** A folder's photos, in the order the folder shows them, to swipe through. */
export function imagesIn(entries: readonly Entry[], arrangement: Arrangement): Entry[] {
  return arrange(entries, arrangement).filter(isViewable);
}

/** Preview size the viewer asks the server for: sharp on a phone screen, also zoomed in a bit. */
export const VIEWER_SIZE = 2048;

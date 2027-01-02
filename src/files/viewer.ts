import { type Arrangement, arrange } from './arrange';
import type { Entry } from '@/api/types';

type Kind = Pick<Entry, 'isDir' | 'mime'>;

const isOfKind = (kind: string) => (entry: Kind) => !entry.isDir && entry.mime.startsWith(`${kind}/`);
export const isImage = isOfKind('image');
export const isVideo = isOfKind('video');
export const isAudio = isOfKind('audio');

/** Photos, videos and audio open in Cloudy's own viewer; everything else goes to other apps. */
export const isViewable = (entry: Kind) => isImage(entry) || isVideo(entry) || isAudio(entry);

/** What of a folder the viewer shows, in the order the folder shows it, to swipe through. */
export function viewableIn(entries: readonly Entry[], arrangement: Arrangement): Entry[] {
  return arrange(entries, arrangement).filter(isViewable);
}

/** Preview size the viewer asks the server for: sharp on a phone screen, also zoomed in a bit. */
export const VIEWER_SIZE = 2048;

import { Directory, File, Paths } from 'expo-file-system';
import type { ShareIntent } from 'expo-share-intent';

import type { LocalFile } from '@/api/types';

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

/**
 * Turns a share intent into files to upload. Shared text or links (with no files)
 * become a small .txt file, so "Share → Cloudy" works from a browser too.
 */
export function filesFromShareIntent(intent: ShareIntent): LocalFile[] {
  if (intent.files?.length) {
    return intent.files.map((f) => ({
      uri: f.path.startsWith('/') ? `file://${f.path}` : f.path,
      name: f.fileName || 'Shared file',
      mime: f.mimeType || 'application/octet-stream',
      size: f.size ?? undefined,
    }));
  }
  const text = intent.text || intent.webUrl;
  if (!text) return [];
  const dir = new Directory(Paths.cache, 'shared');
  dir.create({ intermediates: true, idempotent: true });
  const name = `${intent.webUrl ? 'Link' : 'Note'} ${stamp()}.txt`;
  const file = new File(dir, name);
  file.writeSync(text);
  return [{ uri: file.uri, name, mime: 'text/plain', size: text.length }];
}

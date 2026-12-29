import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let v = bytes / 1000;
  let i = 0;
  // Compare the rounded value, so 999.6 kB becomes "1.0 MB" rather than "1000 kB".
  while (Math.round(v) >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v < 9.95 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(date: Date | null, now = new Date()): string {
  if (!date) return '';
  const diff = (now.getTime() - date.getTime()) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  const today = startOfDay(now);
  const day = startOfDay(date);
  if (day === today) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  if (day === startOfDay(new Date(today - 1))) return 'Yesterday';
  const base = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? base : `${base} ${date.getFullYear()}`;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Full date and time, for details: "Wed 18 Nov 2026, 14:32". */
export function formatDateTime(d: Date | null): string {
  if (!d) return '';
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${time}`;
}

const EXT_ICONS: Record<string, IconName> = {
  pdf: 'file-pdf-box',
  zip: 'folder-zip-outline',
  gz: 'folder-zip-outline',
  tgz: 'folder-zip-outline',
  '7z': 'folder-zip-outline',
  rar: 'folder-zip-outline',
  doc: 'file-word-outline',
  docx: 'file-word-outline',
  odt: 'file-word-outline',
  xls: 'file-excel-outline',
  xlsx: 'file-excel-outline',
  ods: 'file-excel-outline',
  csv: 'file-table-outline',
  ppt: 'file-powerpoint-outline',
  pptx: 'file-powerpoint-outline',
  odp: 'file-powerpoint-outline',
  md: 'language-markdown-outline',
  txt: 'file-document-outline',
  js: 'file-code-outline',
  ts: 'file-code-outline',
  tsx: 'file-code-outline',
  py: 'file-code-outline',
  nix: 'nix',
  json: 'code-json',
  yml: 'file-cog-outline',
  yaml: 'file-cog-outline',
  toml: 'file-cog-outline',
  als: 'music-box-multiple-outline',
  flp: 'music-box-multiple-outline',
  mid: 'piano',
  midi: 'piano',
  apk: 'android',
  stl: 'cube-outline',
  step: 'cube-outline',
  f3d: 'cube-outline',
};

function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

const MEDIA_EXTS: Record<string, string> = {
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  gif: 'image',
  webp: 'image',
  heic: 'image',
  heif: 'image',
  bmp: 'image',
  svg: 'image',
  mp4: 'video',
  mov: 'video',
  mkv: 'video',
  webm: 'video',
  avi: 'video',
  mp3: 'audio',
  wav: 'audio',
  flac: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  aac: 'audio',
};

/** Rough MIME type from the extension, for places where the server doesn't send one (the trash bin). */
export function guessMime(name: string): string {
  const ext = extension(name);
  const kind = MEDIA_EXTS[ext];
  return kind ? `${kind}/${ext}` : '';
}

export function fileColor(name: string, knownMime: string): string | null {
  const mime = knownMime || guessMime(name);
  const ext = extension(name);
  if (ext === 'pdf') return '#EF5350';
  if (ext === 'doc' || ext === 'docx' || ext === 'odt') return '#42A5F5';
  if (ext === 'xls' || ext === 'xlsx' || ext === 'ods' || ext === 'csv') return '#66BB6A';
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') return '#FF7043';
  if (ext === 'zip' || ext === 'gz' || ext === 'tgz' || ext === '7z' || ext === 'rar') return '#A1887F';
  if (ext === 'md' || ext === 'txt') return '#90A4AE';
  if (
    ext === 'js' ||
    ext === 'ts' ||
    ext === 'tsx' ||
    ext === 'jsx' ||
    ext === 'py' ||
    ext === 'nix' ||
    ext === 'json' ||
    ext === 'yml' ||
    ext === 'yaml' ||
    ext === 'toml'
  )
    return '#26A69A';
  if (mime.startsWith('image/')) return '#AB47BC';
  if (mime.startsWith('video/')) return '#EC407A';
  if (mime.startsWith('audio/')) return '#FFA726';
  return null;
}

export function fileIcon(name: string, knownMime: string, isDir: boolean): IconName {
  if (isDir) return 'folder';
  const mime = knownMime || guessMime(name);
  const ext = extension(name);
  if (EXT_ICONS[ext]) return EXT_ICONS[ext];
  if (mime.startsWith('image/')) return 'file-image-outline';
  if (mime.startsWith('video/')) return 'file-video-outline';
  if (mime.startsWith('audio/')) return 'file-music-outline';
  if (mime.startsWith('text/')) return 'file-document-outline';
  return 'file-outline';
}

export function driveIcon(type: string): IconName {
  switch (type) {
    case 'personal':
      return 'folder-account-outline';
    case 'virtual':
      return 'account-multiple-outline';
    default:
      return 'folder-multiple-outline';
  }
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

/** "Cloudy 0.4.0 (400) · a1b2c3d". The release workflow sets all three; a dev build has no commit. */
export function versionLabel(
  version: string | undefined,
  build: number | undefined,
  commit: string | undefined,
): string {
  return `Cloudy ${version ?? '?'} (${build ?? '?'}) · ${commit || 'dev'}`;
}

/** "1 file", "3 files". */
export const countOf = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

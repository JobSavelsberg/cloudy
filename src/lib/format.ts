import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB', 'TB'];
  let v = bytes / 1000;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDate(d: Date | null, now = new Date()): string {
  if (!d) return '';
  const diff = (now.getTime() - d.getTime()) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400 && d.getDate() === now.getDate()) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  if (diff < 2 * 86400) return 'Yesterday';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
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

export function fileIcon(name: string, mime: string, isDir: boolean): IconName {
  if (isDir) return 'folder';
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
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

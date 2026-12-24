import { XMLParser } from 'fast-xml-parser';

import { withoutTrailingSlash } from '@/shared/paths';
import type { Entry, SearchResult, TrashItem } from './types';

export const PROPFIND_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>
    <d:resourcetype/>
    <d:getcontentlength/>
    <d:getlastmodified/>
    <d:getcontenttype/>
    <d:getetag/>
    <oc:fileid/>
    <oc:size/>
    <oc:permissions/>
  </d:prop>
</d:propfind>`;

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: (name) => name === 'response' || name === 'propstat',
});

type Props = Record<string, unknown>;

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Strips scheme and host, decodes every segment and removes the trailing slash. */
function decodedPath(hrefOrUrl: string): string {
  const path = hrefOrUrl.replace(/^[a-z]+:\/\/[^/]+/i, '');
  const decoded = path.split('/').map(safeDecode).join('/');
  return decoded.length > 1 ? withoutTrailingSlash(decoded) : decoded;
}

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

/** Parses RFC 1123 dates ("Tue, 15 Nov 1994 08:12:31 GMT") without relying on Date.parse. */
export function parseHttpDate(s: string): Date | null {
  const m = /(\d{1,2}) (\w{3}) (\d{4}) (\d{2}):(\d{2}):(\d{2})/.exec(s);
  if (!m || MONTHS[m[2]] === undefined) return null;
  return new Date(Date.UTC(+m[3], MONTHS[m[2]], +m[1], +m[4], +m[5], +m[6]));
}

function responses(xml: string): Props[] {
  return parser.parse(xml)?.multistatus?.response ?? [];
}

/** Normalises a drive-relative path: leading slash, no trailing slash (except for the root). */
function cleanPath(path: string): string {
  const p = path.startsWith('/') ? path : '/' + path;
  return p.length > 1 ? withoutTrailingSlash(p) : p;
}

/** The properties the server could answer (status 200). */
function okProp(r: Props): Props {
  const propstats = (r.propstat as Props[] | undefined) ?? [];
  const ok = propstats.find((p) => str(p.status).includes(' 200')) ?? propstats[0];
  return (ok?.prop ?? {}) as Props;
}

function toEntry(r: Props, path: string): Entry {
  const prop = okProp(r);
  const rt = prop.resourcetype;
  const isDir = typeof rt === 'object' && rt !== null && 'collection' in rt;
  return {
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    isDir,
    size: Number(str(isDir ? prop.size : prop.getcontentlength || prop.size)) || 0,
    modified: parseHttpDate(str(prop.getlastmodified)),
    mime: isDir ? 'inode/directory' : str(prop.getcontenttype) || 'application/octet-stream',
    etag: str(prop.getetag).replace(/"/g, ''),
    fileId: str(prop.fileid),
    permissions: str(prop.permissions),
  };
}

/**
 * Parses a PROPFIND multistatus response.
 * @param davRoot WebDAV URL of the drive root, used to turn hrefs into drive-relative paths.
 * @param dir     The listed directory; its own entry is left out of the result.
 */
export function parseListing(xml: string, davRoot: string, dir: string): Entry[] {
  const root = decodedPath(davRoot);
  const entries: Entry[] = [];
  for (const r of responses(xml)) {
    const full = decodedPath(str(r.href));
    const path = cleanPath(full.startsWith(root) ? full.slice(root.length) : full);
    if (path !== dir) entries.push(toEntry(r, path));
  }
  return entries;
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Escapes a value for use inside a quoted KQL phrase ("..."). */
function kqlEscape(s: string): string {
  return s.replace(/[\\"]/g, '\\$&');
}

export function searchRequestBody(query: string): string {
  // KQL first (the pattern is KQL), then XML (it sits in an XML document)
  const escapedQuery = xmlEscape(kqlEscape(query));
  return `<?xml version="1.0" encoding="UTF-8"?>
<oc:search-files xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>
    <oc:fileid/><oc:permissions/>
    <d:getcontentlength/><oc:size/>
    <d:getlastmodified/><d:getetag/>
    <d:getcontenttype/><d:resourcetype/>
    <oc:highlights/>
  </d:prop>
  <oc:search>
    <oc:pattern>(name:"*${escapedQuery}*" OR content:"${escapedQuery}")</oc:pattern>
    <oc:limit>50</oc:limit>
  </oc:search>
</oc:search-files>`;
}

/** Parses a search REPORT multistatus response. Each entry includes the driveId extracted from its href. */
export function parseSearchResults(xml: string): SearchResult[] {
  const prefix = '/dav/spaces/';
  const results: SearchResult[] = [];
  for (const r of responses(xml)) {
    const full = decodedPath(str(r.href));
    if (!full.startsWith(prefix)) continue;
    const rest = full.slice(prefix.length);
    const slash = rest.indexOf('/');
    const driveId = slash >= 0 ? rest.slice(0, slash) : rest;
    const path = cleanPath(slash >= 0 ? rest.slice(slash) : '/');
    const highlights = okProp(r).highlights;
    results.push({
      ...toEntry(r, path),
      driveId,
      ...(typeof highlights === 'string' && highlights.trim() ? { highlights } : {}),
    });
  }
  return results;
}

export const TRASH_PROPFIND_BODY = `<?xml version="1.0" encoding="UTF-8"?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>
    <d:resourcetype/>
    <d:getcontentlength/>
    <oc:size/>
    <oc:trashbin-original-filename/>
    <oc:trashbin-original-location/>
    <oc:trashbin-delete-timestamp/>
    <oc:trashbin-delete-datetime/>
  </d:prop>
</d:propfind>`;

/**
 * Parses a PROPFIND of a trash bin (`/dav/spaces/trash-bin/{driveId}`), newest first.
 * The bin itself is left out: it has no original location.
 */
export function parseTrash(xml: string): TrashItem[] {
  const marker = '/trash-bin/';
  const items: TrashItem[] = [];
  for (const r of responses(xml)) {
    const prop = okProp(r);
    const location = str(prop['trashbin-original-location']);
    if (!location) continue;
    // The href is .../trash-bin/{driveId}/{key}; the key may itself contain slashes.
    const href = decodedPath(str(r.href));
    const afterBin = href.slice(href.indexOf(marker) + marker.length);
    const key = afterBin.slice(afterBin.indexOf('/') + 1);
    const originalPath = cleanPath(location);
    const rt = prop.resourcetype;
    const isDir = typeof rt === 'object' && rt !== null && 'collection' in rt;
    const seconds = Number(str(prop['trashbin-delete-timestamp']));
    items.push({
      key,
      name: str(prop['trashbin-original-filename']) || originalPath.slice(originalPath.lastIndexOf('/') + 1),
      originalPath,
      isDir,
      size: Number(str(isDir ? prop.size : prop.getcontentlength || prop.size)) || 0,
      deleted: seconds > 0 ? new Date(seconds * 1000) : parseHttpDate(str(prop['trashbin-delete-datetime'])),
    });
  }
  return items.sort((a, b) => (b.deleted?.getTime() ?? 0) - (a.deleted?.getTime() ?? 0));
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** The server escapes snippets twice, so some entities (e.g. &#xA;) survive XML parsing. */
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? whole;
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });
}

/** Splits a highlights snippet into plain and matched parts, dropping any other markup. */
export function matchPartsFromHighlights(snippet: string): { text: string; match: boolean }[] {
  const parts: { text: string; match: boolean }[] = [];
  const clean = (t: string) => decodeEntities(t.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ');
  const re = /<mark>([\s\S]*?)<\/mark>/g;
  let last = 0;
  for (let m = re.exec(snippet); m; m = re.exec(snippet)) {
    if (m.index > last) parts.push({ text: clean(snippet.slice(last, m.index)), match: false });
    parts.push({ text: clean(m[1]), match: true });
    last = m.index + m[0].length;
  }
  if (last < snippet.length) parts.push({ text: clean(snippet.slice(last)), match: false });
  return parts.filter((p) => p.text);
}

/** Splits a name into plain and matched parts for each word of the query, case-insensitively. */
export function matchPartsFromName(name: string, query: string): { text: string; match: boolean }[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = name.toLowerCase();
  const hit = new Array<boolean>(name.length).fill(false);
  for (const w of words) {
    for (let i = lower.indexOf(w); i >= 0; i = lower.indexOf(w, i + 1)) hit.fill(true, i, i + w.length);
  }
  const parts: { text: string; match: boolean }[] = [];
  for (let i = 0; i < name.length; i++) {
    const prev = parts[parts.length - 1];
    if (prev && prev.match === hit[i]) prev.text += name[i];
    else parts.push({ text: name[i], match: hit[i] });
  }
  return parts;
}

export function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

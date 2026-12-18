import { XMLParser } from 'fast-xml-parser';

import type { Entry, SearchResult } from './types';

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
  return decoded.length > 1 ? decoded.replace(/\/+$/, '') : decoded;
}

const MONTHS: Record<string, number> = {
  Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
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
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

function toEntry(r: Props, path: string): Entry {
  const propstats = (r.propstat as Props[] | undefined) ?? [];
  const ok = propstats.find((p) => str(p.status).includes(' 200')) ?? propstats[0];
  const prop = (ok?.prop ?? {}) as Props;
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

export function searchBody(query: string): string {
  const q = xmlEscape(query);
  return `<?xml version="1.0" encoding="UTF-8"?>
<oc:search-files xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>
    <oc:fileid/><oc:permissions/>
    <d:getcontentlength/><oc:size/>
    <d:getlastmodified/><d:getetag/>
    <d:getcontenttype/><d:resourcetype/>
  </d:prop>
  <oc:search>
    <oc:pattern>(name:"*${q}*" OR content:"${q}")</oc:pattern>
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
    results.push({ ...toEntry(r, path), driveId });
  }
  return results;
}

export function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

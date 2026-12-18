/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import type { Entry } from './types';
import { highlightParts, nameParts, parseHttpDate, parseListing, parseSearchResults, parseTrash, searchBody, sortEntries } from './webdav';

const ROOT = 'https://cloud.example.com/dav/spaces/abc%24123';

function multistatus(...responses: string[]): string {
  return `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:s="http://sabredav.org/ns">${responses.join('')}</d:multistatus>`;
}

function folder(href: string, size = 4096): string {
  return `<d:response><d:href>${href}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype><d:collection/></d:resourcetype>
    <oc:size>${size}</oc:size><d:getetag>"dir-etag"</d:getetag><oc:fileid>dir-id</oc:fileid>
    <oc:permissions>RDNVCK</oc:permissions><d:getlastmodified>Tue, 15 Nov 1994 08:12:31 GMT</d:getlastmodified>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  <d:propstat><d:prop><d:getcontentlength/><d:getcontenttype/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>
</d:response>`;
}

function file(href: string, size: number, mime = 'text/plain'): string {
  return `<d:response><d:href>${href}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype/><d:getcontentlength>${size}</d:getcontentlength><d:getcontenttype>${mime}</d:getcontenttype>
    <d:getetag>"file-etag"</d:getetag><oc:fileid>file-id</oc:fileid><oc:permissions>RDNVW</oc:permissions>
    <d:getlastmodified>Wed, 01 Jan 2025 12:00:00 GMT</d:getlastmodified>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
</d:response>`;
}

describe('parseHttpDate', () => {
  test('parses RFC 1123 dates as UTC', () => {
    assert.equal(parseHttpDate('Tue, 15 Nov 1994 08:12:31 GMT')?.toISOString(), '1994-11-15T08:12:31.000Z');
  });
  test('returns null for garbage', () => {
    assert.equal(parseHttpDate(''), null);
    assert.equal(parseHttpDate('15 Foo 1994 08:12:31'), null);
  });
});

describe('parseListing', () => {
  const xml = multistatus(
    folder('/dav/spaces/abc%24123/Music/'),
    folder('/dav/spaces/abc%24123/Music/My%20Stems/', 1234),
    file('/dav/spaces/abc%24123/Music/caf%C3%A9.txt', 42),
  );
  const entries = parseListing(xml, ROOT, '/Music');

  test('leaves out the listed folder itself', () => {
    assert.deepEqual(
      entries.map((e) => e.path),
      ['/Music/My Stems', '/Music/café.txt'],
    );
  });

  test('reads folders, using oc:size for their size', () => {
    const dir = entries[0];
    assert.equal(dir.name, 'My Stems');
    assert.equal(dir.isDir, true);
    assert.equal(dir.size, 1234);
    assert.equal(dir.mime, 'inode/directory');
    assert.equal(dir.etag, 'dir-etag');
    assert.equal(dir.permissions, 'RDNVCK');
  });

  test('reads files', () => {
    const f = entries[1];
    assert.equal(f.name, 'café.txt');
    assert.equal(f.isDir, false);
    assert.equal(f.size, 42);
    assert.equal(f.mime, 'text/plain');
    assert.equal(f.fileId, 'file-id');
    assert.equal(f.modified?.toISOString(), '2025-01-01T12:00:00.000Z');
  });

  test('lists the drive root', () => {
    const root = parseListing(multistatus(folder('/dav/spaces/abc%24123/'), file('/dav/spaces/abc%24123/a.txt', 1)), ROOT, '/');
    assert.deepEqual(
      root.map((e) => e.path),
      ['/a.txt'],
    );
  });

  test('accepts absolute hrefs', () => {
    const abs = parseListing(multistatus(file(`${ROOT}/a.txt`, 1)), ROOT, '/');
    assert.equal(abs[0].path, '/a.txt');
  });

  test('defaults unknown file types to octet-stream', () => {
    const [f] = parseListing(multistatus(file('/dav/spaces/abc%24123/x', 1, '')), ROOT, '/');
    assert.equal(f.mime, 'application/octet-stream');
  });

  test('handles an empty multistatus', () => {
    assert.deepEqual(parseListing(multistatus(), ROOT, '/'), []);
  });
});

describe('parseSearchResults', () => {
  const xml = multistatus(
    file('/dav/spaces/abc%24123/Docs/report.pdf', 10, 'application/pdf'),
    folder('/dav/spaces/def%24456/Projects/'),
    file('/remote.php/dav/files/x', 1),
  );
  const results = parseSearchResults(xml);

  test('splits the drive id from the path', () => {
    assert.deepEqual(
      results.map((r) => [r.driveId, r.path, r.isDir]),
      [
        ['abc$123', '/Docs/report.pdf', false],
        ['def$456', '/Projects', true],
      ],
    );
  });
});

describe('searchBody', () => {
  test('escapes XML in the query', () => {
    const body = searchBody('a<b & c');
    assert.match(body, /name:"\*a&lt;b &amp; c\*"/);
    assert.doesNotMatch(body, /a<b/);
  });

  test('escapes quotes and backslashes so they stay inside the KQL phrase', () => {
    const body = searchBody('my "draft" \\ v2');
    // XML-decoded this is: name:"*my \"draft\" \\ v2*"
    assert.match(body, /name:"\*my \\&quot;draft\\&quot; \\\\ v2\*"/);
    assert.match(body, /content:"my \\&quot;draft\\&quot; \\\\ v2"/);
  });
});

describe('sortEntries', () => {
  const e = (name: string, isDir = false) => ({ name, isDir }) as Entry;
  test('puts folders first, then sorts naturally and case-insensitively', () => {
    const sorted = sortEntries([e('b10.txt'), e('B2.txt'), e('zeta', true), e('a.txt'), e('Alpha', true)]);
    assert.deepEqual(
      sorted.map((x) => x.name),
      ['Alpha', 'zeta', 'a.txt', 'B2.txt', 'b10.txt'],
    );
  });
  test('does not mutate its input', () => {
    const input = [e('b'), e('a')];
    sortEntries(input);
    assert.deepEqual(
      input.map((x) => x.name),
      ['b', 'a'],
    );
  });
});

describe('parseTrash', () => {
  const BIN = '/dav/spaces/trash-bin/abc%24123';
  const item = (key: string, props: string, collection = false) => `<d:response><d:href>${BIN}/${key}${collection ? '/' : ''}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype>${collection ? '<d:collection/>' : ''}</d:resourcetype>${props}
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
</d:response>`;
  const xml = multistatus(
    `<d:response><d:href>${BIN}/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`,
    item(
      'f1',
      `<d:getcontentlength>1234</d:getcontentlength>
      <oc:trashbin-original-filename>report.pdf</oc:trashbin-original-filename>
      <oc:trashbin-original-location>Documents/report.pdf</oc:trashbin-original-location>
      <oc:trashbin-delete-timestamp>1735732800</oc:trashbin-delete-timestamp>`,
    ),
    item(
      'd%20two',
      `<oc:size>99</oc:size>
      <oc:trashbin-original-filename>My folder</oc:trashbin-original-filename>
      <oc:trashbin-original-location>My%20folder</oc:trashbin-original-location>
      <oc:trashbin-delete-datetime>Thu, 02 Jan 2025 12:00:00 +0000</oc:trashbin-delete-datetime>`,
      true,
    ),
  );

  test('skips the bin itself and returns items newest first', () => {
    assert.deepEqual(
      parseTrash(xml).map((t) => t.key),
      ['d two', 'f1'],
    );
  });

  test('reads names, locations, sizes and dates', () => {
    const [folder, file] = parseTrash(xml);
    assert.deepEqual(file, {
      key: 'f1',
      name: 'report.pdf',
      originalPath: '/Documents/report.pdf',
      isDir: false,
      size: 1234,
      deleted: new Date('2025-01-01T12:00:00Z'),
    });
    assert.equal(folder.isDir, true);
    assert.equal(folder.size, 99);
    assert.equal(folder.deleted?.toISOString(), '2025-01-02T12:00:00.000Z');
  });

  test('falls back to the location for the name', () => {
    const [t] = parseTrash(multistatus(item('k', '<oc:trashbin-original-location>a/b.txt</oc:trashbin-original-location>')));
    assert.equal(t.name, 'b.txt');
    assert.equal(t.deleted, null);
  });
});

describe('highlightParts', () => {
  test('splits marked matches from the rest', () => {
    assert.deepEqual(highlightParts('the <mark>invoice</mark> for March'), [
      { text: 'the ', match: false },
      { text: 'invoice', match: true },
      { text: ' for March', match: false },
    ]);
  });
  test('decodes entities left over from double escaping', () => {
    assert.deepEqual(highlightParts('Netherlands&#xA;Tel&#10;&amp; <mark>Invoice</mark>'), [
      { text: 'Netherlands Tel & ', match: false },
      { text: 'Invoice', match: true },
    ]);
  });
  test('collapses whitespace and drops other tags', () => {
    assert.deepEqual(highlightParts('a\n\n <b>b</b> <mark>c</mark>'), [
      { text: 'a b ', match: false },
      { text: 'c', match: true },
    ]);
  });
});

describe('nameParts', () => {
  test('marks each query word, case-insensitively', () => {
    assert.deepEqual(nameParts('Maxin Invoice 2025.pdf', 'invoice max'), [
      { text: 'Max', match: true },
      { text: 'in ', match: false },
      { text: 'Invoice', match: true },
      { text: ' 2025.pdf', match: false },
    ]);
  });
  test('returns the whole name when nothing matches', () => {
    assert.deepEqual(nameParts('notes.txt', 'tax'), [{ text: 'notes.txt', match: false }]);
  });
});

describe('parseSearchResults highlights', () => {
  test('reads the escaped snippet, and leaves it out when empty', () => {
    const hit = (href: string, h: string) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>
      <d:resourcetype/><oc:highlights>${h}</oc:highlights></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
    const [a, b] = parseSearchResults(multistatus(hit('/dav/spaces/x/a.pdf', 'the &lt;mark&gt;tax&lt;/mark&gt; form'), hit('/dav/spaces/x/b.pdf', '')));
    assert.equal(a.highlights, 'the <mark>tax</mark> form');
    assert.equal('highlights' in b, false);
  });
});

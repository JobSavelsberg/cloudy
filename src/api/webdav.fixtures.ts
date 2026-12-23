/** WebDAV answers as OpenCloud sends them, for tests. */

export const ROOT = 'https://cloud.example.com/dav/spaces/abc%24123';

export function multistatus(...responses: string[]): string {
  return `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:s="http://sabredav.org/ns">${responses.join('')}</d:multistatus>`;
}

export function folder(href: string, size = 4096): string {
  return `<d:response><d:href>${href}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype><d:collection/></d:resourcetype>
    <oc:size>${size}</oc:size><d:getetag>"dir-etag"</d:getetag><oc:fileid>dir-id</oc:fileid>
    <oc:permissions>RDNVCK</oc:permissions><d:getlastmodified>Tue, 15 Nov 1994 08:12:31 GMT</d:getlastmodified>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  <d:propstat><d:prop><d:getcontentlength/><d:getcontenttype/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat>
</d:response>`;
}

export function file(href: string, size: number, mime = 'text/plain'): string {
  return `<d:response><d:href>${href}</d:href>
  <d:propstat><d:prop>
    <d:resourcetype/><d:getcontentlength>${size}</d:getcontentlength><d:getcontenttype>${mime}</d:getcontenttype>
    <d:getetag>"file-etag"</d:getetag><oc:fileid>file-id</oc:fileid><oc:permissions>RDNVW</oc:permissions>
    <d:getlastmodified>Wed, 01 Jan 2025 12:00:00 GMT</d:getlastmodified>
  </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
</d:response>`;
}

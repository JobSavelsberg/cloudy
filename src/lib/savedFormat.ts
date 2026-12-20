/** A file name for a saved listing's key: FNV-1a hashes, since keys hold URLs and paths of any length. */
export function savedName(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x811c9dc5) >>> 0;
  }
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}.json`;
}

/** JSON.parse reviver that turns saved dates (Entry.modified, TrashItem.deleted) back into Dates. */
export function reviveDates(key: string, value: unknown): unknown {
  return (key === 'modified' || key === 'deleted') && typeof value === 'string' ? new Date(value) : value;
}

/** Whether a failed request failed for lack of a connection, rather than an answer from the server. */
export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && /network request failed|unable to resolve host|failed to connect|timed? ?out/i.test(e.message));
}

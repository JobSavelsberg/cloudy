/** Helpers for drive-relative paths like "/Music/Stems". */

export function joinPath(dir: string, name: string): string {
  return (dir === '/' ? '' : dir) + '/' + name;
}

export function parentPath(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** What to call a folder on screen: the top folder goes by the name of its space. */
export function folderName(drive: { name: string }, path: string): string {
  return path === '/' ? drive.name : baseName(path);
}

export function withoutTrailingSlash(path: string): string {
  let end = path.length;
  while (path[end - 1] === '/') end--;
  return path.slice(0, end);
}

/** Percent-encodes every segment of a path, keeping the slashes. */
export function encodePath(path: string): string {
  return path
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
}

/** Returns "name", "name (1).ext", "name (2).ext", ... whichever is not taken yet. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const set = new Set(Array.from(taken, (n) => n.toLowerCase()));
  if (!set.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 1; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!set.has(candidate.toLowerCase())) return candidate;
  }
}

/** True if `path` is `folder` itself or somewhere inside it. */
export function isWithin(path: string, folder: string): boolean {
  return folder === '/' || path === folder || path.startsWith(folder + '/');
}

/** Characters OpenCloud does not allow in names. */
export function invalidNameReason(name: string): string | null {
  const n = name.trim();
  if (!n) return 'Name cannot be empty';
  if (n === '.' || n === '..') return 'That name is reserved';
  if (/[/\\]/.test(n)) return 'Name cannot contain / or \\';
  return null;
}

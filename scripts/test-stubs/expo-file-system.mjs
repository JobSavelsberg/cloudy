// An in-memory stand-in for expo-file-system's File, Directory and Paths, for unit tests in Node
// (see scripts/test-hooks.mjs). Only what the app's tested modules use.
const files = new Map();
const dirs = new Set();
const uriOf = (parent, names) =>
  names.reduce((uri, name) => `${uri.replace(/\/+$/, '')}/${name}`, typeof parent === 'string' ? parent : parent.uri);

/** When each file was written; a test can set it. */
export const modificationTimes = new Map();

export class Directory {
  constructor(parent, ...names) {
    this.uri = uriOf(parent, names);
  }
  get parentDirectory() {
    return new Directory(this.uri.slice(0, this.uri.lastIndexOf('/')));
  }
  get exists() {
    if ([...files.keys()].some((uri) => uri.startsWith(`${this.uri}/`))) return true;
    return dirs.has(this.uri);
  }
  create() {
    dirs.add(this.uri);
  }
  delete() {
    const inside = (uri) => uri === this.uri || uri.startsWith(`${this.uri}/`);
    for (const uri of [...files.keys()]) if (inside(uri)) files.delete(uri);
    for (const uri of [...dirs]) if (inside(uri)) dirs.delete(uri);
  }
  get name() {
    return this.uri.split('/').pop();
  }
  /** What is directly inside; folders made on the way to a file count too, as on a real disk. */
  list() {
    const prefix = `${this.uri}/`;
    const items = new Map();
    for (const uri of [...dirs, ...files.keys()]) {
      if (!uri.startsWith(prefix)) continue;
      const child = prefix + uri.slice(prefix.length).split('/')[0];
      items.set(child, files.has(child) ? new File(child) : new Directory(child));
    }
    return [...items.values()];
  }
}

export class File {
  constructor(parent, ...names) {
    this.uri = uriOf(parent, names);
  }
  get exists() {
    return files.has(this.uri);
  }
  get size() {
    return files.get(this.uri)?.length ?? 0;
  }
  writeSync(content) {
    files.set(this.uri, String(content));
  }
  info() {
    return { exists: this.exists, size: this.size, modificationTime: modificationTimes.get(this.uri) };
  }
  /** Downloads through the test's fetch. */
  static createDownloadTask(url, target, { headers }) {
    return {
      async downloadAsync() {
        const res = await fetch(url, { headers });
        target.writeSync(await res.text());
        modificationTimes.set(target.uri, Date.now());
        return target;
      },
    };
  }
  /** Reads parts; contents are plain ASCII here, so a character is a byte. */
  open() {
    const { uri } = this;
    return {
      offset: 0,
      async readBytes(length) {
        const part = files.get(uri).slice(this.offset, this.offset + length);
        this.offset += part.length;
        return new TextEncoder().encode(part);
      },
      close() {},
    };
  }
  /** Uploads through the test's fetch. */
  async upload(url, { httpMethod, headers }) {
    const res = await fetch(url, { method: httpMethod, headers, body: files.get(this.uri) });
    return { status: res.status, body: await res.text() };
  }
  async copy(to) {
    files.set(to.uri, files.get(this.uri));
  }
  textSync() {
    if (!files.has(this.uri)) throw new Error(`No such file: ${this.uri}`);
    return files.get(this.uri);
  }
  delete() {
    files.delete(this.uri);
  }
}

export const FileMode = { ReadWrite: 'rw', ReadOnly: 'r' };
export const Paths = {
  document: new Directory('file:///document'),
  cache: new Directory('file:///cache'),
  availableDiskSpace: 1e12,
};

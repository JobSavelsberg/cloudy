// An in-memory stand-in for expo-file-system's File, Directory and Paths, for unit tests in Node
// (see scripts/test-hooks.mjs). Only what the app's tested modules use.
const files = new Map();
const dirs = new Set();
const uriOf = (parent, names) =>
  names.reduce((uri, name) => `${uri.replace(/\/+$/, '')}/${name}`, typeof parent === 'string' ? parent : parent.uri);

export class Directory {
  constructor(parent, ...names) {
    this.uri = uriOf(parent, names);
  }
  get exists() {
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
  list() {
    return [];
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
  textSync() {
    if (!files.has(this.uri)) throw new Error(`No such file: ${this.uri}`);
    return files.get(this.uri);
  }
  delete() {
    files.delete(this.uri);
  }
}

export const Paths = { document: new Directory('file:///document'), cache: new Directory('file:///cache') };

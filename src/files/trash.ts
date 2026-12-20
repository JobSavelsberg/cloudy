import { joinPath, parentPath, uniqueName } from '@/shared/paths';
import { type Client, type Drive, HttpError, type TrashItem } from '@/api/types';

/**
 * Puts a trashed item back where it was. Recreates its folder if that was deleted too,
 * and picks a new name if something else has taken its place. Returns where it ended up.
 */
export async function restoreItem(client: Client, drive: Drive, item: TrashItem): Promise<string> {
  const dir = parentPath(item.originalPath);
  let taken: string[] = [];
  try {
    taken = (await client.list(drive, dir)).map((e) => e.name);
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 404)) throw e;
    await makeFolders(client, drive, dir);
  }
  const dest = joinPath(dir, uniqueName(item.name, taken));
  await client.restore(drive, item, dest);
  return dest;
}

/** Creates `dir` and any missing folders above it. */
async function makeFolders(client: Client, drive: Drive, dir: string) {
  let path = '/';
  for (const part of dir.split('/').filter(Boolean)) {
    path = joinPath(path, part);
    try {
      await client.mkdir(drive, path);
    } catch (e) {
      // 405: it already exists.
      if (!(e instanceof HttpError && e.status === 405)) throw e;
    }
  }
}

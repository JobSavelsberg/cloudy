import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';

import { errorMessage, notifyChanged } from '@/store/data';
import { uniqueName } from '@/shared/paths';
import { type Client, type Drive, HttpError, type LocalFile } from '@/api/types';

export type UploadItem = {
  id: number;
  name: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
};

type Job = { item: UploadItem; client: Client; drive: Drive; dir: string; file: LocalFile };

type UploadsValue = {
  items: UploadItem[];
  /** Queues files for upload into `dir`. Names that already exist get a " (1)" suffix. */
  enqueue(client: Client, drive: Drive, dir: string, files: LocalFile[]): void;
  /** Removes finished and failed items from the list. */
  clear(): void;
};

const UploadsContext = createContext<UploadsValue | null>(null);

export function useUploads(): UploadsValue {
  const ctx = useContext(UploadsContext);
  if (!ctx) throw new Error('useUploads must be used inside <UploadsProvider>');
  return ctx;
}

let nextId = 1;

export function UploadsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const queue = useRef<Job[]>([]);
  const running = useRef(false);
  const current = useRef<Job | null>(null);

  const update = useCallback((id: number, patch: Partial<UploadItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      let job: Job | undefined;
      while ((job = queue.current.shift())) {
        current.current = job;
        const { item, client, drive, dir, file } = job;
        update(item.id, { status: 'uploading', progress: 0 });
        let lastTick = 0;
        const onProgress = (p: number) => {
          const now = Date.now();
          if (now - lastTick > 150 || p === 1) {
            lastTick = now;
            update(item.id, { progress: p });
          }
        };
        try {
          let target = file;
          for (let attempt = 1; ; attempt++) {
            try {
              await client.upload(drive, dir, target, onProgress);
              break;
            } catch (e) {
              // The name was taken while this file waited or uploaded: pick a free one again
              if (!(e instanceof HttpError && e.status === 412) || attempt >= 3) throw e;
              const taken = (await client.list(drive, dir)).map((entry) => entry.name);
              target = { ...target, name: uniqueName(target.name, taken) };
              update(item.id, { name: target.name, progress: 0 });
            }
          }
          update(item.id, { status: 'done', progress: 1 });
        } catch (e) {
          update(item.id, { status: 'error', error: errorMessage(e) });
        }
        if (!queue.current.some((j) => j.drive.id === drive.id && j.dir === dir)) {
          notifyChanged(client, drive, dir);
        }
      }
    } finally {
      current.current = null;
      running.current = false;
    }
  }, [update]);

  const enqueue = useCallback(
    (client: Client, drive: Drive, dir: string, files: LocalFile[]) => {
      if (!files.length) return;
      (async () => {
        // Taken before listing: anything still pending now is either in this set or on the server by then.
        const taken = new Set<string>();
        for (const j of [current.current, ...queue.current]) {
          if (j && j.drive.id === drive.id && j.dir === dir) taken.add(j.file.name);
        }
        try {
          for (const e of await client.list(drive, dir)) taken.add(e.name);
        } catch {
          // If listing fails the upload will report the real problem.
        }
        const jobs = files.map<Job>((f) => {
          const name = uniqueName(f.name, taken);
          taken.add(name);
          return {
            item: { id: nextId++, name, progress: 0, status: 'queued' },
            client,
            drive,
            dir,
            file: { ...f, name },
          };
        });
        setItems((prev) => [...prev.filter((i) => i.status !== 'done'), ...jobs.map((j) => j.item)]);
        queue.current.push(...jobs);
        pump();
      })();
    },
    [pump],
  );

  const clear = useCallback(() => {
    setItems((prev) => prev.filter((i) => i.status === 'queued' || i.status === 'uploading'));
  }, []);

  const value = useMemo(() => ({ items, enqueue, clear }), [items, enqueue, clear]);
  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}

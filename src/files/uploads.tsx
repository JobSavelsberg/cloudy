import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { type UploadItem, UploadQueue } from './uploadQueue';
import { uploadStore } from './uploadStore';
import type { Client, Drive, LocalFile } from '@/api/types';

type UploadsValue = {
  items: UploadItem[];
  /** Queues files for upload into `dir`. Names that already exist get a " (1)" suffix. */
  enqueue(drive: Drive, dir: string, files: LocalFile[]): void;
  /** Tries the failed ones again. */
  retry(): void;
  /** Removes finished and failed items from the list. */
  clear(): void;
  /** Gives up everything that isn't uploaded yet. */
  cancel(): void;
};

const UploadsContext = createContext<UploadsValue | null>(null);

export function useUploads(): UploadsValue {
  const ctx = useContext(UploadsContext);
  if (!ctx) throw new Error('useUploads must be used inside <UploadsProvider>');
  return ctx;
}

/** The uploads of the signed-in client. They go on where they were at the last sign-in or start. */
export function UploadsProvider({ client, children }: { client: Client | null; children: ReactNode }) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const queue = useRef<UploadQueue | null>(null);

  useEffect(() => {
    if (!client) return;
    const own = new UploadQueue(client, uploadStore, setItems);
    queue.current = own;
    own.start();
    return () => {
      own.stop();
      queue.current = null;
      setItems([]);
    };
  }, [client]);

  const enqueue = useCallback<UploadsValue['enqueue']>((...args) => void queue.current?.enqueue(...args), []);
  const retry = useCallback(() => void queue.current?.retry(), []);
  const clear = useCallback(() => queue.current?.clear(), []);
  const cancel = useCallback(() => queue.current?.cancel(), []);
  const value = useMemo(() => ({ items, enqueue, retry, clear, cancel }), [items, enqueue, retry, clear, cancel]);
  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}

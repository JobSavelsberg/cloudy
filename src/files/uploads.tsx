import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

import { type UploadItem, UploadQueue } from './uploadQueue';
import type { Client, Drive, LocalFile } from '@/api/types';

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

export function UploadsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [queue] = useState(() => new UploadQueue(setItems));
  const value = useMemo<UploadsValue>(
    () => ({
      items,
      enqueue: (client, drive, dir, files) => void queue.enqueue(client, drive, dir, files),
      clear: () => queue.clear(),
    }),
    [items, queue],
  );
  return <UploadsContext.Provider value={value}>{children}</UploadsContext.Provider>;
}

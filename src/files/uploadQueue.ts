/**
 * Uploads files one at a time, in the order they were added. Kept outside React, so it can be
 * tested and doesn't depend on a screen; UploadsProvider shows its items.
 */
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

/** Progress is shown at most this often; every update redraws the upload bar. */
const PROGRESS_INTERVAL_MS = 150;

/** How often a file is sent before giving up on finding a free name. */
const MAX_NAME_ATTEMPTS = 3;

const isNameTaken = (e: unknown) => e instanceof HttpError && e.status === 412;

let nextId = 1;

export class UploadQueue {
  private items: UploadItem[] = [];
  private waiting: Job[] = [];
  private current: Job | null = null;
  private onChange: (items: UploadItem[]) => void;

  constructor(onChange: (items: UploadItem[]) => void) {
    this.onChange = onChange;
  }

  /** Queues files for upload into `dir`. Names that already exist get a " (1)" suffix. */
  async enqueue(client: Client, drive: Drive, dir: string, files: LocalFile[]): Promise<void> {
    if (!files.length) return;
    const takenNames = await this.takenNames(client, drive, dir);
    const jobs = files.map<Job>((file) => {
      const name = uniqueName(file.name, takenNames);
      takenNames.add(name);
      const item: UploadItem = { id: nextId++, name, progress: 0, status: 'queued' };
      return { item, client, drive, dir, file: { ...file, name } };
    });
    this.setItems([...this.items.filter((i) => i.status !== 'done'), ...jobs.map((job) => job.item)]);
    this.waiting.push(...jobs);
    await this.run();
  }

  /** Removes finished and failed items from the list. */
  clear() {
    this.setItems(this.items.filter((i) => i.status === 'queued' || i.status === 'uploading'));
  }

  private setItems(items: UploadItem[]) {
    this.items = items;
    this.onChange(items);
  }

  private update(id: number, patch: Partial<UploadItem>) {
    this.setItems(this.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  /** Names in `dir` on the server, and of uploads still on their way there. */
  private async takenNames(client: Client, drive: Drive, dir: string): Promise<Set<string>> {
    // Pending ones before listing: anything still pending now is either in this set or on the server by then
    const pending = [this.current, ...this.waiting].filter((job) => job?.drive.id === drive.id && job.dir === dir);
    // If listing fails the upload will report the real problem
    const listed = await client.list(drive, dir).catch(() => []);
    return new Set([...pending.map((job) => job!.file.name), ...listed.map((entry) => entry.name)]);
  }

  private async run() {
    if (this.current) return;
    while ((this.current = this.waiting.shift() ?? null)) {
      const { client, drive, dir } = this.current;
      await this.upload(this.current);
      const moreForThisFolder = this.waiting.some((job) => job.drive.id === drive.id && job.dir === dir);
      if (!moreForThisFolder) notifyChanged(client, drive, dir);
    }
  }

  /** Uploads one file; a failure ends up in its item, and the queue goes on. */
  private async upload(job: Job) {
    const { id } = job.item;
    this.update(id, { status: 'uploading', progress: 0 });
    try {
      await this.sendUnderFreeName(job);
      this.update(id, { status: 'done', progress: 1 });
    } catch (e) {
      this.update(id, { status: 'error', error: errorMessage(e) });
    }
  }

  private async sendUnderFreeName({ item, client, drive, dir, file }: Job) {
    const onProgress = this.progressOf(item.id);
    let target = file;
    for (let attempt = 1; ; attempt++) {
      try {
        return await client.upload(drive, dir, target, onProgress);
      } catch (e) {
        if (!isNameTaken(e) || attempt >= MAX_NAME_ATTEMPTS) throw e;
        // The name was taken while this file waited or uploaded: pick a free one again
        const taken = (await client.list(drive, dir)).map((entry) => entry.name);
        target = { ...file, name: uniqueName(file.name, taken) };
        this.update(item.id, { name: target.name, progress: 0 });
      }
    }
  }

  private progressOf(id: number) {
    let lastShown = 0;
    return (progress: number) => {
      const now = Date.now();
      if (now - lastShown <= PROGRESS_INTERVAL_MS && progress !== 1) return;
      lastShown = now;
      this.update(id, { progress });
    };
  }
}

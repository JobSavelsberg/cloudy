/**
 * Uploads files one at a time, in the order they were added. What has to be uploaded is saved first
 * (uploadStore.ts), so uploads go on after a lost connection or a restart; big files where they
 * stopped. Kept outside React, so it can be tested and doesn't depend on a screen.
 */
import type { SavedUpload, UploadStore } from './uploadStore';
import { isNetworkError } from '@/shared/network';
import { uniqueName } from '@/shared/paths';
import { checkConnection, errorMessage, isDisconnected, notifyChanged, onConnectionChange } from '@/store/data';
import { transfer } from '@/store/transfer';
import { type Client, type Drive, HttpError, type LocalFile } from '@/api/types';

export type UploadItem = {
  id: string;
  name: string;
  progress: number;
  /** Waiting: started, but it can't go on until there is a connection. */
  status: 'queued' | 'uploading' | 'waiting' | 'done' | 'error';
  error?: string;
};

/** Progress is shown at most this often; every update redraws the upload bar. */
const PROGRESS_INTERVAL_MS = 150;

/** How often a file is sent before giving up on finding a free name. */
const MAX_NAME_ATTEMPTS = 3;

/** How long to wait before trying again while there is a connection; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 5 * 60_000];

const isNameTaken = (e: unknown) => e instanceof HttpError && e.status === 412;

export class UploadQueue {
  private client: Client;
  private store: UploadStore;
  private onChange: (items: UploadItem[]) => void;
  private retryDelays: number[];

  private items: UploadItem[] = [];
  /** Still to do, in order; the first one is being uploaded while the queue runs. */
  private jobs: SavedUpload[] = [];
  private failed: SavedUpload[] = [];
  private isRunning = false;
  private isStopped = false;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopListening: (() => void) | undefined;
  private aborter = new AbortController();

  constructor(
    client: Client,
    store: UploadStore,
    onChange: (items: UploadItem[]) => void,
    retryDelays = RETRY_DELAYS_MS,
  ) {
    this.client = client;
    this.store = store;
    this.onChange = onChange;
    this.retryDelays = retryDelays;
  }

  /** Goes on with what was left from before. */
  start() {
    this.jobs = this.store.load(this.client.server);
    this.setItems(this.jobs.map((job) => ({ id: job.id, name: job.file.name, progress: 0, status: 'queued' })));
    this.stopListening = onConnectionChange(() => void this.run());
    void this.run();
  }

  /** Stops without giving anything up: the next start goes on. */
  stop() {
    this.isStopped = true;
    this.stopListening?.();
    clearTimeout(this.timer);
    this.aborter.abort();
  }

  /** Queues files for upload into `dir`. Names that already exist get a " (1)" suffix. */
  async enqueue(drive: Drive, dir: string, files: LocalFile[]): Promise<void> {
    if (!files.length) return;
    const takenNames = await this.takenNames(drive, dir);
    const added = files.map<SavedUpload>((file) => {
      const name = uniqueName(file.name, takenNames);
      takenNames.add(name);
      return { id: this.store.newId(), server: this.client.server, drive, dir, file: { ...file, name }, url: null };
    });
    this.jobs.push(...added);
    this.save();
    this.setItems([
      ...this.items.filter((i) => i.status !== 'done'),
      ...added.map<UploadItem>((job) => ({ id: job.id, name: job.file.name, progress: 0, status: 'queued' })),
    ]);
    await this.run();
  }

  /** Tries the failed ones again. */
  async retry(): Promise<void> {
    const again = this.failed;
    this.failed = [];
    this.jobs.push(...again);
    this.save();
    for (const job of again) this.update(job.id, { status: 'queued', error: undefined });
    await this.run();
  }

  /** Removes finished and failed items from the list. */
  clear() {
    this.failed.forEach((job) => this.store.release(job));
    this.failed = [];
    this.save();
    this.setItems(this.items.filter((i) => i.status !== 'done' && i.status !== 'error'));
  }

  /** Gives up everything that isn't uploaded yet. */
  cancel() {
    const dropped = [...this.jobs, ...this.failed];
    this.jobs = [];
    this.failed = [];
    this.save();
    this.aborter.abort();
    this.aborter = new AbortController();
    dropped.forEach((job) => this.store.release(job));
    this.setItems([]);
  }

  private save() {
    if (this.isStopped) return; // the list is the next queue's now
    // Failed ones too: they are tried again at the next start
    this.store.save(this.client.server, [...this.jobs, ...this.failed]);
  }

  private setItems(items: UploadItem[]) {
    this.items = items;
    if (!this.isStopped) this.onChange(items);
  }

  private update(id: string, patch: Partial<UploadItem>) {
    this.setItems(this.items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  /** Names in `dir` on the server, and of uploads still on their way there. */
  private async takenNames(drive: Drive, dir: string): Promise<Set<string>> {
    // Pending ones before listing: anything still pending now is either in this set or on the server by then
    const pending = this.jobs.filter((job) => job.drive.id === drive.id && job.dir === dir);
    // If listing fails the upload will report the real problem
    const listed = await this.client.list(drive, dir).catch(() => []);
    return new Set([...pending.map((job) => job.file.name), ...listed.map((entry) => entry.name)]);
  }

  private async run() {
    if (this.isRunning || this.isStopped) return;
    if (isDisconnected()) return this.showWaiting(); // goes on once back online
    clearTimeout(this.timer);
    this.isRunning = true;
    try {
      while (this.jobs.length && !this.isStopped) if (!(await this.runFirst())) break;
    } finally {
      this.isRunning = false;
    }
  }

  /** Uploads the first job, and takes it off the list. False if there is no connection for it. */
  private async runFirst(): Promise<boolean> {
    const [job] = this.jobs;
    let isSent = false;
    this.update(job.id, { status: 'uploading' });
    try {
      await this.sendUnderFreeName(job);
      isSent = true;
      this.update(job.id, { status: 'done', progress: 1 });
    } catch (e) {
      if (!this.jobs.includes(job)) return true; // cancelled
      if (this.isStopped) return false;
      if (isNetworkError(e)) {
        this.showWaiting();
        this.tryAgainLater();
        return false;
      }
      this.failed.push(job);
      this.update(job.id, { status: 'error', error: errorMessage(e) });
    }
    this.retries = 0;
    this.jobs = this.jobs.filter((j) => j !== job);
    this.save();
    const moreForThisFolder = this.jobs.some((j) => j.drive.id === job.drive.id && j.dir === job.dir);
    if (!moreForThisFolder) notifyChanged(this.client, job.drive, job.dir);
    if (isSent) {
      // Only now it is off the saved list: if the app ends meanwhile, it isn't uploaded again
      await this.client.keepUploaded(job.drive, job.dir, job.file);
      this.store.release(job);
    }
    return true;
  }

  private showWaiting() {
    const [first] = this.jobs;
    if (first) this.update(first.id, { status: 'waiting' });
  }

  private tryAgainLater() {
    void checkConnection(this.client); // a blip, or is it gone?
    const delay = this.retryDelays[Math.min(this.retries++, this.retryDelays.length - 1)];
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  private async sendUnderFreeName(job: SavedUpload) {
    const { drive, dir, file } = job;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.send(job);
      } catch (e) {
        if (!isNameTaken(e) || attempt >= MAX_NAME_ATTEMPTS) throw e;
        // The name was taken while this file waited or uploaded: pick a free one again
        const taken = (await this.client.list(drive, dir)).map((entry) => entry.name);
        job.file = { ...job.file, name: uniqueName(file.name, taken) };
        job.url = null;
        this.save();
        this.update(job.id, { name: job.file.name, progress: 0 });
      }
    }
  }

  private send(job: SavedUpload): Promise<void> {
    const save = (url: string | null) => {
      job.url = url;
      this.save();
    };
    const cancelled = this.aborter.signal;
    return transfer(this.client, this.progressOf(job.id), (onProgress, signal) =>
      this.client.upload(job.drive, job.dir, job.file, onProgress, {
        signal: anySignal(signal, cancelled),
        session: { url: job.url, save },
      }),
    );
  }

  private progressOf(id: string) {
    let lastShown = 0;
    return (progress: number) => {
      const now = Date.now();
      if (now - lastShown <= PROGRESS_INTERVAL_MS && progress !== 1) return;
      lastShown = now;
      this.update(id, { progress });
    };
  }
}

/** Aborts when either does. (AbortSignal.any isn't there in React Native.) */
function anySignal(...signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort());
  }
  return controller.signal;
}

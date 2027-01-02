import type { UploadItem } from './uploadQueue';
import { uploadSummary } from './uploadSummary';
import type { UploadStatus } from '../../modules/upload-service';

/** The notification changes at most this often. Android drops faster updates. */
const UPDATE_INTERVAL_MS = 1_000;

/** Without a connection, how long to stay in the background for it: waiting costs battery too. */
const MAX_WAIT_MS = 10 * 60_000;

/** The native service (modules/upload-service), and what it needs to know about the app. */
export type BackgroundService = {
  start(status: UploadStatus): boolean;
  update(status: UploadStatus): void;
  showResult(status: UploadStatus): void;
};

const isUnfinished = (item: UploadItem) =>
  item.status === 'queued' || item.status === 'uploading' || item.status === 'waiting';

/**
 * Keeps Cloudy running in the background while there are uploads, with their progress in a
 * notification, and says how it went if nobody was looking. `task` is what Android's service runs:
 * it lasts as long as there is something to upload.
 */
export class UploadBackground {
  private service: BackgroundService;
  private isOnScreen: () => boolean;
  private maxWaitMs: number;
  private items: readonly UploadItem[] = [];
  private isStarted = false;
  private endTask: (() => void) | undefined;
  private lastUpdate = 0;
  private waitTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(service: BackgroundService, isOnScreen: () => boolean, maxWaitMs = MAX_WAIT_MS) {
    this.service = service;
    this.isOnScreen = isOnScreen;
    this.maxWaitMs = maxWaitMs;
  }

  /** The headless task: resolves when the service can stop. */
  readonly task = (): Promise<void> =>
    new Promise((resolve) => {
      this.endTask?.();
      this.endTask = resolve;
      if (!this.items.some(isUnfinished)) this.end(); // done before the service was up
    });

  /** Call with every change of the uploads, and when the app comes on screen. */
  changed(items: readonly UploadItem[]) {
    this.items = items;
    const summary = uploadSummary(items);
    if (!summary || !items.some(isUnfinished)) {
      if (this.isStarted && summary && !this.isOnScreen()) this.service.showResult(summary);
      return this.end();
    }
    const { title, body, progress } = summary;
    if (summary.state === 'waiting') this.waitTimer ??= setTimeout(() => this.end(), this.maxWaitMs);
    else this.stopWaiting();
    if (!this.isStarted) {
      // Only possible while the app is on screen; that is also when uploads are added
      this.isStarted = this.isOnScreen() && this.service.start({ title, body, progress });
      return;
    }
    const now = Date.now();
    if (now - this.lastUpdate < UPDATE_INTERVAL_MS && summary.state !== 'waiting') return;
    this.lastUpdate = now;
    this.service.update({ title, body, progress });
  }

  private stopWaiting() {
    clearTimeout(this.waitTimer);
    this.waitTimer = undefined;
  }

  /** Lets the service stop. What isn't uploaded is saved, and goes on when Cloudy is opened. */
  private end() {
    this.stopWaiting();
    this.isStarted = false;
    this.endTask?.();
    this.endTask = undefined;
  }
}

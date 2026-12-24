import { useEffect } from 'react';
import { Alert } from 'react-native';

import { isUnfinished, keepOffline, type SyncFailure, syncAll, syncListing } from './offline';
import { offlineKey } from './offlineIndex';
import { isNetworkError } from '@/shared/network';
import { checkConnection, errorMessage, isDisconnected, onConnectionChange, onListing } from '@/store/data';
import type { Client, Drive, Entry } from '@/api/types';

/** How long to wait before trying again while there is a connection; the last one repeats. */
const RETRY_DELAYS_MS = [5_000, 15_000, 60_000, 5 * 60_000];

type Problem = (name: string, error: unknown) => void;

/**
 * Decides when offline files are brought up to date, for one signed-in client: everything at the
 * start, and what a folder shows whenever a screen loads it. After something failed everything is
 * tried again: as soon as the connection is back, or after a while if it wasn't gone.
 */
export class OfflineSync {
  private client: Client;
  private onProblem: Problem;
  private retryDelays: number[];
  /** Everything has to be looked at: not done yet, or something failed since. */
  private isDue = true;
  private isRunning = false;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopListening: (() => void)[] = [];
  private isStopped = false;
  /** Items whose problem was shown: once per session is enough. */
  private reported = new Set<string>();

  constructor(client: Client, onProblem: Problem, retryDelays = RETRY_DELAYS_MS) {
    this.client = client;
    this.onProblem = onProblem;
    this.retryDelays = retryDelays;
  }

  start() {
    this.stopListening = [
      onListing((client, drive, path, entries) => {
        if (client === this.client) void this.listingLoaded(drive, path, entries);
      }),
      onConnectionChange(() => {
        if (this.isDue) void this.run();
      }),
    ];
    void this.run();
  }

  stop() {
    this.isStopped = true;
    this.stopListening.forEach((stop) => stop());
    clearTimeout(this.timer);
  }

  async keep(drive: Drive, entry: Entry): Promise<void> {
    try {
      await keepOffline(this.client, drive, entry);
    } catch (error) {
      this.reported.delete(offlineKey(this.client.server, drive.id, entry)); // asked for again: say it again
      this.handle([{ error, key: offlineKey(this.client.server, drive.id, entry), name: entry.name }]);
    }
  }

  private async listingLoaded(drive: Drive, path: string, entries: Entry[]) {
    if (this.isDue) void this.run();
    this.handle(await syncListing(this.client, drive, path, entries));
  }

  private async run() {
    if (this.isRunning || this.isStopped || isDisconnected()) return; // still due: goes on once back online
    clearTimeout(this.timer);
    this.isRunning = true;
    this.isDue = false;
    const failures = await syncAll(this.client);
    this.isRunning = false;
    if (!failures.length) this.attempt = 0;
    this.handle(failures);
    if (this.isDue && !this.isStopped) this.tryAgainLater(); // something failed elsewhere while this ran
  }

  private handle(failures: SyncFailure[]) {
    if (this.isStopped) return;
    for (const { key, name, error } of failures) {
      // Without a key it was about the folder or spaces around it: worth another try as well
      if (!key || isNetworkError(error)) this.tryAgainLater();
      // The server refused, or the phone is full: trying again soon won't help. It stays wanted, for the next start
      else if (isUnfinished(key) && !this.reported.has(key)) {
        this.reported.add(key);
        this.onProblem(name ?? '', error);
      }
    }
  }

  private tryAgainLater() {
    this.isDue = true;
    void checkConnection(this.client); // a blip, or is it gone?
    clearTimeout(this.timer);
    const delay = this.retryDelays[Math.min(this.attempt, this.retryDelays.length - 1)];
    this.timer = setTimeout(() => {
      this.attempt++;
      void this.run();
    }, delay);
  }
}

let active: OfflineSync | null = null;

/** Keeps a file or folder on this phone, however long it takes to get a connection. */
export function keepOnPhone(drive: Drive, entry: Entry) {
  void active?.keep(drive, entry);
}

/** Keeps offline files up to date while signed in. */
export function useOfflineSync(client: Client | null) {
  useEffect(() => {
    if (!client) return;
    const sync = new OfflineSync(client, (name, error) =>
      Alert.alert(`Couldn't keep ${name} on this phone`, errorMessage(error)),
    );
    sync.start();
    active = sync;
    return () => {
      sync.stop();
      if (active === sync) active = null;
    };
  }, [client]);
}

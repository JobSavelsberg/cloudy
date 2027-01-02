/** What the player gets: a copy on the phone, or the server's address with the sign-in. */
export type MediaSource = { uri: string; headers?: Record<string, string> };

/** Less than this further than at the last failure: trying again didn't help. */
const PROGRESS_S = 1;

/**
 * Keeps playing from the server going. The sign-in only lasts some minutes, and the player has it
 * from the start: a part it asks for later can be refused. It only says that it failed, not why, so
 * after every failure it gets one more try with a new sign-in, from where it was.
 */
export class PlaybackRecovery {
  private load: (renew: boolean) => Promise<MediaSource | null>;
  private failedAt: number | null = null;

  constructor(load: (renew: boolean) => Promise<MediaSource | null>) {
    this.load = load;
  }

  /** After a failure at `position` (seconds): what to go on with, or null if it is of no use. */
  async afterFailure(position: number): Promise<MediaSource | null> {
    const isStuck = this.failedAt !== null && Math.abs(position - this.failedAt) < PROGRESS_S;
    this.failedAt = position;
    if (isStuck) return null;
    return this.load(true).catch(() => null);
  }
}

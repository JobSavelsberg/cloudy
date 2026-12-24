/**
 * Delay before a list item shows its pressed ripple, so a finger that starts a scroll
 * doesn't flash the item it landed on. Android's own lists wait its tap timeout (100 ms).
 */
export const LIST_PRESS_DELAY_MS = 100;

/**
 * Android's long-press time. React Native waits 500 ms, so a hold that Android would call long
 * could end as a tap, which opens the file instead of selecting it.
 */
export const LONG_PRESS_MS = 400;

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small key/value store for the session. Uses the Android Keystore-backed SecureStore
 * on devices; on web (demo/preview only) it keeps values in memory.
 */
const memory = new Map<string, string>();
const native = Platform.OS !== 'web';

export async function getSecureItem(key: string): Promise<string | null> {
  if (!native) return memory.get(key) ?? null;
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function setSecureItem(key: string, value: string | null | undefined): Promise<void> {
  if (!native) {
    if (value == null) memory.delete(key);
    else memory.set(key, value);
    return;
  }
  if (value == null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

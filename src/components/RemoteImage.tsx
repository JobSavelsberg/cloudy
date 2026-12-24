import { Image, type ImageProps } from 'expo-image';
import { useEffect, useRef, useState } from 'react';

import { useClient } from '@/session/auth';
import { imageErrorStatus, retryDelayMs } from '@/shared/imageRetry';
import type { ImageSource } from '@/api/types';

type Props = Omit<ImageProps, 'source' | 'onError'> & {
  source: ImageSource;
  /** At most this many retries; by default as many as retryDelayMs allows. */
  maxRetries?: number;
  onGiveUp?: () => void;
};

/**
 * An image from the server that tries again when it fails for a reason that can pass: a busy
 * server, a lost connection, or a token that expired since `source` was made. Shows nothing once
 * it gives up. Give it a `key` per image, so another image starts afresh.
 */
export function RemoteImage({ source, maxRetries = Infinity, onGiveUp, ...props }: Props) {
  const client = useClient();
  const [load, setLoad] = useState({ source, attempt: 0 });
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onError = (message: string) => {
    const status = imageErrorStatus(message);
    if (__DEV__) console.log(`Image failed (${status ?? message}), attempt ${load.attempt + 1}`);
    const retry = load.source.uri?.startsWith('http') && load.attempt < maxRetries;
    const delay = retry ? retryDelayMs(status, load.attempt) : null;
    if (delay === null) {
      setFailed(true);
      onGiveUp?.();
      return;
    }
    timer.current = setTimeout(async () => {
      const renewed = await client.renewImage(load.source, status === 401).catch(() => load.source);
      setLoad({ source: renewed, attempt: load.attempt + 1 });
    }, delay);
  };

  if (failed) return null;
  // A new key per attempt: the same source again wouldn't load again
  return <Image {...props} key={load.attempt} source={load.source} onError={(e) => onError(e.error)} />;
}

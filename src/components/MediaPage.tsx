import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CantShow } from './CantShow';
import { openEntry } from '@/files/actions';
import { type MediaSource, PlaybackRecovery } from '@/files/playback';
import { isAudio } from '@/files/viewer';
import { offlineCopyUri } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { useIsDisconnected } from '@/store/data';
import type { Drive, Entry } from '@/api/types';
import { Icon } from '@/ui/Text';

const WHITE = '#ffffff';

type Props = {
  drive: Drive;
  entry: Entry;
  size: { width: number; height: number };
  /** It is the page on screen: swiping away stops it. */
  isCurrent: boolean;
  /** It was tapped in the folder, so it starts by itself. */
  startsPlaying: boolean;
  /** Height of the viewer's top bar, which stays in view: the player goes below it. */
  barHeight: number;
};

/** A video or audio file in the viewer. Nothing is loaded before it is played. */
export function MediaPage({ drive, entry, size, isCurrent, startsPlaying, barHeight }: Props) {
  const insets = useSafeAreaInsets();
  const [isStarted, setStarted] = useState(startsPlaying);
  const [wasCurrent, setWasCurrent] = useState(isCurrent);
  if (wasCurrent !== isCurrent) {
    setWasCurrent(isCurrent);
    if (!isCurrent) setStarted(false);
  }
  return (
    <View style={[size, { paddingTop: barHeight, paddingBottom: insets.bottom }]}>
      {isStarted && isCurrent ? (
        <Player drive={drive} entry={entry} />
      ) : (
        <Pressable
          style={styles.fill}
          onPress={() => setStarted(true)}
          accessibilityRole="button"
          accessibilityLabel={`Play ${entry.name}`}
        >
          {isAudio(entry) && <Icon name="music-note" size={96} color="rgba(255,255,255,0.4)" />}
          <View style={styles.play}>
            <Icon name="play" size={40} color={WHITE} />
          </View>
        </Pressable>
      )}
    </View>
  );
}

/** Media3's player with its own controls: from the copy on the phone, or while it loads from the server. */
function Player({ drive, entry }: { drive: Drive; entry: Entry }) {
  const client = useClient();
  const isDisconnected = useIsDisconnected();
  const audio = isAudio(entry);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const recovery = useRef<PlaybackRecovery>(null);
  /** Where to go on, and whether to: `replaceAsync` starts from the beginning, paused. */
  const resumeAt = useRef(0);

  const player = useVideoPlayer(null, (p) => {
    // Music goes on with the screen off, with controls in a notification; a video pauses
    p.staysActiveInBackground = audio;
    p.showNowPlayingNotification = audio;
  });

  const playFrom = async (source: MediaSource, position: number) => {
    await player.replaceAsync({ ...source, metadata: { title: entry.name } });
    if (position > 0) player.seekBy(position);
    player.play();
  };

  useEffect(() => {
    let isGone = false;
    const load = async (renew: boolean): Promise<MediaSource | null> => {
      const copy = offlineCopyUri(client, drive, entry) ?? client.cachedCopy(entry);
      return copy ? { uri: copy } : client.mediaSource(drive, entry, renew);
    };
    recovery.current = new PlaybackRecovery(load);
    load(false)
      .then((source) => {
        if (isGone) return undefined;
        return source ? playFrom(source, resumeAt.current) : setState('failed');
      })
      .catch(() => isGone || setState('failed'));
    return () => {
      isGone = true;
    };
    // Loads once per attempt: a refresh of the folder or the token must not restart what plays
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    resumeAt.current = currentTime;
  });
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status === 'readyToPlay') setState('ready');
    if (status !== 'error') return;
    setState('loading');
    const position = resumeAt.current;
    void recovery.current?.afterFailure(position).then(async (source) => {
      if (!source) return setState('failed');
      await playFrom(source, position).catch(() => setState('failed'));
    });
  });

  if (state === 'failed') {
    const retry = () => {
      setState('loading');
      setAttempt((n) => n + 1);
    };
    return (
      <CantShow
        icon={isDisconnected ? 'cloud-off-outline' : 'play-circle-outline'}
        text={isDisconnected ? 'No connection to play this' : "Can't play this here"}
        onRetry={retry}
        onOpenElsewhere={() => openEntry(client, drive, entry)}
        style={styles.fill}
      />
    );
  }
  return (
    <View style={styles.fill}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={state === 'ready'}
        fullscreenOptions={{ enable: !audio }}
      />
      {audio && (
        <View style={styles.music} pointerEvents="none">
          <Icon name="music-note" size={96} color="rgba(255,255,255,0.4)" />
        </View>
      )}
      {state === 'loading' && <ActivityIndicator color={WHITE} size="large" />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  // Above the controls, which are in the middle and at the bottom
  music: { position: 'absolute', top: '12%' },
});

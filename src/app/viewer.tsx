import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { FlatList, GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useZoomGestureV3 } from 'react-native-zoom-reanimated';

import { openEntry, shareEntry } from '@/files/actions';
import { usePrefs } from '@/files/prefs';
import { isImage, viewableIn, VIEWER_SIZE } from '@/files/viewer';
import { CantShow } from '@/components/CantShow';
import { MediaPage } from '@/components/MediaPage';
import { RemoteImage } from '@/components/RemoteImage';
import { offlineCopyUri } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { THUMB_SIZE } from '@/shared/config';
import { parentPath } from '@/shared/paths';
import { cachedDrives, useDrives, useListing } from '@/store/data';
import { IconButton } from '@/ui/buttons';
import { Spinner } from '@/ui/indicators';
import { Icon, Text } from '@/ui/Text';
import type { Client, Drive, Entry } from '@/api/types';

const WHITE = '#ffffff';
const DIM = 'rgba(255,255,255,0.7)';

type Size = { width: number; height: number };

/** Height of the bar at the top, below the status bar. */
const BAR_HEIGHT = 52;

/** Space between pages while swiping. */
const GAP = 16;

/** A folder's photos, videos and audio, full screen: swipe between them. Pinch or double tap a photo to zoom. */
export default function ViewerScreen() {
  const params = useLocalSearchParams<{ driveId: string; path: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === params.driveId);
  const listing = useListing(client, drive, parentPath(params.path));
  const prefs = usePrefs();
  const error = listing.error ?? drives.error;

  const content = () => {
    if (drive && listing.data)
      return <Pager client={client} drive={drive} entries={viewableIn(listing.data, prefs)} first={params.path} />;
    return error ? <Problem text={error} /> : <Spinner />;
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {content()}
    </View>
  );
}

function Pager({ client, drive, entries, first }: { client: Client; drive: Drive; entries: Entry[]; first: string }) {
  const insets = useSafeAreaInsets();
  // The list as it was when opened: the gallery goes by position, so it mustn't shift under it
  const [files] = useState(entries);
  const [index, setIndex] = useState(() => files.findIndex((e) => e.path === first));
  // The space the gallery really has, measured (the window's size can include the system bars)
  const [space, setSpace] = useState<Size | null>(null);
  const [chrome, setChrome] = useState(true);
  const [busy, setBusy] = useState(false);

  const current = files[index];
  if (!current) return <Problem text="This file isn't in the folder any more." />;

  const runOnFile = (action: (entry: Entry) => Promise<unknown>) => {
    setBusy(true);
    void action(current).finally(() => setBusy(false));
  };

  return (
    <>
      <View style={styles.fill} onLayout={(e) => setSpace(e.nativeEvent.layout)}>
        {space && (
          // Android's own paging. Each page is a file and the gap after it, so the list runs past the
          // right edge of the screen by one gap.
          <FlatList
            data={files}
            extraData={index}
            keyExtractor={(e) => e.path}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            style={{ width: space.width + GAP }}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: space.width + GAP, offset: (space.width + GAP) * i, index: i })}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={1}
            scrollEventThrottle={16}
            onScroll={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / (space.width + GAP));
              if (i !== index && files[i]) setIndex(i);
            }}
            renderItem={({ item }) =>
              isImage(item) ? (
                <Page space={space} onTap={() => setChrome((c) => !c)}>
                  <Photo client={client} drive={drive} entry={item} space={space} />
                </Page>
              ) : (
                <View style={{ marginRight: GAP }}>
                  <MediaPage
                    drive={drive}
                    entry={item}
                    size={space}
                    isCurrent={item === current}
                    startsPlaying={item.path === first}
                    barHeight={insets.top + BAR_HEIGHT}
                  />
                </View>
              )
            }
          />
        )}
      </View>
      {(chrome || !isImage(current)) && (
        <View style={[styles.bar, { paddingTop: insets.top }]}>
          <IconButton icon="arrow-left" label="Back" onPress={() => router.back()} color={WHITE} />
          <View style={styles.title}>
            <Text variant="titleMedium" color={WHITE} numberOfLines={1}>
              {current.name}
            </Text>
            {files.length > 1 && (
              <Text variant="bodySmall" color={DIM}>
                {index + 1} of {files.length}
              </Text>
            )}
          </View>
          {busy ? (
            <ActivityIndicator color={WHITE} style={styles.busy} />
          ) : (
            <>
              <IconButton
                icon="share-variant"
                label="Share"
                onPress={() => runOnFile((e) => shareEntry(client, drive, e))}
                color={WHITE}
              />
              <IconButton
                icon="open-in-new"
                label="Open in another app"
                onPress={() => runOnFile((e) => openEntry(client, drive, e))}
                color={WHITE}
              />
            </>
          )}
        </View>
      )}
    </>
  );
}

/**
 * One page: pinch or double tap to zoom, and drag when zoomed. A swipe goes to the list (the next
 * photo) when the photo fits the width or is already at that edge. A single tap waits until it can't
 * be the start of a double tap.
 */
function Page({ space, onTap, children }: { space: Size; onTap: () => void; children: ReactNode }) {
  // No parentScrollRef: with one, the library moves the list itself and pins the photo to its edge,
  // which jumps during a pinch out. Without, a swipe at the edge is simply left to the list.
  const zoom = useZoomGestureV3({ maxScale: 5, enableGallerySwipe: true });
  const tap = useTapGesture({ requireToFail: zoom.zoomGesture, runOnJS: true, onActivate: onTap });
  return (
    <GestureDetector gesture={tap}>
      <View style={[space, { marginRight: GAP }]}>
        <GestureDetector gesture={zoom.zoomGesture}>
          <View style={styles.zoom} onLayout={zoom.onLayout} collapsable={false}>
            <Animated.View style={zoom.contentContainerAnimatedStyle} onLayout={zoom.onLayoutContent}>
              {children}
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
    </GestureDetector>
  );
}

/**
 * One photo, as large as it fits. The zoom works on the box it measures, so the box takes the photo's
 * shape once that is known. The image inside keeps the whole space, centred and drawn with contain:
 * resizing an image makes it load again, which flashes black.
 */
function Photo({ client, drive, entry, space }: { client: Client; drive: Drive; entry: Entry; space: Size }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  // The copy kept on the phone if there is one (full size, and there offline), else the server's preview
  const kept = offlineCopyUri(client, drive, entry);
  const source = kept ? { uri: kept } : client.thumbnail(drive, entry, VIEWER_SIZE);

  if (failed || !source) {
    return (
      <CantShow
        icon="image-off-outline"
        text="Can't show this photo here"
        onOpenElsewhere={() => openEntry(client, drive, entry)}
        style={space}
      />
    );
  }
  return (
    <View style={[styles.box, ratio ? fit(ratio, space) : space]}>
      <RemoteImage
        source={source}
        maxRetries={2}
        // The folder's thumbnail, already loaded: shows at once, until the full photo replaces it. Without
        // a fade: halfway through one, both are half see-through and the photo dims.
        placeholder={client.thumbnail(drive, entry, THUMB_SIZE)}
        placeholderContentFit="contain"
        contentFit="contain"
        // Decoded at full size, not the size on screen, so it stays sharp when zoomed in
        allowDownscaling={false}
        style={space}
        onLoad={(e) => setRatio(e.source.width / e.source.height)}
        onGiveUp={() => setFailed(true)}
      />
    </View>
  );
}

/** The largest size with this width/height ratio that fits in space. */
function fit(ratio: number, space: Size): Size {
  return ratio > space.width / space.height
    ? { width: space.width, height: space.width / ratio }
    : { width: space.height * ratio, height: space.height };
}

function Problem({ text }: { text: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.center}>
      <View style={[styles.back, { top: insets.top }]}>
        <IconButton icon="arrow-left" label="Back" onPress={() => router.back()} color={WHITE} />
      </View>
      <Icon name="image-off-outline" size={48} color={DIM} />
      <Text color={WHITE} style={styles.message}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  fill: { flex: 1, overflow: 'hidden' },
  zoom: { flex: 1, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  // Centres the image even where it is larger than the box
  box: { alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  message: { textAlign: 'center' },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingBottom: 4,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  title: { flex: 1, marginHorizontal: 8 },
  busy: { marginHorizontal: 12 },
  back: { position: 'absolute', left: 4 },
});

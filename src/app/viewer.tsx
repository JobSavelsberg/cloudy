import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fitContainer, Gallery } from 'react-native-zoom-toolkit';

import { openEntry, shareEntry } from '@/files/actions';
import { usePrefs } from '@/files/prefs';
import { imagesIn, VIEWER_SIZE } from '@/files/viewer';
import { offlineCopy } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { THUMB_SIZE } from '@/shared/config';
import { parentPath } from '@/shared/paths';
import { cachedDrives, useDrives, useListing } from '@/store/data';
import { Button, IconButton } from '@/ui/buttons';
import { Spinner } from '@/ui/misc';
import { Icon, Text } from '@/ui/Text';
import type { Client, Drive, Entry } from '@/api/types';

const WHITE = '#ffffff';
const DIM = 'rgba(255,255,255,0.7)';

type Size = { width: number; height: number };

/** A folder's photos, full screen: swipe between them, pinch or double tap to zoom. */
export default function Viewer() {
  const params = useLocalSearchParams<{ driveId: string; path: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === params.driveId);
  const listing = useListing(client, drive, parentPath(params.path));
  const prefs = usePrefs();
  const error = listing.error ?? drives.error;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      {drive && listing.data ? (
        <Pager client={client} drive={drive} images={imagesIn(listing.data, prefs)} first={params.path} />
      ) : error ? (
        <Problem text={error} />
      ) : (
        <Spinner />
      )}
    </View>
  );
}

function Pager({ client, drive, images, first }: { client: Client; drive: Drive; images: Entry[]; first: string }) {
  const insets = useSafeAreaInsets();
  // The list as it was when opened: the gallery goes by position, so it mustn't shift under it
  const [photos] = useState(images);
  const [index, setIndex] = useState(() => photos.findIndex((e) => e.path === first));
  // The space the gallery really has, measured (the window's size can include the system bars)
  const [space, setSpace] = useState<Size | null>(null);
  const [chrome, setChrome] = useState(true);
  const [busy, setBusy] = useState(false);

  const shown = photos[index];
  if (!shown) return <Problem text="This photo isn't in the folder any more." />;

  const run = (action: (entry: Entry) => Promise<unknown>) => {
    setBusy(true);
    action(shown).finally(() => setBusy(false));
  };

  return (
    <>
      <View style={styles.fill} onLayout={(e) => setSpace(e.nativeEvent.layout)}>
        {space && (
          <Gallery
            // Paths, not entries: the gallery copies its data to the UI thread, which can't take Dates
            data={photos.map((e) => e.path)}
            keyExtractor={(path) => path}
            initialIndex={index}
            windowSize={3}
            gap={16}
            maxScale={5}
            onIndexChange={setIndex}
            onTap={() => setChrome((c) => !c)}
            renderItem={(_, i) => <Photo client={client} drive={drive} entry={photos[i]} space={space} />}
          />
        )}
      </View>
      {chrome && (
        <View style={[styles.bar, { paddingTop: insets.top }]}>
          <IconButton icon="arrow-left" label="Back" onPress={() => router.back()} color={WHITE} />
          <View style={styles.title}>
            <Text variant="titleMedium" color={WHITE} numberOfLines={1}>
              {shown.name}
            </Text>
            {photos.length > 1 && (
              <Text variant="bodySmall" color={DIM}>
                {index + 1} of {photos.length}
              </Text>
            )}
          </View>
          {busy ? (
            <ActivityIndicator color={WHITE} style={styles.busy} />
          ) : (
            <>
              <IconButton icon="share-variant" label="Share" onPress={() => run((e) => shareEntry(client, drive, e))} color={WHITE} />
              <IconButton icon="open-in-new" label="Open in another app" onPress={() => run((e) => openEntry(client, drive, e))} color={WHITE} />
            </>
          )}
        </View>
      )}
    </>
  );
}

/**
 * One photo, as large as it fits. The gallery zooms the box it measures, so the box takes the photo's
 * shape once that is known. The image inside keeps the whole space, centred and drawn with contain:
 * resizing an image makes it load again, which flashes black.
 */
function Photo({ client, drive, entry, space }: { client: Client; drive: Drive; entry: Entry; space: Size }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  // The copy kept on the phone if there is one (full size, and there offline), else the server's preview
  const kept = offlineCopy(client, drive, entry);
  const source = kept ? { uri: kept } : client.thumbnail(drive, entry, VIEWER_SIZE);

  if (failed || !source) {
    return (
      <View style={[styles.center, space]}>
        <Icon name="image-off-outline" size={48} color={DIM} />
        <Text color={WHITE} style={styles.message}>
          {"Can't show this photo here"}
        </Text>
        <Button title="Open in another app" kind="tonal" onPress={() => openEntry(client, drive, entry)} />
      </View>
    );
  }
  return (
    <View style={[styles.box, ratio ? fitContainer(ratio, space) : space]}>
      <Image
        source={source}
        // The folder's thumbnail, already loaded: shows at once, until the full photo is ready
        placeholder={client.thumbnail(drive, entry, THUMB_SIZE)}
        placeholderContentFit="contain"
        contentFit="contain"
        transition={150}
        // Decoded at full size, not the size on screen, so it stays sharp when zoomed in
        allowDownscaling={false}
        style={space}
        onLoad={(e) => setRatio(e.source.width / e.source.height)}
        onError={() => setFailed(true)}
      />
    </View>
  );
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
  fill: { flex: 1 },
  // Centres the image even where it is larger than the box
  box: { alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  message: { textAlign: 'center' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 4, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { flex: 1, marginHorizontal: 8 },
  busy: { marginHorizontal: 12 },
  back: { position: 'absolute', left: 4 },
});

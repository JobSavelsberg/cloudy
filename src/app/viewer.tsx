import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image, type ImageSource } from 'expo-image';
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

/** A folder's photos, full screen: swipe between them, pinch or double tap to zoom. */
export default function Viewer() {
  const params = useLocalSearchParams<{ driveId: string; path: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === params.driveId);
  const listing = useListing(client, drive, parentPath(params.path));
  const prefs = usePrefs();
  const images = listing.data ? imagesIn(listing.data, prefs) : null;

  return (
    <View style={styles.screen}>
      {drive && images ? (
        <Pager client={client} drive={drive} images={images} first={params.path} />
      ) : (
        <>
          <StatusBar style="light" />
          {listing.error || drives.error ? <Missing text={listing.error ?? drives.error ?? ''} /> : <Spinner />}
        </>
      )}
    </View>
  );
}

function Pager({ client, drive, images, first }: { client: Client; drive: Drive; images: Entry[]; first: string }) {
  const insets = useSafeAreaInsets();
  // The space the gallery really has, measured (the window's size can include the system bars)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [current, setCurrent] = useState(first);
  const [chrome, setChrome] = useState(true);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const index = images.findIndex((e) => e.path === current);
  const shown = images[index];
  if (!shown) return <Missing text="This photo isn't in the folder any more." />;

  const run = (action: (entry: Entry) => Promise<unknown>) => {
    setBusy(true);
    action(shown).finally(() => setBusy(false));
  };

  return (
    <>
      <StatusBar style="light" />
      <View style={styles.fill} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {size && (
          <Gallery
            // Paths, not entries: the gallery copies its data to the UI thread, which can't take Dates
            data={images.map((e) => e.path)}
            keyExtractor={(path) => path}
            initialIndex={index}
            windowSize={3}
            gap={16}
            maxScale={5}
            onIndexChange={(i) => images[i] && setCurrent(images[i].path)}
            onTap={() => setChrome((c) => !c)}
            renderItem={(_, i) => {
              const item = images[i];
              const source = photo(client, drive, item);
              return failed[item.path] || !source ? (
                <View style={[styles.center, size]}>
                  <Icon name="image-off-outline" size={48} color={DIM} />
                  <Text color={WHITE} style={styles.message}>
                    {"Can't show this photo here"}
                  </Text>
                  <Button title="Open in another app" kind="tonal" onPress={() => openEntry(client, drive, item)} />
                </View>
              ) : (
                <Photo
                  source={source}
                  placeholder={client.thumbnail(drive, item, THUMB_SIZE)}
                  container={size}
                  onError={() => setFailed((f) => ({ ...f, [item.path]: true }))}
                />
              );
            }}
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
            {images.length > 1 && (
              <Text variant="bodySmall" color={DIM}>
                {index + 1} of {images.length}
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

/** A photo at its size on screen: the gallery zooms within that. Square until it has loaded. */
function Photo({
  source,
  placeholder,
  container,
  onError,
}: {
  source: ImageSource;
  placeholder: ImageSource | null;
  container: { width: number; height: number };
  onError: () => void;
}) {
  const [ratio, setRatio] = useState(1);
  return (
    <Image
      source={source}
      placeholder={placeholder}
      placeholderContentFit="contain"
      contentFit="contain"
      transition={150}
      style={fitContainer(ratio, container)}
      onLoad={(e) => setRatio(e.source.width / e.source.height)}
      onError={onError}
    />
  );
}

/** The copy kept on the phone if there is one (full size, and there offline), else the server's preview. */
function photo(client: Client, drive: Drive, entry: Entry) {
  const kept = offlineCopy(client, drive, entry);
  return kept ? { uri: kept } : client.thumbnail(drive, entry, VIEWER_SIZE);
}

function Missing({ text }: { text: string }) {
  return (
    <View style={styles.center}>
      <View style={styles.back}>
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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  message: { textAlign: 'center' },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 4, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { flex: 1, marginHorizontal: 8 },
  busy: { marginHorizontal: 12 },
  back: { position: 'absolute', top: 40, left: 4 },
});

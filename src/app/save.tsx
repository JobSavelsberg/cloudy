import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileRow } from '@/components/FileItem';
import { useClient } from '@/lib/auth';
import { useDrives, useListing } from '@/lib/data';
import { driveIcon, fileIcon, formatSize } from '@/lib/format';
import { baseName, parentPath } from '@/lib/paths';
import { setPendingShare, usePendingShare } from '@/lib/share';
import type { Drive, Entry } from '@/lib/types';
import { useUploads } from '@/lib/uploads';
import { AppBar } from '@/ui/AppBar';
import { Button } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/misc';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** "Save to" screen for files shared into the app: pick a folder, then upload. */
export default function Save() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const uploads = useUploads();
  const files = usePendingShare();
  const drives = useDrives(client);
  // Until the user picks a space, start in Personal, where most shared files go.
  const [picked, setPicked] = useState<{ drive: Drive | null } | null>(null);
  const drive = picked ? picked.drive : (drives.data?.find((d) => d.type === 'personal') ?? null);
  const setDrive = (d: Drive | null) => setPicked({ drive: d });
  const [path, setPath] = useState('/');

  const close = () => {
    setPendingShare([]);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const up = () => {
    if (!drive) return;
    if (path === '/') setDrive(null);
    else setPath(parentPath(path));
  };

  // Hardware back moves up a folder, and discards the share at the top level.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drive) up();
      else close();
      return true;
    });
    return () => sub.remove();
  });

  const save = () => {
    if (!drive) return;
    uploads.enqueue(client, drive, path, files);
    setPendingShare([]);
    router.replace({ pathname: '/browse', params: { driveId: drive.id, path } });
  };

  const canSave = !!drive && !(drive.type === 'virtual' && path === '/') && files.length > 0;
  const where = drive ? [drive.name, ...path.split('/').filter(Boolean)].join(' / ') : 'Choose a space';
  const totalSize = files.reduce((s, f) => s + (f.size ?? 0), 0);

  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Save to cloud" subtitle={`${files.length} ${files.length === 1 ? 'file' : 'files'}${totalSize ? ` · ${formatSize(totalSize)}` : ''}`} onBack={close} backIcon="close" />

      <View style={[styles.files, { backgroundColor: colors.surfaceContainerLow }]}>
        {files.slice(0, 3).map((f) => (
          <View key={f.uri} style={styles.fileLine}>
            <Icon name={fileIcon(f.name, f.mime, false)} size={20} />
            <Text variant="bodyMedium" numberOfLines={1} style={{ flex: 1 }}>
              {f.name}
            </Text>
          </View>
        ))}
        {files.length > 3 ? (
          <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={{ marginLeft: 32 }}>
            and {files.length - 3} more
          </Text>
        ) : null}
        {!files.length ? <Text variant="bodyMedium">Nothing to save.</Text> : null}
      </View>

      <View style={styles.location}>
        {drive ? (
          <Pressable onPress={up} hitSlop={8} accessibilityRole="button" accessibilityLabel="Up one level">
            <Icon name="arrow-up" color={colors.primary} />
          </Pressable>
        ) : null}
        <Text variant="titleSmall" color={colors.primary} numberOfLines={1} style={{ flex: 1 }}>
          {where}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        {drive ? (
          <FolderList drive={drive} path={path} onOpen={(e) => setPath(e.path)} />
        ) : drives.data ? (
          <FlatList
            data={drives.data}
            keyExtractor={(d) => d.id}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setDrive(item);
                  setPath('/');
                }}
                android_ripple={{ color: colors.outlineVariant }}
                style={styles.driveRow}
              >
                <View style={[styles.driveIcon, { backgroundColor: colors.secondaryContainer }]}>
                  <Icon name={driveIcon(item.type)} color={colors.onSecondaryContainer} />
                </View>
                <Text variant="bodyLarge" style={{ flex: 1 }}>
                  {item.name}
                </Text>
              </Pressable>
            )}
          />
        ) : drives.error ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load your spaces" body={drives.error} action={{ title: 'Try again', onPress: drives.refresh }} />
        ) : (
          <Spinner />
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, backgroundColor: colors.surfaceContainer }]}>
        <Button
          title={drive ? `Upload to ${path === '/' ? drive.name : baseName(path)}` : 'Choose a folder'}
          icon="cloud-upload-outline"
          onPress={save}
          disabled={!canSave}
        />
      </View>
    </View>
  );
}

function FolderList({ drive, path, onOpen }: { drive: Drive; path: string; onOpen: (e: Entry) => void }) {
  const client = useClient();
  const { data, error, loading, refresh } = useListing(client, drive, path);
  const folders = (data ?? []).filter((e) => e.isDir);
  if (loading) return <Spinner />;
  if (error && !data) return <EmptyState icon="cloud-off-outline" title="Couldn't open this folder" body={error} action={{ title: 'Try again', onPress: refresh }} />;
  return (
    <FlatList
      data={folders}
      keyExtractor={(e) => e.path}
      renderItem={({ item }) => <FileRow entry={item} thumb={null} onPress={onOpen} />}
      ListEmptyComponent={<EmptyState icon="folder-outline" title="No folders here" body="You can still upload into this folder." />}
    />
  );
}

const styles = StyleSheet.create({
  files: { marginHorizontal: 16, borderRadius: 16, padding: 16, gap: 8 },
  fileLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 8 },
  driveRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, minHeight: 64 },
  driveIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: 16, paddingTop: 16 },
});

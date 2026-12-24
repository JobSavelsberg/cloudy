import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canWriteTo, FolderPicker, type Location, parentLocation } from '@/components/FolderPicker';
import { useClient } from '@/session/auth';
import { useDrives } from '@/store/data';
import { fileIcon, formatSize } from '@/shared/format';
import { baseName } from '@/shared/paths';
import { setPendingShare, usePendingShare } from '@/files/pendingShare';
import { useUploads } from '@/files/uploads';
import { AppBar } from '@/ui/AppBar';
import { Button } from '@/ui/buttons';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** "Save to" screen for files shared into the app: pick a folder, then upload. */
export default function SaveScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const uploads = useUploads();
  const files = usePendingShare();
  const drives = useDrives(client);
  // Until the user picks a location, start in Personal, where most shared files go.
  const [picked, setPicked] = useState<Location | null>(null);
  const location = picked ?? { drive: drives.data?.find((d) => d.type === 'personal') ?? null, path: '/' };
  const { drive, path } = location;

  const close = () => {
    setPendingShare([]);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // Hardware back moves up a folder, and discards the share at the top level.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (drive) setPicked(parentLocation(location));
      else close();
      return true;
    });
    return () => sub.remove();
  });

  const save = () => {
    if (!canWriteTo(location)) return;
    uploads.enqueue(client, location.drive, path, files);
    setPendingShare([]);
    router.replace({ pathname: '/browse', params: { driveId: location.drive.id, path } });
  };

  const totalSize = files.reduce((s, f) => s + (f.size ?? 0), 0);

  return (
    <View style={{ flex: 1 }}>
      <AppBar
        title="Save to cloud"
        subtitle={`${files.length} ${files.length === 1 ? 'file' : 'files'}${totalSize ? ` · ${formatSize(totalSize)}` : ''}`}
        onBack={close}
        backIcon="close"
      />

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

      <FolderPicker location={location} onNavigate={setPicked} />

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, backgroundColor: colors.surfaceContainer }]}>
        <Button
          title={drive ? `Upload to ${path === '/' ? drive.name : baseName(path)}` : 'Choose a folder'}
          icon="cloud-upload-outline"
          onPress={save}
          disabled={!canWriteTo(location) || !files.length}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  files: { marginHorizontal: 16, borderRadius: 16, padding: 16, gap: 8 },
  fileLine: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { paddingHorizontal: 16, paddingTop: 16 },
});

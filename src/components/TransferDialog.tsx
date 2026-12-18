import { useState } from 'react';
import { Alert, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canWriteTo, FolderPicker, type Location } from '@/components/FolderPicker';
import { useClient } from '@/lib/auth';
import { errorMessage, notifyChanged } from '@/lib/data';
import { baseName, isWithin, joinPath, parentPath, uniqueName } from '@/lib/paths';
import type { Drive, Entry } from '@/lib/types';
import { AppBar } from '@/ui/AppBar';
import { Button } from '@/ui/buttons';
import { useColors } from '@/ui/theme';

export type Transfer = { mode: 'move' | 'copy'; drive: Drive; entry: Entry };

/** Full-screen destination picker for moving or copying one file or folder. */
export function TransferDialog({ transfer, onClose }: { transfer: Transfer | null; onClose: () => void }) {
  return (
    <Modal visible={!!transfer} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* Mounted only while open, so every opening starts in the entry's own folder. */}
      {transfer ? <Body transfer={transfer} onClose={onClose} /> : null}
    </Modal>
  );
}

function Body({ transfer, onClose }: { transfer: Transfer; onClose: () => void }) {
  const { mode, drive, entry } = transfer;
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const source = parentPath(entry.path);
  const [location, setLocation] = useState<Location>({ drive, path: source });
  const [busy, setBusy] = useState(false);

  const sameFolder = location.drive?.id === drive.id && location.path === source;
  const intoItself = entry.isDir && location.drive?.id === drive.id && isWithin(location.path, entry.path);
  const allowed = canWriteTo(location) && !intoItself && !(mode === 'move' && sameFolder);
  const verb = mode === 'move' ? 'Move' : 'Copy';
  const target = location.drive ? (location.path === '/' ? location.drive.name : baseName(location.path)) : null;

  const run = async () => {
    if (!canWriteTo(location)) return;
    const dest = location;
    setBusy(true);
    try {
      const taken = (await client.list(dest.drive, dest.path)).map((e) => e.name);
      const name = uniqueName(entry.name, taken);
      if (mode === 'move') await client.move(drive, entry, dest.drive, joinPath(dest.path, name));
      else await client.copy(drive, entry, dest.drive, joinPath(dest.path, name));
      if (mode === 'move') notifyChanged(client, drive, source);
      notifyChanged(client, dest.drive, dest.path);
      onClose();
    } catch (e) {
      setBusy(false);
      Alert.alert(`Couldn't ${mode} ${entry.name}`, errorMessage(e));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <AppBar title={`${verb} “${entry.name}”`} onBack={onClose} backIcon="close" />
      <FolderPicker
        location={location}
        onNavigate={setLocation}
        exclude={entry.isDir ? { driveId: drive.id, path: entry.path } : undefined}
      />
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, backgroundColor: colors.surfaceContainer }]}>
        <Button
          title={target ? `${verb} to ${target}` : 'Choose a folder'}
          icon={mode === 'move' ? 'folder-move-outline' : 'content-copy'}
          onPress={run}
          loading={busy}
          disabled={!allowed || busy}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: 16, paddingTop: 16 },
});

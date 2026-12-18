import { useState } from 'react';
import { Alert, Modal, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { canWriteTo, FolderPicker, type Location, upFrom } from '@/components/FolderPicker';
import { useClient } from '@/lib/auth';
import { errorMessage, notifyChanged, useListing } from '@/lib/data';
import { baseName, invalidNameReason, isWithin, joinPath, parentPath, uniqueName } from '@/lib/paths';
import type { Drive, Entry } from '@/lib/types';
import { AppBar } from '@/ui/AppBar';
import { Button, IconButton } from '@/ui/buttons';
import { PromptDialog } from '@/ui/PromptDialog';
import { useColors } from '@/ui/theme';

export type Transfer = { mode: 'move' | 'copy'; drive: Drive; entry: Entry };

/** Full-screen destination picker for moving or copying one file or folder. */
export function TransferDialog({ transfer, onClose }: { transfer: Transfer | null; onClose: () => void }) {
  // The location belongs to one transfer; a new transfer starts in its entry's own folder.
  const [picked, setPicked] = useState<{ for: Transfer; location: Location } | null>(null);
  const location: Location | null = transfer
    ? picked?.for === transfer
      ? picked.location
      : { drive: transfer.drive, path: parentPath(transfer.entry.path) }
    : null;
  const navigate = (to: Location) => {
    if (transfer) setPicked({ for: transfer, location: to });
  };

  // Back goes up a folder, and closes from the list of spaces.
  const back = () => {
    if (location?.drive) navigate(upFrom(location));
    else onClose();
  };

  return (
    <Modal visible={!!transfer} animationType="slide" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      {transfer && location ? <Body transfer={transfer} location={location} onNavigate={navigate} onClose={onClose} /> : null}
    </Modal>
  );
}

function Body({
  transfer,
  location,
  onNavigate,
  onClose,
}: {
  transfer: Transfer;
  location: Location;
  onNavigate: (to: Location) => void;
  onClose: () => void;
}) {
  const { mode, drive, entry } = transfer;
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const source = parentPath(entry.path);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const listing = useListing(client, location.drive ?? undefined, location.path);
  const names = new Set((listing.data ?? []).map((e) => e.name.toLowerCase()));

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
      <AppBar
        title={`${verb} “${entry.name}”`}
        onBack={onClose}
        backIcon="close"
        actions={
          canWriteTo(location) && !intoItself ? (
            <IconButton icon="folder-plus-outline" label="New folder" onPress={() => setCreating(true)} color={colors.onSurface} />
          ) : null
        }
      />
      <FolderPicker location={location} onNavigate={onNavigate} exclude={entry.isDir ? { driveId: drive.id, path: entry.path } : undefined} />
      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, backgroundColor: colors.surfaceContainer }]}>
        <Button
          title={target ? `${verb} to ${target}` : 'Choose a folder'}
          icon={mode === 'move' ? 'folder-move-outline' : 'content-copy'}
          onPress={run}
          loading={busy}
          disabled={!allowed || busy}
        />
      </View>

      <PromptDialog
        visible={creating}
        title="New folder"
        confirmLabel="Create"
        validate={(v) => invalidNameReason(v) ?? (names.has(v.toLowerCase()) ? 'That name is already taken' : null)}
        onCancel={() => setCreating(false)}
        onConfirm={async (name) => {
          if (!canWriteTo(location)) return;
          const path = joinPath(location.path, name);
          await client.mkdir(location.drive, path);
          setCreating(false);
          notifyChanged(client, location.drive, location.path);
          // Step into the new folder, since that's almost always where things are going.
          onNavigate({ drive: location.drive, path });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { paddingHorizontal: 16, paddingTop: 16 },
});

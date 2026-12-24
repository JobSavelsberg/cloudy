import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileThumbnail } from '@/components/FileItem';
import { useClient } from '@/session/auth';
import { cachedDrives, errorMessage, notifyChanged, useDrives, useTrash } from '@/store/data';
import { formatDate, formatSize } from '@/shared/format';
import { parentPath } from '@/shared/paths';
import { restoreItem } from '@/files/trash';
import type { Drive, Entry, TrashItem } from '@/api/types';
import { AppBar } from '@/ui/AppBar';
import { IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/indicators';
import { Sheet, SheetHeader, SheetItem } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** A drive's trash bin: restore or permanently delete what was deleted. */
export default function TrashScreen() {
  const { driveId } = useLocalSearchParams<{ driveId: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === driveId);
  if (!drive) {
    return (
      <View style={{ flex: 1 }}>
        <AppBar title="Deleted files" onBack={() => router.back()} />
        {drives.error ? (
          <EmptyState
            icon="cloud-off-outline"
            title="Couldn't load your spaces"
            body={drives.error}
            action={{ title: 'Try again', onPress: drives.refresh }}
          />
        ) : (
          <Spinner />
        )}
      </View>
    );
  }
  return <TrashBin drive={drive} />;
}

/** Where an item used to live, e.g. "Personal / Documents". */
function locationOf(drive: Drive, item: TrashItem): string {
  return [drive.name, ...parentPath(item.originalPath).split('/').filter(Boolean)].join(' / ');
}

function TrashBin({ drive }: { drive: Drive }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const { data, error, loading, refreshing, refresh, reload } = useTrash(client, drive);
  const [menu, setMenu] = useState<TrashItem | null>(null);
  const [working, setWorking] = useState<Set<string>>(new Set());
  const [emptying, setEmptying] = useState(false);

  const setItemWorking = (key: string, on: boolean) =>
    setWorking((s) => {
      const next = new Set(s);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const restore = async (item: TrashItem) => {
    setMenu(null);
    setItemWorking(item.key, true);
    try {
      const dest = await restoreItem(client, drive, item);
      // Refresh the folder it went back to, and any folders that had to be recreated above it.
      for (let p = parentPath(dest); ; p = parentPath(p)) {
        notifyChanged(client, drive, p);
        if (p === '/') break;
      }
      reload();
    } catch (e) {
      Alert.alert(`Couldn't restore ${item.name}`, errorMessage(e));
    } finally {
      setItemWorking(item.key, false);
    }
  };

  const confirmPurge = (item: TrashItem) => {
    setMenu(null);
    Alert.alert('Delete permanently?', `"${item.name}" will be gone for good. This can't be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setItemWorking(item.key, true);
          try {
            await client.purge(drive, item);
            reload();
          } catch (e) {
            Alert.alert(`Couldn't delete ${item.name}`, errorMessage(e));
          } finally {
            setItemWorking(item.key, false);
          }
        },
      },
    ]);
  };

  const confirmEmpty = () => {
    Alert.alert(
      'Empty trash bin?',
      `Everything deleted from ${drive.name} will be gone for good. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Empty',
          style: 'destructive',
          onPress: async () => {
            setEmptying(true);
            try {
              await client.purge(drive, null);
              reload();
            } catch (e) {
              Alert.alert("Couldn't empty the trash bin", errorMessage(e));
            } finally {
              setEmptying(false);
            }
          },
        },
      ],
    );
  };

  const items = data ?? [];
  const totalSize = items.reduce((s, t) => s + t.size, 0);

  return (
    <View style={{ flex: 1 }}>
      <AppBar
        title="Deleted files"
        subtitle={
          items.length
            ? `${drive.name} · ${items.length} ${items.length === 1 ? 'item' : 'items'} · ${formatSize(totalSize)}`
            : drive.name
        }
        onBack={() => router.back()}
        actions={
          emptying ? (
            <ActivityIndicator color={colors.primary} style={{ marginHorizontal: 12 }} />
          ) : items.length ? (
            <IconButton
              icon="delete-sweep-outline"
              label="Empty trash bin"
              onPress={confirmEmpty}
              color={colors.onSurface}
            />
          ) : null
        }
      />
      {loading ? (
        <Spinner />
      ) : error && !data ? (
        <EmptyState
          icon="cloud-off-outline"
          title="Couldn't open the trash bin"
          body={error}
          action={{ title: 'Try again', onPress: refresh }}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(t) => t.key}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 16 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={[colors.primary as string]}
              progressBackgroundColor={colors.surfaceContainerHigh as string}
            />
          }
          renderItem={({ item }) => (
            <TrashRow
              item={item}
              drive={drive}
              busy={working.has(item.key) || emptying}
              onPress={() => setMenu(item)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon="delete-empty-outline"
              title="Trash bin is empty"
              body={`Files you delete from ${drive.name} end up here.`}
            />
          }
        />
      )}

      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        {menu ? (
          <>
            <SheetHeader
              leading={<FileThumbnail entry={asEntry(menu)} thumb={null} size={40} radius={10} colorized />}
              title={menu.name}
              subtitle={`From ${locationOf(drive, menu)}`}
            />
            <SheetItem icon="restore" label="Restore" onPress={() => restore(menu)} />
            <SheetItem
              icon="delete-forever-outline"
              label="Delete permanently"
              color={colors.error}
              onPress={() => confirmPurge(menu)}
            />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

/** Enough of an Entry to draw its icon. */
function asEntry(item: TrashItem): Entry {
  return {
    name: item.name,
    path: item.originalPath,
    isDir: item.isDir,
    size: item.size,
    modified: item.deleted,
    mime: '',
    etag: '',
    fileId: '',
    permissions: '',
  };
}

/** "Deleted yesterday", "Deleted today at 14:32", "Deleted on 2 Jan". */
function deletedLabel(d: Date | null): string {
  const when = formatDate(d);
  if (!when) return '';
  if (/^\d\d:\d\d$/.test(when)) return `Deleted today at ${when}`;
  if (/^\d/.test(when) && !when.includes('ago')) return `Deleted on ${when}`;
  return `Deleted ${when === 'Just now' || when === 'Yesterday' ? when.toLowerCase() : when}`;
}

function TrashRow({
  item,
  drive,
  busy,
  onPress,
}: {
  item: TrashItem;
  drive: Drive;
  busy: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const details = [item.isDir ? '' : formatSize(item.size), deletedLabel(item.deleted)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      android_ripple={{ color: colors.outlineVariant }}
      style={[styles.row, busy && { opacity: 0.5 }]}
      accessibilityRole="button"
      accessibilityLabel={item.name}
    >
      <FileThumbnail entry={asEntry(item)} thumb={null} size={36} radius={item.isDir ? 10 : 8} colorized />
      <View style={{ flex: 1 }}>
        <Text variant="bodyLarge" numberOfLines={1}>
          {item.name}
        </Text>
        <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>
          {locationOf(drive, item)}
        </Text>
        {details ? (
          <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>
            {details}
          </Text>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={colors.primary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 64,
  },
});

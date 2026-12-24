import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { FileRow } from '@/components/FileItem';
import { useClient } from '@/session/auth';
import { useDrives, useListing } from '@/store/data';
import { driveIcon } from '@/shared/format';
import { parentPath } from '@/shared/paths';
import type { Drive } from '@/api/types';
import { EmptyState, Spinner } from '@/ui/indicators';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { LIST_PRESS_DELAY_MS } from '@/ui/press';

/** A drive and folder; `drive: null` means the list of spaces. */
export type Location = { drive: Drive | null; path: string };

export function parentLocation({ drive, path }: Location): Location {
  return path === '/' ? { drive: null, path: '/' } : { drive, path: parentPath(path) };
}

/** Whether files can be put in this location (not the list of spaces or the "Shared with me" root). */
export function canWriteTo(location: Location): location is { drive: Drive; path: string } {
  const { drive, path } = location;
  return !!drive && !(drive.type === 'virtual' && path === '/');
}

/** Browses spaces and folders to choose a destination. Shows folders only. */
export function FolderPicker({
  location,
  onNavigate,
  exclude,
}: {
  location: Location;
  onNavigate: (to: Location) => void;
  /** Folders that can't be opened, e.g. the ones being moved. */
  exclude?: { driveId: string; paths: string[] };
}) {
  const colors = useColors();
  const client = useClient();
  const drives = useDrives(client);
  const { drive, path } = location;
  const where = drive ? [drive.name, ...path.split('/').filter(Boolean)].join(' / ') : 'Choose a space';

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.location}>
        {drive ? (
          <Pressable
            onPress={() => onNavigate(parentLocation(location))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Up one level"
          >
            <Icon name="arrow-up" color={colors.primary} />
          </Pressable>
        ) : null}
        <Text variant="titleSmall" color={colors.primary} numberOfLines={1} style={{ flex: 1 }}>
          {where}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        {drive ? (
          <FolderList
            drive={drive}
            path={path}
            exclude={exclude?.driveId === drive.id ? exclude.paths : undefined}
            onOpen={(p) => onNavigate({ drive, path: p })}
          />
        ) : drives.data ? (
          <FlatList
            data={drives.data}
            keyExtractor={(d) => d.id}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => onNavigate({ drive: item, path: '/' })}
                unstable_pressDelay={LIST_PRESS_DELAY_MS}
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
    </View>
  );
}

function FolderList({
  drive,
  path,
  exclude,
  onOpen,
}: {
  drive: Drive;
  path: string;
  exclude?: string[];
  onOpen: (path: string) => void;
}) {
  const client = useClient();
  const { data, error, loading, refresh } = useListing(client, drive, path);
  const folders = (data ?? []).filter((e) => e.isDir && !exclude?.includes(e.path));
  if (loading) return <Spinner />;
  if (error && !data)
    return (
      <EmptyState
        icon="cloud-off-outline"
        title="Couldn't open this folder"
        body={error}
        action={{ title: 'Try again', onPress: refresh }}
      />
    );
  return (
    <FlatList
      data={folders}
      keyExtractor={(e) => e.path}
      renderItem={({ item }) => <FileRow entry={item} thumb={null} onPress={(e) => onOpen(e.path)} />}
      ListEmptyComponent={
        <EmptyState icon="folder-outline" title="No folders here" body="You can still choose this folder." />
      }
    />
  );
}

const styles = StyleSheet.create({
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 8,
  },
  driveRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, minHeight: 64 },
  driveIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

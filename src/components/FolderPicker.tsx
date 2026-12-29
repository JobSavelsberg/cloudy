import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { FileRow } from '@/components/FileItem';
import { Loaded } from '@/components/Loaded';
import { useClient } from '@/session/auth';
import { useDrives, useListing } from '@/store/data';
import { driveIcon } from '@/shared/format';
import { parentPath } from '@/shared/paths';
import type { Drive } from '@/api/types';
import { EmptyState } from '@/ui/indicators';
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
        ) : (
          <Loaded state={drives} errorTitle="Couldn't load your spaces">
            {(spaces) => <SpaceList spaces={spaces} onOpen={(space) => onNavigate({ drive: space, path: '/' })} />}
          </Loaded>
        )}
      </View>
    </View>
  );
}

function SpaceList({ spaces, onOpen }: { spaces: Drive[]; onOpen: (space: Drive) => void }) {
  const colors = useColors();
  return (
    <FlatList
      data={spaces}
      keyExtractor={(d) => d.id}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onOpen(item)}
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
  const listing = useListing(client, drive, path);
  return (
    <Loaded state={listing} errorTitle="Couldn't open this folder">
      {(entries) => (
        <FlatList
          data={entries.filter((e) => e.isDir && !exclude?.includes(e.path))}
          keyExtractor={(e) => e.path}
          renderItem={({ item }) => <FileRow entry={item} thumb={null} onPress={(e) => onOpen(e.path)} />}
          ListEmptyComponent={
            <EmptyState icon="folder-outline" title="No folders here" body="You can still choose this folder." />
          }
        />
      )}
    </Loaded>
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

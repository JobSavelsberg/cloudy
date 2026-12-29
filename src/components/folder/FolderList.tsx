import { useCallback, useMemo } from 'react';
import { FlatList, type FlatListProps, RefreshControl, ToastAndroid, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { useSelection } from './useSelection';
import { FileRow, FileTile } from '@/components/FileItem';
import { usePrefs } from '@/files/prefs';
import { itemStatus } from '@/offline/itemStatus';
import { useFirstDownloads, useOffline } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { THUMB_SIZE } from '@/shared/config';
import { type ScreenState, useIsDisconnected } from '@/store/data';
import type { Drive, Entry } from '@/api/types';
import { EmptyState, Spinner } from '@/ui/indicators';
import { useColors } from '@/ui/theme';

const GAP = 8;

/** How many tiles fit next to each other, and how wide they are. */
export function gridSize(width: number, compact: boolean) {
  // Compact fits three columns on a phone; the narrower menu button leaves room for the names
  const [minColumns, idealWidth] = compact ? [3, 128] : [2, 176];
  const columns = Math.max(minColumns, Math.floor((width - 16) / idealWidth));
  return { columns, tileWidth: (width - 16 - (columns - 1) * GAP - 16) / columns };
}

/** Greyed-out items, without a connection: there is nothing on the phone to show for them. */
function explainUnavailable(entry: Entry) {
  const reason = entry.isDir ? 'Nothing in this folder is kept on this phone' : "This file isn't kept on this phone";
  ToastAndroid.show(reason, ToastAndroid.SHORT);
}

type Props = {
  drive: Drive;
  path: string;
  listing: ScreenState<Entry[]>;
  /** What the filter leaves of the listing, sorted. */
  visibleEntries: Entry[] | undefined;
  grid: boolean;
  selection: ReturnType<typeof useSelection>;
  /** Download progress of files being opened or saved, by path. */
  progress: Record<string, number>;
  onPress: (entry: Entry) => void;
  onMenu: (entry: Entry) => void;
  onShowEverything: () => void;
  canCreate: boolean;
  /** From useScrollRestore. */
  listProps: Partial<FlatListProps<Entry>>;
};

/** The files and folders in a folder, as rows or tiles. */
export function FolderList({
  drive,
  path,
  listing,
  visibleEntries,
  grid,
  selection,
  progress,
  onPress,
  onMenu,
  onShowEverything,
  canCreate,
  listProps,
}: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const prefs = usePrefs();
  const index = useOffline();
  const downloads = useFirstDownloads();
  const isDisconnected = useIsDisconnected();
  const { columns, tileWidth } = gridSize(useWindowDimensions().width, prefs.compact);
  const { data: entries, error, loading, refreshing, refresh } = listing;
  const { selecting, toggle, isSelected } = selection;

  const thumbs = useMemo(
    () => new Map((entries ?? []).map((e) => [e.path, client.thumbnail(drive, e, THUMB_SIZE)])),
    [client, drive, entries],
  );

  const onItemPress = useCallback(
    (entry: Entry) => (selecting ? toggle(entry) : onPress(entry)),
    [selecting, toggle, onPress],
  );

  const renderItem = ({ item }: { item: Entry }) => {
    const status = itemStatus({ index, downloads, isDisconnected }, client, drive, item);
    const props = {
      entry: item,
      thumb: thumbs.get(item.path) ?? null,
      progress: progress[item.path] ?? status.progress,
      waiting: status.waiting,
      offline: status.isComplete,
      unavailable: status.isUnavailable,
      onPress: status.isUnavailable && !selecting ? explainUnavailable : onItemPress,
      onMenu,
      onLongPress: toggle,
      selected: isSelected(item),
      showColor: prefs.colorIcons,
      showSize: prefs.showSize,
      showModified: prefs.showModified,
      compact: prefs.compact,
    };
    return grid ? <FileTile {...props} width={tileWidth} /> : <FileRow {...props} />;
  };

  if (loading) return <Spinner />;
  if (error && !entries)
    return (
      <EmptyState
        icon="cloud-off-outline"
        title="Couldn't open this folder"
        body={error}
        action={{ title: 'Try again', onPress: refresh }}
      />
    );
  const isFilteredOut = !!entries?.length && !visibleEntries?.length;
  return (
    <FlatList
      key={`${path}|${grid ? columns : 'list'}`}
      data={visibleEntries}
      {...listProps}
      keyExtractor={(e) => e.path}
      renderItem={renderItem}
      numColumns={grid ? columns : 1}
      columnWrapperStyle={grid ? { gap: GAP } : undefined}
      contentContainerStyle={[
        grid ? { paddingHorizontal: 16, gap: GAP } : null,
        { paddingTop: 4, paddingBottom: insets.bottom + 120 },
      ]}
      ListEmptyComponent={
        isFilteredOut ? (
          <EmptyState
            icon="filter-off-outline"
            title="Nothing matches this filter"
            action={{ title: 'Show everything', onPress: onShowEverything }}
          />
        ) : (
          <EmptyState
            icon="folder-open-outline"
            title="This folder is empty"
            body={canCreate ? 'Upload files or create a folder with the button below.' : undefined}
          />
        )
      }
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          colors={[colors.primary as string]}
          progressBackgroundColor={colors.surfaceContainerHigh as string}
        />
      }
    />
  );
}

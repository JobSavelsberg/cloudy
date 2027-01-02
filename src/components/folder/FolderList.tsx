import { useCallback, useMemo } from 'react';
import { FlatList, type FlatListProps, RefreshControl, ToastAndroid, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { useSelection } from './useSelection';
import { FileRow, FileTile } from '@/components/FileItem';
import { Loaded } from '@/components/Loaded';
import { usePrefs } from '@/files/prefs';
import { type ItemStatus, itemStatus } from '@/offline/itemStatus';
import { useFirstDownloads, useOffline } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { THUMB_SIZE } from '@/shared/config';
import { type ScreenState, useIsDisconnected } from '@/store/data';
import type { Drive, Entry } from '@/api/types';
import { EmptyState } from '@/ui/indicators';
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
  const reason = entry.isDir ? 'Nothing in this folder is on this phone' : "This file isn't on this phone";
  ToastAndroid.show(`${reason}. Use “Keep on this phone” while you're online`, ToastAndroid.LONG);
}

/** Said when opening a cached file: it works now, but may not next time. Tiles have no room for the note. */
function explainCached() {
  ToastAndroid.show('Cached copy. To always have it, use “Keep on this phone”', ToastAndroid.LONG);
}

const cachedNote = (entry: Entry) => (entry.isDir ? 'Cached files inside' : 'Cached on this phone');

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
  const { data: entries, refreshing, refresh } = listing;
  const { selecting, toggle, isSelected } = selection;

  const thumbs = useMemo(
    () => new Map((entries ?? []).map((e) => [e.path, client.thumbnail(drive, e, THUMB_SIZE)])),
    [client, drive, entries],
  );

  const onItemPress = useCallback(
    (entry: Entry) => (selecting ? toggle(entry) : onPress(entry)),
    [selecting, toggle, onPress],
  );

  const onCachedPress = (entry: Entry) => {
    if (!selecting && !entry.isDir) explainCached();
    onItemPress(entry);
  };
  const pressHandler = ({ isUnavailable, isCached }: ItemStatus) => {
    if (isUnavailable && !selecting) return explainUnavailable;
    return isCached ? onCachedPress : onItemPress;
  };

  const renderItem = ({ item }: { item: Entry }) => {
    const status = itemStatus({ index, downloads, isDisconnected }, client, drive, item);
    const props = {
      entry: item,
      thumb: thumbs.get(item.path) ?? null,
      progress: progress[item.path] ?? status.progress,
      waiting: status.waiting,
      offline: status.isComplete,
      unavailable: status.isUnavailable,
      note: status.isCached ? cachedNote(item) : undefined,
      onPress: pressHandler(status),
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

  const isFilteredOut = !!entries?.length && !visibleEntries?.length;
  const list = (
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
  return (
    <Loaded state={listing} errorTitle="Couldn't open this folder">
      {() => list}
    </Loaded>
  );
}

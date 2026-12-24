import { router, useIsFocused } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import {
  FlatList,
  Keyboard,
  ToastAndroid,
  BackHandler,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileRow, FileTile } from '@/components/FileItem';
import { Breadcrumbs } from '@/components/folder/Breadcrumbs';
import { type ItemAction, ItemMenu } from '@/components/folder/ItemMenu';
import { type SelectionAction, SelectionBar } from '@/components/folder/SelectionBar';
import { useFileActions } from '@/components/folder/useFileActions';
import { useScrollRestore } from '@/components/folder/useScrollRestore';
import { useSelection } from '@/components/folder/useSelection';
import { ViewOptions } from '@/components/folder/ViewOptions';
import { SearchResultRow } from '@/components/SearchResultRow';
import { type Transfer, TransferDialog } from '@/components/TransferDialog';
import { UploadBar } from '@/components/UploadBar';
import { pickFiles } from '@/files/actions';
import { arrange, type TypeFilter } from '@/files/arrange';
import { useClient } from '@/session/auth';
import { THUMB_SIZE } from '@/shared/config';
import { hasSavedListing, notifyChanged, useListing, useIsDisconnected } from '@/store/data';
import { hasOfflineInside, offlineState, useFirstDownloads, useOffline } from '@/offline/offline';
import { offlineKey } from '@/offline/offlineIndex';
import { baseName, invalidNameReason, joinPath, parentPath } from '@/shared/paths';
import { usePrefs } from '@/files/prefs';
import { useSearch } from '@/files/search';
import { selectionSummary } from '@/files/selection';
import type { Drive, Entry, SearchResult } from '@/api/types';
import { useUploads } from '@/files/uploads';
import { AppBar } from '@/ui/AppBar';
import { Fab, IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/indicators';
import { PromptDialog } from '@/ui/PromptDialog';
import { Sheet, SheetItem } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

// Remembered for the session, so the choice sticks while moving between folders.
let preferGrid = false;

type Dialog = { kind: 'mkdir' } | { kind: 'rename'; entry: Entry } | null;

type Props = {
  drive: Drive;
  initialPath: string;
  /** On the home screen there is nothing to go back to from the drive root. */
  isHome?: boolean;
  /** Extra app bar button, after the view options. */
  headerAction?: ReactNode;
};

/** A browsable drive: folder listing, search, uploads and file actions. */
export function Folder({ drive, initialPath, isHome = false, headerAction }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height: screenHeight } = useWindowDimensions();
  const client = useClient();
  const uploads = useUploads();

  // Internal path stack — folder taps push here instead of navigating to a new screen.
  const [pathStack, setPathStack] = useState([initialPath]);
  const path = pathStack[pathStack.length - 1];
  const isRoot = path === '/';
  const canGoUp = pathStack.length > 1;

  const { data: entries, error, loading, refreshing, refresh, reload } = useListing(client, drive, path);
  const disconnected = useIsDisconnected();
  const offline = useOffline();
  const firstDownloads = useFirstDownloads();
  const [grid, setGrid] = useState(preferGrid);
  const prefs = usePrefs();
  // Not saved: a filter is for finding something now, and would be confusing in another folder tomorrow
  const [filter, setFilter] = useState<TypeFilter>('all');
  // Height of the search bar and the view options button beside it
  const searchBarHeight = prefs.compact ? 40 : 48;
  const visibleEntries = useMemo(() => (entries ? arrange(entries, prefs, filter) : entries), [entries, prefs, filter]);
  const [menu, setMenu] = useState<Entry | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  const [viewMenu, setViewMenu] = useState(false);
  const [selectMenu, setSelectMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);

  // Inline search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const search = useSearch(client, searchOpen ? searchQuery : '', drive, isRoot ? undefined : path);

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery('');
  }

  const canCreate = !(drive.type === 'virtual' && isRoot);

  // Compact fits three columns on a phone; the narrower menu button leaves room for the names
  const columns = prefs.compact
    ? Math.max(3, Math.floor((width - 16) / 128))
    : Math.max(2, Math.floor((width - 16) / 176));
  const tileWidth = (width - 16 - (columns - 1) * 8 - 16) / columns;

  const scroll = useScrollRestore(path, screenHeight, grid ? columns : 1);
  const { leave } = scroll;
  const enterFolder = useCallback(
    (target: string) => {
      leave(target);
      setPathStack((p) => [...p, target]);
    },
    [leave],
  );
  const selection = useSelection(path, entries, visibleEntries);
  const { selected, selecting, toggle: toggleSelect, clear: clearSelection } = selection;
  const actions = useFileActions(client, drive, reload);
  const { open } = actions; // stable, unlike `actions` itself, which changes as progress ticks

  function goBack() {
    if (searchOpen) {
      closeSearch();
    } else if (canGoUp) {
      scroll.restore(pathStack[pathStack.length - 2]);
      setPathStack((p) => p.slice(0, -1));
    } else {
      router.back();
    }
  }

  // Screens opened over this one (trash, search) leave it mounted; their back presses aren't ours.
  const focused = useIsFocused();
  const onHardwareBack = useEffectEvent(() => {
    if (!focused) return false;
    if (selecting) {
      clearSelection();
      return true;
    }
    if (!searchOpen && !canGoUp) return false;
    goBack();
    return true;
  });
  // The system swallows the back press that dismisses the keyboard, so BackHandler never sees it.
  // An empty search closes right away; with a query the results stay until the next back press.
  const onKeyboardHide = useEffectEvent(() => {
    if (focused && searchOpen && !searchQuery.trim()) closeSearch();
  });
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', onHardwareBack);
    const keyboard = Keyboard.addListener('keyboardDidHide', onKeyboardHide);
    return () => {
      back.remove();
      keyboard.remove();
    };
  }, []);

  const onPress = useCallback(
    (entry: Entry) => {
      if (selecting) toggleSelect(entry);
      else if (entry.isDir) enterFolder(entry.path);
      else open(entry);
    },
    [open, enterFolder, selecting, toggleSelect],
  );

  // Greyed-out items, without a connection: there is nothing on the phone to show for them
  const onUnavailable = useCallback(
    (entry: Entry) =>
      ToastAndroid.show(
        entry.isDir ? 'Nothing in this folder is kept on this phone' : "This file isn't kept on this phone",
        ToastAndroid.SHORT,
      ),
    [],
  );

  function onSearchResultPress(result: SearchResult) {
    if (result.isDir) {
      closeSearch();
      enterFolder(result.path);
    } else {
      open(result);
    }
  }

  function goToContainingFolder(result: SearchResult) {
    const parent = result.path.slice(0, result.path.lastIndexOf('/')) || '/';
    closeSearch();
    setPathStack([parent]);
  }

  const upload = async () => {
    setAddMenu(false);
    const files = await pickFiles();
    uploads.enqueue(client, drive, path, files);
  };

  const onItemAction = (action: ItemAction, entry: Entry) => {
    if (action === 'open') onPress(entry);
    else if (action === 'share') void actions.share(entry);
    else if (action === 'save') void actions.save(entry);
    else if (action === 'offline') {
      const state = offlineState(offline, client, drive, entry);
      if (state.isKeptDirectly) actions.setOffline(entry, false);
      // Kept by a folder above it: turning it off here would come back with that folder's next sync
      else if (state.keptByFolder)
        ToastAndroid.show(`Kept on this phone with the folder “${state.keptByFolder}”`, ToastAndroid.SHORT);
      else actions.setOffline(entry, true);
    } else if (action === 'rename') setDialog({ kind: 'rename', entry });
    else if (action === 'delete') actions.confirmDelete([entry]);
    else setTransfer({ mode: action, drive, entries: [entry] });
  };

  const onSelectionAction = (action: SelectionAction) => {
    const items = selected;
    if (action === 'delete') return actions.confirmDelete(items, clearSelection);
    clearSelection();
    if (action === 'save') void actions.saveMany(items);
    else if (action === 'rename') setDialog({ kind: 'rename', entry: items[0] });
    else setTransfer({ mode: action, drive, entries: items });
  };

  const names = useMemo(() => new Set((entries ?? []).map((e) => e.name.toLowerCase())), [entries]);
  const validateNew = (exclude?: string) => (v: string) =>
    invalidNameReason(v) ??
    (v.toLowerCase() !== exclude?.toLowerCase() && names.has(v.toLowerCase()) ? 'That name is already taken' : null);

  const thumbs = useMemo(() => {
    const map = new Map<string, ReturnType<typeof client.thumbnail>>();
    for (const e of entries ?? []) map.set(e.path, client.thumbnail(drive, e, THUMB_SIZE));
    return map;
  }, [client, drive, entries]);

  const renderItem = ({ item }: { item: Entry }) => {
    const state = offlineState(offline, client, drive, item);
    // Offline, a folder only looks open if there's something in it to open; a file, if it's kept
    const unavailable =
      disconnected &&
      (item.isDir
        ? !(
            (state.isKept || hasOfflineInside(offline, client, drive, item.path)) &&
            hasSavedListing(client, drive, item.path)
          )
        : !state.isComplete);
    // Asked for and not complete yet: a ring, paused while nothing comes in
    const isIncomplete = state.isKeptDirectly && !state.isComplete;
    const download = isIncomplete ? firstDownloads[offlineKey(client.server, drive.id, item)] : undefined;
    const waitingFor = disconnected ? 'Waiting for a connection' : 'Waiting to download';
    const isWaiting = isIncomplete && (disconnected || !download?.isRunning);
    const props = {
      entry: item,
      thumb: thumbs.get(item.path) ?? null,
      progress: actions.progress[item.path] ?? (isIncomplete ? (download?.progress ?? 0) : undefined),
      waiting: isWaiting ? waitingFor : undefined,
      offline: state.isComplete,
      unavailable,
      onPress: unavailable && !selecting ? onUnavailable : onPress,
      onMenu: setMenu,
      onLongPress: toggleSelect,
      selected: selection.isSelected(item),
      showColor: prefs.colorIcons,
      showSize: prefs.showSize,
      showModified: prefs.showModified,
      compact: prefs.compact,
    };
    return grid ? <FileTile {...props} width={tileWidth} /> : <FileRow {...props} />;
  };

  const renderSearchResult = ({ item }: { item: SearchResult }) => (
    <SearchResultRow
      result={item}
      query={searchQuery}
      location={[drive.name, ...parentPath(item.path).split('/').filter(Boolean)].join(' › ')}
      thumb={client.thumbnail(drive, item, THUMB_SIZE)}
      colorized={prefs.colorIcons}
      onPress={onSearchResultPress}
      onFolder={goToContainingFolder}
    />
  );

  return (
    <View style={{ flex: 1 }}>
      {searchOpen ? (
        <View style={{ paddingTop: insets.top, backgroundColor: colors.surface }}>
          <View style={styles.searchTopBar}>
            <IconButton icon="arrow-left" label="Close search" onPress={goBack} color={colors.onSurface} />
            <TextInput
              style={[styles.searchInput, { color: colors.onSurface as string }]}
              placeholder={`Search in ${isRoot ? drive.name : baseName(path)}`}
              placeholderTextColor={colors.onSurfaceVariant as string}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 ? (
              <IconButton icon="close" label="Clear" onPress={() => setSearchQuery('')} color={colors.onSurface} />
            ) : (
              <View style={{ width: 48 }} />
            )}
          </View>
        </View>
      ) : selecting ? (
        <AppBar
          title={`${selected.length} selected`}
          subtitle={selectionSummary(selected)}
          onBack={clearSelection}
          backIcon="close"
          actions={
            <IconButton
              icon="dots-vertical"
              label="More selection options"
              onPress={() => setSelectMenu(true)}
              color={colors.onSurface}
            />
          }
        />
      ) : (
        <>
          <AppBar
            title={
              <Breadcrumbs
                drive={drive}
                path={path}
                onNavigate={(p) => {
                  scroll.restore(p);
                  setPathStack((stack) => {
                    const i = stack.indexOf(p);
                    return i >= 0 ? stack.slice(0, i + 1) : [p];
                  });
                }}
              />
            }
            onBack={isHome && !canGoUp ? undefined : goBack}
            actions={
              <>
                <IconButton
                  icon={grid ? 'view-list-outline' : 'view-grid-outline'}
                  label={grid ? 'Show as list' : 'Show as grid'}
                  onPress={() => setGrid((g) => (preferGrid = !g))}
                />
                {headerAction}
              </>
            }
          />
        </>
      )}

      {searchOpen ? (
        !search.active ? (
          <EmptyState
            top
            icon="magnify"
            title={`Search in ${isRoot ? drive.name : baseName(path)}`}
            body="Finds names and text inside documents, including scans and photos."
          />
        ) : search.error ? (
          <EmptyState top icon="cloud-off-outline" title="Search failed" body={search.error} />
        ) : search.loading && !search.results.length ? (
          <Spinner />
        ) : search.results.length === 0 ? (
          <EmptyState top icon="file-search-outline" title="No results" body={`Nothing matched "${searchQuery}"`} />
        ) : (
          <FlatList
            data={search.results}
            keyExtractor={(r) => r.path}
            renderItem={renderSearchResult}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 16 }}
          />
        )
      ) : (
        <>
          <View style={styles.searchRow}>
            <Pressable
              onPress={() => {
                clearSelection();
                setSearchOpen(true);
              }}
              style={[
                styles.searchPill,
                {
                  height: searchBarHeight,
                  borderRadius: searchBarHeight / 2,
                  backgroundColor: colors.surfaceContainerHigh,
                },
              ]}
              accessibilityRole="search"
              accessibilityLabel="Search"
            >
              <Icon name="magnify" size={20} color={colors.onSurfaceVariant} />
              {/* Just "Search": the folder's name is already in the title right above */}
              <Text variant="bodyLarge" color={colors.onSurfaceVariant}>
                Search
              </Text>
            </Pressable>
            {/* Sorting and filters sit with search: they all change which files you see and in what order */}
            <Pressable
              onPress={() => setViewMenu(true)}
              // Tinted while a filter hides files, so an emptier folder doesn't look like lost files
              style={[
                styles.searchSide,
                {
                  width: searchBarHeight,
                  height: searchBarHeight,
                  borderRadius: searchBarHeight / 2,
                  backgroundColor: filter === 'all' ? colors.surfaceContainerHigh : colors.secondaryContainer,
                },
              ]}
              android_ripple={{ color: colors.onSurfaceVariant, borderless: true, radius: searchBarHeight / 2 }}
              accessibilityRole="button"
              accessibilityLabel="View options"
            >
              <Icon name="tune-variant" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          {disconnected ? (
            <View
              style={[styles.offlineBanner, { backgroundColor: colors.surfaceContainerHigh }]}
              accessibilityRole="alert"
            >
              <Icon name="cloud-off-outline" size={18} color={colors.onSurfaceVariant} />
              <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={{ flex: 1 }}>
                {"Offline. Showing what's saved on this phone."}
              </Text>
            </View>
          ) : null}

          {loading ? (
            <Spinner />
          ) : error && !entries ? (
            <EmptyState
              icon="cloud-off-outline"
              title="Couldn't open this folder"
              body={error}
              action={{ title: 'Try again', onPress: refresh }}
            />
          ) : (
            <FlatList
              key={`${path}|${grid ? columns : 'list'}`}
              data={visibleEntries}
              {...scroll.listProps}
              keyExtractor={(e) => e.path}
              renderItem={renderItem}
              numColumns={grid ? columns : 1}
              columnWrapperStyle={grid ? { gap: 8 } : undefined}
              contentContainerStyle={[
                grid ? { paddingHorizontal: 16, gap: 8 } : null,
                { paddingTop: 4, paddingBottom: insets.bottom + 120 },
              ]}
              ListEmptyComponent={
                filter !== 'all' && entries?.length ? (
                  <EmptyState
                    icon="filter-off-outline"
                    title="Nothing matches this filter"
                    action={{ title: 'Show everything', onPress: () => setFilter('all') }}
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
          )}
        </>
      )}

      {selecting && !searchOpen ? (
        <SelectionBar selected={selected} onAction={onSelectionAction} />
      ) : !searchOpen ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
          <UploadBar />
          {canCreate ? (
            <View style={{ alignSelf: 'flex-end' }}>
              <Fab icon="plus" label="New" onPress={() => setAddMenu(true)} />
            </View>
          ) : null}
        </View>
      ) : null}

      <ViewOptions visible={viewMenu} onClose={() => setViewMenu(false)} filter={filter} onFilter={setFilter} />

      <Sheet visible={selectMenu} onClose={() => setSelectMenu(false)}>
        <SheetItem
          icon="select-all"
          label="Select all"
          onPress={() => {
            selection.selectAll();
            setSelectMenu(false);
          }}
        />
        <SheetItem
          icon="select-inverse"
          label="Select inverse"
          onPress={() => {
            selection.selectInverse();
            setSelectMenu(false);
          }}
        />
      </Sheet>

      <Sheet visible={addMenu} onClose={() => setAddMenu(false)}>
        <SheetItem icon="upload-outline" label="Upload files" onPress={upload} />
        <SheetItem
          icon="folder-plus-outline"
          label="New folder"
          onPress={() => {
            setAddMenu(false);
            setDialog({ kind: 'mkdir' });
          }}
        />
      </Sheet>

      <ItemMenu
        entry={menu}
        drive={drive}
        offline={menu ? offlineState(offline, client, drive, menu) : undefined}
        onClose={() => setMenu(null)}
        onAction={onItemAction}
      />

      <TransferDialog transfer={transfer} onClose={() => setTransfer(null)} />
      <PromptDialog
        visible={dialog?.kind === 'mkdir'}
        title="New folder"
        confirmLabel="Create"
        validate={validateNew()}
        onCancel={() => setDialog(null)}
        onConfirm={async (name) => {
          await client.mkdir(drive, joinPath(path, name));
          setDialog(null);
          notifyChanged(client, drive, path);
        }}
      />
      <PromptDialog
        visible={dialog?.kind === 'rename'}
        title="Rename"
        initialValue={dialog?.kind === 'rename' ? dialog.entry.name : ''}
        confirmLabel="Rename"
        validate={validateNew(dialog?.kind === 'rename' ? dialog.entry.name : undefined)}
        onCancel={() => setDialog(null)}
        onConfirm={async (name) => {
          if (dialog?.kind !== 'rename') return;
          if (name !== dialog.entry.name) await client.rename(drive, dialog.entry, name);
          setDialog(null);
          notifyChanged(client, drive, path);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  details: {
    paddingHorizontal: 24,
    paddingBottom: 12,
    marginBottom: 4,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailRow: { flexDirection: 'row', gap: 16 },
  detailLabel: { width: 112 },
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0, gap: 16 },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  barAction: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 16 },
  crumbScroll: { flexGrow: 0 },
  crumbContent: { flexDirection: 'row', alignItems: 'center' },
  crumbSegment: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  searchRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 8 },
  searchPill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  searchSide: { alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 32,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
  searchTopBar: { height: 64, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
});

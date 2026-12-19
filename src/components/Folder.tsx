import { router, useIsFocused } from 'expo-router';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, type ColorValue, ToastAndroid, FlatList, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileRow, FileTile } from '@/components/FileItem';
import { SearchResultRow } from '@/components/SearchResultRow';
import { chooseSaveFolder, folderLabel, openEntry, pickFiles, saveEntry, shareEntry } from '@/lib/actions';
import { useClient } from '@/lib/auth';
import { THUMB_SIZE } from '@/lib/config';
import { errorMessage, notifyChanged, useListing } from '@/lib/data';
import { arrange, type SortKey, type TypeFilter } from '@/lib/arrange';
import { fileIcon, formatDateTime, formatSize, type IconName } from '@/lib/format';
import { baseName, invalidNameReason, joinPath, parentPath } from '@/lib/paths';
import type { Drive, Entry, SearchResult } from '@/lib/types';
import { getPrefs, setPref, usePrefs } from '@/lib/prefs';
import { useSearch } from '@/lib/search';
import { useUploads } from '@/lib/uploads';
import { UploadBar } from '@/components/UploadBar';
import { AppBar } from '@/ui/AppBar';
import { Fab, IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/misc';
import { type Transfer, TransferDialog } from '@/components/TransferDialog';
import { PromptDialog } from '@/ui/PromptDialog';
import { Sheet, SheetHeader, SheetItem, SheetLabel, SheetToggle } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

// Remembered for the session, so the choice sticks while moving between folders.
let preferGrid = false;

/** `order`: how each sort reads in its natural direction, then reversed. */
const SORTS: { key: SortKey; label: string; icon: IconName; order: [string, string] }[] = [
  { key: 'name', label: 'Name', icon: 'sort-alphabetical-ascending', order: ['A–Z', 'Z–A'] },
  { key: 'modified', label: 'Date modified', icon: 'clock-outline', order: ['Newest first', 'Oldest first'] },
  { key: 'size', label: 'Size', icon: 'sort-numeric-descending', order: ['Largest first', 'Smallest first'] },
];
const FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'folders', label: 'Folders' },
  { key: 'images', label: 'Images' },
  { key: 'media', label: 'Audio & video' },
  { key: 'documents', label: 'Documents' },
];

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

  // Where each folder up the stack was scrolled to, so going back up returns to the same spot.
  // The live position is a ref (it changes every frame); it's copied into state when leaving a folder.
  const scrollY = useRef(0);
  // Set when going back up; cleared once the list has actually scrolled there (rows are drawn in batches)
  const restoreTo = useRef(0);
  const list = useRef<FlatList<Entry>>(null);
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const enter = useCallback(
    (target: string) => {
      setOffsets((o) => {
        const { [target]: _, ...rest } = o; // a folder opened afresh starts at the top
        return { ...rest, [path]: scrollY.current };
      });
      scrollY.current = 0;
      restoreTo.current = 0;
      setPathStack((p) => [...p, target]);
    },
    [path],
  );

  const { data: entries, error, loading, refreshing, refresh, reload } = useListing(client, drive, path);

  const [grid, setGrid] = useState(preferGrid);
  const prefs = usePrefs();
  // Not saved: a filter is for finding something now, and would be confusing in another folder tomorrow
  const [filter, setFilter] = useState<TypeFilter>('all');
  // Height of the search bar and the view options button beside it
  const bar = prefs.compact ? 40 : 48;
  const shown = useMemo(() => (entries ? arrange(entries, prefs, filter) : entries), [entries, prefs, filter]);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [menu, setMenu] = useState<Entry | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  const [viewMenu, setViewMenu] = useState(false);
  const [selectMenu, setSelectMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);

  // Selected paths belong to the folder they were picked in; elsewhere, and for items that went away, nothing is selected.
  const [selection, setSelection] = useState<{ path: string; items: ReadonlySet<string> }>({ path: '', items: new Set() });
  const selected = useMemo(
    () => (selection.path === path ? (entries ?? []).filter((e) => selection.items.has(e.path)) : []),
    [selection, path, entries],
  );
  const selecting = selected.length > 0;
  const clearSelection = () => setSelection({ path: '', items: new Set() });
  const toggleSelect = useCallback(
    (entry: Entry) =>
      setSelection((s) => {
        const items = new Set(s.path === path ? s.items : []);
        if (items.has(entry.path)) items.delete(entry.path);
        else items.add(entry.path);
        return { path, items };
      }),
    [path],
  );
  const selectAll = () => setSelection({ path, items: new Set((shown ?? []).map((e) => e.path)) });
  const selectInverse = () => {
    const now = new Set(selected.map((e) => e.path));
    setSelection({ path, items: new Set((shown ?? []).filter((e) => !now.has(e.path)).map((e) => e.path)) });
  };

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
  const columns = prefs.compact ? Math.max(3, Math.floor((width - 16) / 128)) : Math.max(2, Math.floor((width - 16) / 176));
  const tileWidth = (width - 16 - (columns - 1) * 8 - 16) / columns;

  function goBack() {
    if (searchOpen) {
      closeSearch();
    } else if (canGoUp) {
      scrollY.current = restoreTo.current = offsets[pathStack[pathStack.length - 2]] ?? 0;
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

  // Paths with a download in flight; a ref so onPress stays stable while progress ticks.
  const busy = useRef(new Set<string>());
  const withProgress = useCallback(
    async (entry: Entry, fn: (onProgress: (p: number) => void) => Promise<void>) => {
      if (busy.current.has(entry.path)) return;
      busy.current.add(entry.path);
      setProgress((p) => ({ ...p, [entry.path]: 0 }));
      let lastTick = 0;
      try {
        await fn((value) => {
          const now = Date.now();
          if (now - lastTick < 100 && value < 1) return;
          lastTick = now;
          setProgress((p) => (entry.path in p ? { ...p, [entry.path]: value } : p));
        });
      } finally {
        busy.current.delete(entry.path);
        setProgress(({ [entry.path]: _, ...rest }) => rest);
      }
    },
    [],
  );

  const onPress = useCallback(
    (entry: Entry) => {
      if (selecting) toggleSelect(entry);
      else if (entry.isDir) enter(entry.path);
      else withProgress(entry, (p) => openEntry(client, drive, entry, p));
    },
    [client, drive, withProgress, enter, selecting, toggleSelect],
  );

  function onSearchResultPress(result: SearchResult) {
    if (result.isDir) {
      closeSearch();
      enter(result.path);
    } else {
      withProgress(result, (p) => openEntry(client, drive, result, p));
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

  const confirmDelete = (entry: Entry) => {
    setMenu(null);
    Alert.alert(
      `Delete ${entry.isDir ? 'folder' : 'file'}?`,
      `"${entry.name}" will be moved to the trash bin of ${drive.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await client.remove(drive, entry);
              reload();
            } catch (e) {
              Alert.alert(`Couldn't delete ${entry.name}`, errorMessage(e));
            }
          },
        },
      ],
    );
  };

  const deleteSelected = () => {
    const items = selected;
    Alert.alert(
      items.length === 1 ? `Delete ${items[0].isDir ? 'folder' : 'file'}?` : `Delete ${items.length} items?`,
      items.length === 1 ? `"${items[0].name}" will be moved to the trash bin of ${drive.name}.` : `They will be moved to the trash bin of ${drive.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            clearSelection();
            let current = items[0];
            try {
              for (const entry of items) {
                current = entry;
                await client.remove(drive, entry);
              }
            } catch (e) {
              Alert.alert(`Couldn't delete ${current.name}`, errorMessage(e));
            } finally {
              reload();
            }
          },
        },
      ],
    );
  };

  // Files only: saving a folder needs a zip (#17). One at a time, each with its own progress ring.
  const saveSelected = async () => {
    const files = selected.filter((e) => !e.isDir);
    clearSelection();
    if (!getPrefs().saveFolder && !(await chooseSaveFolder())) return;
    let saved = 0;
    for (const file of files) {
      await withProgress(file, async (p) => {
        if (await saveEntry(client, drive, file, p, true)) saved++;
      });
    }
    if (saved) ToastAndroid.show(`Saved ${saved === 1 ? files[0].name : `${saved} files`} to ${folderLabel(getPrefs().saveFolder)}`, ToastAndroid.SHORT);
  };

  const names = useMemo(() => new Set((entries ?? []).map((e) => e.name.toLowerCase())), [entries]);
  const validateNew = (exclude?: string) => (v: string) =>
    invalidNameReason(v) ?? (v.toLowerCase() !== exclude?.toLowerCase() && names.has(v.toLowerCase()) ? 'That name is already taken' : null);

  const thumbs = useMemo(() => {
    const map = new Map<string, ReturnType<typeof client.thumbnail>>();
    for (const e of entries ?? []) map.set(e.path, client.thumbnail(drive, e, THUMB_SIZE));
    return map;
  }, [client, drive, entries]);

  const renderItem = ({ item }: { item: Entry }) => {
    const props = {
      entry: item,
      thumb: thumbs.get(item.path) ?? null,
      progress: progress[item.path],
      // Checked on each render: cheap, and it picks up a download as soon as its ring goes away
      downloaded: !item.isDir && client.isDownloaded(drive, item),
      onPress,
      onMenu: setMenu,
      onLongPress: toggleSelect,
      selected: selecting ? selection.items.has(item.path) : undefined,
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
      ) : (
        selecting ? (
          <AppBar
            title={`${selected.length} selected`}
            subtitle={summary(selected)}
            onBack={clearSelection}
            backIcon="close"
            actions={
              <IconButton icon="dots-vertical" label="More selection options" onPress={() => setSelectMenu(true)} color={colors.onSurface} />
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
                  scrollY.current = restoreTo.current = offsets[p] ?? 0;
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
        )
      )}

      {searchOpen ? (
        !search.active ? (
          <EmptyState top icon="magnify" title={`Search in ${isRoot ? drive.name : baseName(path)}`} body="Finds names and text inside documents, including scans and photos." />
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
              style={[styles.searchPill, { height: bar, borderRadius: bar / 2, backgroundColor: colors.surfaceContainerHigh }]}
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
              style={[styles.searchSide, { width: bar, height: bar, borderRadius: bar / 2, backgroundColor: filter === 'all' ? colors.surfaceContainerHigh : colors.secondaryContainer }]}
              android_ripple={{ color: colors.onSurfaceVariant, borderless: true, radius: bar / 2 }}
              accessibilityRole="button"
              accessibilityLabel="View options"
            >
              <Icon name="tune-variant" size={22} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          {loading ? (
            <Spinner />
          ) : error && !entries ? (
            <EmptyState icon="cloud-off-outline" title="Couldn't open this folder" body={error} action={{ title: 'Try again', onPress: refresh }} />
          ) : (
            <FlatList
              key={`${path}|${grid ? columns : 'list'}`}
              data={shown}
              ref={list}
              // Going back: draw enough rows up front to reach the saved spot (rows are at least 48dp)
              initialNumToRender={offsets[path] ? Math.ceil((offsets[path] + screenHeight) / 48) * (grid ? columns : 1) : undefined}
              onContentSizeChange={() => {
                // Retried as each batch of rows arrives, until the scroll reaches the spot
                if (restoreTo.current) list.current?.scrollToOffset({ offset: restoreTo.current, animated: false });
              }}
              onScrollBeginDrag={() => {
                restoreTo.current = 0; // the user took over
              }}
              onScroll={(e) => {
                scrollY.current = e.nativeEvent.contentOffset.y;
                if (Math.abs(scrollY.current - restoreTo.current) < 2) restoreTo.current = 0;
              }}
              scrollEventThrottle={100}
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
        <View style={[styles.actionBar, { paddingBottom: insets.bottom + 8, backgroundColor: colors.surfaceContainer }]}>
          <BarAction icon="download-outline" label="Save" disabled={!selected.some((e) => !e.isDir)} onPress={saveSelected} />
          <BarAction icon="content-copy" label="Copy" onPress={() => { setTransfer({ mode: 'copy', drive, entries: selected }); clearSelection(); }} />
          <BarAction icon="folder-move-outline" label="Move" onPress={() => { setTransfer({ mode: 'move', drive, entries: selected }); clearSelection(); }} />
          {selected.length === 1 ? (
            <BarAction icon="pencil-outline" label="Rename" onPress={() => { setDialog({ kind: 'rename', entry: selected[0] }); clearSelection(); }} />
          ) : null}
          <BarAction icon="delete-outline" label="Delete" color={colors.error} onPress={deleteSelected} />
        </View>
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

      <Sheet visible={viewMenu} onClose={() => setViewMenu(false)}>
        <SheetLabel>Sort by</SheetLabel>
        {SORTS.map((s) => {
          const active = prefs.sort === s.key;
          return (
            <SheetToggle
              key={s.key}
              icon={s.icon}
              label={s.label}
              value={active}
              // Tap the active sort again to flip its direction
              detail={active ? s.order[prefs.reverse ? 1 : 0] : undefined}
              checkIcon={prefs.reverse ? 'arrow-up' : 'arrow-down'}
              onPress={() => {
                if (active) setPref('reverse', !prefs.reverse);
                else {
                  setPref('sort', s.key);
                  setPref('reverse', false);
                }
              }}
            />
          );
        })}
        <SheetToggle icon="folder-outline" label="Folders first" value={prefs.foldersFirst} onPress={() => setPref('foldersFirst', !prefs.foldersFirst)} />
        <SheetLabel>Show</SheetLabel>
        <View style={styles.chips}>
          {FILTERS.map((x) => (
            <Chip key={x.key} label={x.label} selected={filter === x.key} onPress={() => setFilter(x.key)} />
          ))}
        </View>
      </Sheet>

      <Sheet visible={selectMenu} onClose={() => setSelectMenu(false)}>
        <SheetItem icon="select-all" label="Select all" onPress={() => { selectAll(); setSelectMenu(false); }} />
        <SheetItem icon="select-inverse" label="Select inverse" onPress={() => { selectInverse(); setSelectMenu(false); }} />
      </Sheet>

      <Sheet visible={addMenu} onClose={() => setAddMenu(false)}>
        <SheetItem icon="upload-outline" label="Upload files" onPress={upload} />
        <SheetItem icon="folder-plus-outline" label="New folder" onPress={() => { setAddMenu(false); setDialog({ kind: 'mkdir' }); }} />
      </Sheet>

      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        {menu ? (
          <>
            <SheetHeader
              leading={<Icon name={fileIcon(menu.name, menu.mime, menu.isDir)} color={colors.onSurfaceVariant} />}
              title={menu.name}
            />
            <Details
              rows={[
                ['Modified', formatDateTime(menu.modified)],
                ['Size', menu.isDir || menu.size < 1000 ? (menu.size ? formatSize(menu.size) : '') : `${formatSize(menu.size)} (${menu.size.toLocaleString('en')} bytes)`],
                ['Location', [drive.name, ...parentPath(menu.path).split('/').filter(Boolean)].join(' › ')],
                ['On this device', !menu.isDir && client.isDownloaded(drive, menu) ? 'Yes, opens without downloading' : ''],
              ]}
            />
            <SheetItem icon={menu.isDir ? 'folder-open-outline' : 'open-in-new'} label="Open" onPress={() => { setMenu(null); onPress(menu); }} />
            {!menu.isDir ? (
              <SheetItem
                icon="share-variant-outline"
                label="Share file"
                onPress={() => { const entry = menu; setMenu(null); withProgress(entry, (p) => shareEntry(client, drive, entry, p)); }}
              />
            ) : null}
            {!menu.isDir ? (
              <SheetItem
                icon="download-outline"
                label="Save to device"
                onPress={() => { const entry = menu; setMenu(null); withProgress(entry, async (p) => void (await saveEntry(client, drive, entry, p))); }}
              />
            ) : null}
            <SheetItem icon="pencil-outline" label="Rename" onPress={() => { setDialog({ kind: 'rename', entry: menu }); setMenu(null); }} />
            <SheetItem icon="folder-move-outline" label="Move to" onPress={() => { setTransfer({ mode: 'move', drive, entries: [menu] }); setMenu(null); }} />
            <SheetItem icon="content-copy" label="Copy to" onPress={() => { setTransfer({ mode: 'copy', drive, entries: [menu] }); setMenu(null); }} />
            <SheetItem icon="delete-outline" label="Delete" color={colors.error} onPress={() => confirmDelete(menu)} />
          </>
        ) : null}
      </Sheet>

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

/**
 * The app bar title: the path from the drive root to this folder, at title size.
 * Folders above this one are dimmed and tappable; long paths scroll to keep this folder in view.
 */
function Breadcrumbs({ drive, path, onNavigate }: { drive: Drive; path: string; onNavigate: (p: string) => void }) {
  const colors = useColors();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const segments = path.split('/').filter(Boolean);
  const crumbs = [
    { label: drive.name, targetPath: '/' },
    ...segments.map((seg, i) => ({ label: seg, targetPath: '/' + segments.slice(0, i + 1).join('/') })),
  ];

  return (
    <ScrollView
      // A fresh view per folder: a reused one kept its old content width and stopped short of the end
      key={path}
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.crumbScroll}
      contentContainerStyle={styles.crumbContent}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
    >
      {crumbs.map(({ label, targetPath }, i) => {
        const current = i === crumbs.length - 1;
        return (
          <View key={targetPath} style={styles.crumbSegment}>
            {i > 0 ? <Icon name="chevron-right" size={20} color={colors.outline} /> : null}
            {current ? (
              <Text variant="titleLarge" accessibilityRole="header">
                {label}
              </Text>
            ) : (
              <Pressable onPress={() => onNavigate(targetPath)} hitSlop={12}>
                <Text variant="titleLarge" color={colors.onSurfaceVariant}>
                  {label}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

/** Label/value lines under the file menu's header; empty values are left out. */
function Details({ rows }: { rows: [string, string][] }) {
  const colors = useColors();
  return (
    <View style={[styles.details, { borderColor: colors.outlineVariant }]}>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={styles.detailRow}>
            <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={styles.detailLabel}>
              {label}
            </Text>
            <Text variant="bodyMedium" style={{ flex: 1 }}>
              {value}
            </Text>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  details: { paddingHorizontal: 24, paddingBottom: 12, marginBottom: 4, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  detailRow: { flexDirection: 'row', gap: 16 },
  detailLabel: { width: 112 },
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0, gap: 16 },
  actionBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingTop: 8, paddingHorizontal: 8 },
  barAction: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 16 },
  crumbScroll: { flexGrow: 0 },
  crumbContent: { flexDirection: 'row', alignItems: 'center' },
  crumbSegment: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  searchRow: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 8 },
  searchPill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  searchSide: { alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1 },
  searchTopBar: { height: 64, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
});

/** Material 3 filter chip. */
function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.secondaryContainer, borderColor: colors.secondaryContainer, paddingLeft: 8 }
          : { borderColor: colors.outlineVariant },
      ]}
    >
      {selected ? <Icon name="check" size={18} color={colors.onSecondaryContainer} /> : null}
      <Text variant="labelLarge" color={selected ? colors.onSecondaryContainer : colors.onSurfaceVariant}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "3 files, 1 folder · 51 MB" for the selection bar. */
function summary(items: Entry[]): string {
  const files = items.filter((e) => !e.isDir).length;
  const folders = items.length - files;
  const counts = [files ? `${files} ${files === 1 ? 'file' : 'files'}` : '', folders ? `${folders} ${folders === 1 ? 'folder' : 'folders'}` : '']
    .filter(Boolean)
    .join(', ');
  const size = items.reduce((sum, e) => sum + (e.size || 0), 0);
  return [counts, size ? formatSize(size) : ''].filter(Boolean).join(' · ');
}

/** An icon with a label under it, for the bar of actions on the selection. */
function BarAction({ icon, label, onPress, disabled, color }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; color?: ColorValue }) {
  const colors = useColors();
  const fg = color ?? colors.onSurface;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: colors.outlineVariant, borderless: true }}
      style={[styles.barAction, disabled && { opacity: 0.38 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Icon name={icon} color={fg} />
      <Text variant="labelMedium" color={fg}>
        {label}
      </Text>
    </Pressable>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, FlatList, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileRow, FileTile, Thumb } from '@/components/FileItem';
import { openEntry, pickFiles, shareEntry } from '@/lib/actions';
import { useClient } from '@/lib/auth';
import { THUMB_SIZE } from '@/lib/config';
import { cachedDrives, errorMessage, notifyChanged, useDrives, useListing } from '@/lib/data';
import { fileIcon, formatDate, formatSize } from '@/lib/format';
import { baseName, invalidNameReason, joinPath } from '@/lib/paths';
import type { Drive, Entry, SearchResult } from '@/lib/types';
import { useUploads } from '@/lib/uploads';
import { UploadBar } from '@/components/UploadBar';
import { AppBar } from '@/ui/AppBar';
import { Fab, IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/misc';
import { PromptDialog } from '@/ui/PromptDialog';
import { Sheet, SheetHeader, SheetItem, SheetToggle } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

// Remembered for the session, so the choice sticks while moving between folders.
let preferGrid = false;
let preferColors = true;
let preferSize = true;
let preferModified = true;

type Dialog = { kind: 'mkdir' } | { kind: 'rename'; entry: Entry } | null;

export default function Browse() {
  const params = useLocalSearchParams<{ driveId: string; path?: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === params.driveId);

  if (!drive) {
    return (
      <View style={{ flex: 1 }}>
        <AppBar title="" onBack={() => router.back()} />
        {drives.error ? <EmptyState icon="cloud-off-outline" title="Couldn't load this space" body={drives.error} /> : <Spinner />}
      </View>
    );
  }
  return <Folder drive={drive} initialPath={params.path ?? '/'} />;
}

function Folder({ drive, initialPath }: { drive: Drive; initialPath: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const client = useClient();
  const uploads = useUploads();

  // Internal path stack — folder taps push here instead of navigating to a new screen.
  const [pathStack, setPathStack] = useState([initialPath]);
  const path = pathStack[pathStack.length - 1];
  const isRoot = path === '/';
  const canGoUp = pathStack.length > 1;

  const { data: entries, error, loading, refreshing, refresh, reload } = useListing(client, drive, path);

  const [grid, setGrid] = useState(preferGrid);
  const [colorsOn, setColorsOn] = useState(preferColors);
  const [sizeOn, setSizeOn] = useState(preferSize);
  const [modifiedOn, setModifiedOn] = useState(preferModified);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [menu, setMenu] = useState<Entry | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  const [viewMenu, setViewMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);

  // Inline search state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const title = isRoot ? drive.name : baseName(path);
  const canCreate = !(drive.type === 'virtual' && isRoot);

  const columns = Math.max(2, Math.floor((width - 16) / 176));
  const tileWidth = (width - 16 - (columns - 1) * 8 - 16) / columns;

  function goBack() {
    if (searchOpen) {
      setSearchOpen(false);
      setSearchQuery('');
      setSearchResults([]);
    } else if (canGoUp) {
      setPathStack((p) => p.slice(0, -1));
    } else {
      router.back();
    }
  }

  // Android hardware back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (searchOpen || canGoUp) {
        goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, canGoUp]);

  // On Android the system intercepts the first hardware back press to dismiss the keyboard,
  // so BackHandler never fires for it. Close search when the keyboard hides instead.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => {
      if (searchOpen) {
        setSearchOpen(false);
        setSearchQuery('');
        setSearchResults([]);
      }
    });
    return () => sub.remove();
  }, [searchOpen]);

  // Debounced inline search
  useEffect(() => {
    if (!searchOpen || searchQuery.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setSearchLoading(true);
      client.search(searchQuery, drive, isRoot ? undefined : path).then(
        (r) => { if (!cancelled) { setSearchResults(r); setSearchError(null); setSearchLoading(false); } },
        (e: unknown) => { if (!cancelled) { setSearchError(errorMessage(e)); setSearchLoading(false); } },
      );
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchQuery, client, drive, path, isRoot, searchOpen]);

  const withProgress = useCallback(
    async (entry: Entry, fn: (onProgress: (p: number) => void) => Promise<void>) => {
      setProgress((p) => ({ ...p, [entry.path]: 0 }));
      try {
        await fn((value) => setProgress((p) => (entry.path in p ? { ...p, [entry.path]: value } : p)));
      } finally {
        setProgress(({ [entry.path]: _, ...rest }) => rest);
      }
    },
    [],
  );

  const onPress = useCallback(
    (entry: Entry) => {
      if (entry.isDir) {
        setPathStack((p) => [...p, entry.path]);
      } else if (!(entry.path in progress)) {
        withProgress(entry, (p) => openEntry(client, drive, entry, p));
      }
    },
    [client, drive, progress, withProgress],
  );

  function onSearchResultPress(result: SearchResult) {
    if (result.isDir) {
      setSearchOpen(false);
      setSearchQuery('');
      setSearchResults([]);
      setPathStack((p) => [...p, result.path]);
    } else {
      openEntry(client, drive, result);
    }
  }

  function goToContainingFolder(result: SearchResult) {
    const parent = result.path.slice(0, result.path.lastIndexOf('/')) || '/';
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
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
      onPress,
      onMenu: setMenu,
      showColor: colorsOn,
      showSize: sizeOn,
      showModified: modifiedOn,
    };
    return grid ? <FileTile {...props} width={tileWidth} /> : <FileRow {...props} />;
  };

  const renderSearchResult = ({ item }: { item: SearchResult }) => {
    const parentDir = item.path.slice(0, item.path.lastIndexOf('/')) || '/';
    return (
      <View style={styles.searchResultRow}>
        <Pressable
          onPress={() => onSearchResultPress(item)}
          android_ripple={{ color: colors.outlineVariant }}
          style={styles.searchResultPressable}
          accessibilityRole="button"
          accessibilityLabel={item.name}
        >
          <Thumb entry={item} thumb={client.thumbnail(drive, item, THUMB_SIZE)} size={36} radius={item.isDir ? 10 : 8} colorized={colorsOn} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyLarge" numberOfLines={1}>{item.name}</Text>
            <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>{parentDir}</Text>
          </View>
        </Pressable>
        {!item.isDir ? (
          <IconButton icon="folder-open-outline" size={20} label="Go to containing folder" onPress={() => goToContainingFolder(item)} />
        ) : null}
      </View>
    );
  };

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
        <>
          <AppBar
            title={title}
            onBack={goBack}
            actions={
              <>
                <IconButton icon="tune-variant" label="View options" onPress={() => setViewMenu(true)} />
                <IconButton
                  icon={grid ? 'view-list-outline' : 'view-grid-outline'}
                  label={grid ? 'Show as list' : 'Show as grid'}
                  onPress={() => setGrid((g) => (preferGrid = !g))}
                />
              </>
            }
          />
          <BreadcrumbBar drive={drive} path={path} onNavigate={(p) => setPathStack([p])} />
        </>
      )}

      {searchOpen ? (
        searchLoading ? (
          <Spinner />
        ) : searchError ? (
          <EmptyState icon="cloud-off-outline" title="Search failed" body={searchError} />
        ) : searchQuery.length < 2 ? (
          <EmptyState icon="magnify" title={`Search in ${isRoot ? drive.name : baseName(path)}`} body="Searches file names and content." />
        ) : searchResults.length === 0 ? (
          <EmptyState icon="file-search-outline" title="No results" body={`Nothing matched "${searchQuery}"`} />
        ) : (
          <FlatList
            data={searchResults}
            keyExtractor={(r) => r.path}
            renderItem={renderSearchResult}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 16 }}
          />
        )
      ) : (
        <>
          <Pressable
            onPress={() => setSearchOpen(true)}
            style={[styles.searchPill, { backgroundColor: colors.surfaceContainerHigh }]}
            accessibilityRole="search"
            accessibilityLabel="Search"
          >
            <Icon name="magnify" size={20} color={colors.onSurfaceVariant} />
            <Text variant="bodyLarge" color={colors.onSurfaceVariant}>
              Search in {isRoot ? drive.name : baseName(path)}
            </Text>
          </Pressable>

          {loading ? (
            <Spinner />
          ) : error && !entries ? (
            <EmptyState icon="cloud-off-outline" title="Couldn't open this folder" body={error} action={{ title: 'Try again', onPress: refresh }} />
          ) : (
            <FlatList
              key={grid ? `grid-${columns}` : 'list'}
              data={entries}
              keyExtractor={(e) => e.path}
              renderItem={renderItem}
              numColumns={grid ? columns : 1}
              columnWrapperStyle={grid ? { gap: 8 } : undefined}
              contentContainerStyle={[
                grid ? { paddingHorizontal: 16, gap: 8 } : null,
                { paddingTop: 4, paddingBottom: insets.bottom + 120 },
              ]}
              ListEmptyComponent={
                <EmptyState
                  icon="folder-open-outline"
                  title="This folder is empty"
                  body={canCreate ? 'Upload files or create a folder with the button below.' : undefined}
                />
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

      {!searchOpen ? (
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
        <SheetToggle icon="palette-outline" label="Colour icons" value={colorsOn} onPress={() => setColorsOn((v) => (preferColors = !v))} />
        <SheetToggle icon="information-outline" label="Show file size" value={sizeOn} onPress={() => setSizeOn((v) => (preferSize = !v))} />
        <SheetToggle icon="clock-outline" label="Show date modified" value={modifiedOn} onPress={() => setModifiedOn((v) => (preferModified = !v))} />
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
              subtitle={[menu.isDir ? null : formatSize(menu.size), formatDate(menu.modified)].filter(Boolean).join(' · ')}
            />
            <SheetItem icon={menu.isDir ? 'folder-open-outline' : 'open-in-new'} label="Open" onPress={() => { setMenu(null); onPress(menu); }} />
            {!menu.isDir ? (
              <SheetItem
                icon="share-variant-outline"
                label="Share file"
                onPress={() => { const entry = menu; setMenu(null); withProgress(entry, (p) => shareEntry(client, drive, entry, p)); }}
              />
            ) : null}
            <SheetItem icon="pencil-outline" label="Rename" onPress={() => { setDialog({ kind: 'rename', entry: menu }); setMenu(null); }} />
            <SheetItem icon="delete-outline" label="Delete" color={colors.error} onPress={() => confirmDelete(menu)} />
          </>
        ) : null}
      </Sheet>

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

function BreadcrumbBar({ drive, path, onNavigate }: { drive: Drive; path: string; onNavigate: (p: string) => void }) {
  const colors = useColors();
  const segments = path.split('/').filter(Boolean);
  // crumbs = drive root + each path segment; last one is current (chip, not tappable)
  const crumbs = [
    { label: drive.name, targetPath: path === '/' ? null : '/' },
    ...segments.map((seg, i) => ({
      label: seg,
      targetPath: i < segments.length - 1 ? '/' + segments.slice(0, i + 1).join('/') : null,
    })),
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.crumbScroll}
      contentContainerStyle={styles.crumbContent}
    >
      <Pressable onPress={() => router.back()} style={styles.crumbHome} accessibilityLabel="Home">
        <Icon name="home-outline" size={16} color={colors.onSurfaceVariant} />
      </Pressable>
      {crumbs.map(({ label, targetPath }, i) => (
        <View key={i} style={styles.crumbSegment}>
          <Icon name="chevron-right" size={14} color={colors.outlineVariant} />
          {targetPath ? (
            <Pressable onPress={() => onNavigate(targetPath)} style={styles.crumbItem}>
              <Text variant="bodyMedium" color={colors.onSurfaceVariant}>{label}</Text>
            </Pressable>
          ) : (
            <View style={[styles.crumbChip, { backgroundColor: colors.secondaryContainer }]}>
              <Text variant="bodyMedium" color={colors.onSecondaryContainer}>{label}</Text>
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0, gap: 16 },
  // ScrollView defaults to flexGrow: 1, which would let the bar soak up free space in short folders.
  crumbScroll: { height: 44, flexGrow: 0, flexShrink: 0 },
  crumbContent: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  crumbHome: { padding: 6 },
  crumbSegment: { flexDirection: 'row', alignItems: 'center' },
  crumbItem: { paddingVertical: 5, paddingHorizontal: 6 },
  crumbChip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12 },
  searchPill: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 8, marginBottom: 4, paddingHorizontal: 16, height: 48, borderRadius: 24 },
  searchTopBar: { height: 64, flexDirection: 'row', alignItems: 'center' },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  searchResultRow: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingRight: 4 },
  searchResultPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingLeft: 16, gap: 12 },
});

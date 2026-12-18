import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FileRow, FileTile } from '@/components/FileItem';
import { openEntry, pickFiles, shareEntry } from '@/lib/actions';
import { useClient } from '@/lib/auth';
import { THUMB_SIZE } from '@/lib/config';
import { cachedDrives, errorMessage, notifyChanged, useDrives, useListing } from '@/lib/data';
import { fileIcon, formatDate, formatSize } from '@/lib/format';
import { baseName, invalidNameReason, joinPath, parentPath } from '@/lib/paths';
import type { Drive, Entry } from '@/lib/types';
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
  const path = params.path || '/';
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
  return <Folder drive={drive} path={path} />;
}

function Folder({ drive, path }: { drive: Drive; path: string }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const client = useClient();
  const uploads = useUploads();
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

  const isRoot = path === '/';
  const canCreate = !(drive.type === 'virtual' && isRoot);
  const title = isRoot ? drive.name : baseName(path);
  const subtitle = isRoot ? undefined : [drive.name, ...parentPath(path).split('/').filter(Boolean)].join(' / ');

  const columns = Math.max(2, Math.floor((width - 16) / 176));
  const tileWidth = (width - 16 - (columns - 1) * 8 - 16) / columns;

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
        router.push({ pathname: '/browse', params: { driveId: drive.id, path: entry.path } });
      } else if (!(entry.path in progress)) {
        withProgress(entry, (p) => openEntry(client, drive, entry, p));
      }
    },
    [client, drive, progress, withProgress],
  );

  const upload = async () => {
    setAddMenu(false);
    const files = await pickFiles();
    uploads.enqueue(client, drive, path, files);
  };

  const confirmDelete = (entry: Entry) => {
    setMenu(null);
    Alert.alert(
      `Delete ${entry.isDir ? 'folder' : 'file'}?`,
      `“${entry.name}” will be moved to the trash bin of ${drive.name}.`,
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

  return (
    <View style={{ flex: 1 }}>
      <AppBar
        title={title}
        subtitle={subtitle}
        onBack={() => router.back()}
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

      <Pressable
        onPress={() => router.push({ pathname: '/search', params: { driveId: drive.id, path } })}
        style={[styles.searchBar, { backgroundColor: colors.surfaceContainerHigh }]}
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
            { paddingTop: 4, paddingBottom: insets.bottom + 120, flexGrow: 1 },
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

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <UploadBar />
        {canCreate ? (
          <View style={{ alignSelf: 'flex-end' }}>
            <Fab icon="plus" label="New" onPress={() => setAddMenu(true)} />
          </View>
        ) : null}
      </View>

      <Sheet visible={viewMenu} onClose={() => setViewMenu(false)}>
        <SheetToggle
          icon="palette-outline"
          label="Colour icons"
          value={colorsOn}
          onPress={() => setColorsOn((v) => (preferColors = !v))}
        />
        <SheetToggle
          icon="information-outline"
          label="Show file size"
          value={sizeOn}
          onPress={() => setSizeOn((v) => (preferSize = !v))}
        />
        <SheetToggle
          icon="clock-outline"
          label="Show date modified"
          value={modifiedOn}
          onPress={() => setModifiedOn((v) => (preferModified = !v))}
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

      <Sheet visible={!!menu} onClose={() => setMenu(null)}>
        {menu ? (
          <>
            <SheetHeader
              leading={<Icon name={fileIcon(menu.name, menu.mime, menu.isDir)} color={colors.onSurfaceVariant} />}
              title={menu.name}
              subtitle={[menu.isDir ? null : formatSize(menu.size), formatDate(menu.modified)].filter(Boolean).join(' · ')}
            />
            <SheetItem
              icon={menu.isDir ? 'folder-open-outline' : 'open-in-new'}
              label="Open"
              onPress={() => {
                setMenu(null);
                onPress(menu);
              }}
            />
            {!menu.isDir ? (
              <SheetItem
                icon="share-variant-outline"
                label="Share file"
                onPress={() => {
                  const entry = menu;
                  setMenu(null);
                  withProgress(entry, (p) => shareEntry(client, drive, entry, p));
                }}
              />
            ) : null}
            <SheetItem
              icon="pencil-outline"
              label="Rename"
              onPress={() => {
                setDialog({ kind: 'rename', entry: menu });
                setMenu(null);
              }}
            />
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

const styles = StyleSheet.create({
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0, gap: 16 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 8, marginBottom: 4, paddingHorizontal: 16, height: 48, borderRadius: 24 },
});

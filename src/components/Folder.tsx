import { router } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { StyleSheet, ToastAndroid, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AddButton } from '@/components/folder/AddButton';
import { Breadcrumbs } from '@/components/folder/Breadcrumbs';
import { FilterBar } from '@/components/folder/FilterBar';
import { FolderList, gridSize } from '@/components/folder/FolderList';
import { type ItemAction, ItemMenu } from '@/components/folder/ItemMenu';
import { OfflineBanner } from '@/components/folder/OfflineBanner';
import { RenameDialog } from '@/components/folder/RenameDialog';
import { type SelectionAction, SelectionBar } from '@/components/folder/SelectionBar';
import { SelectionTopBar } from '@/components/folder/SelectionTopBar';
import { useBackPress } from '@/components/folder/useBackPress';
import { useFileActions } from '@/components/folder/useFileActions';
import { useFolderNavigation } from '@/components/folder/useFolderNavigation';
import { useFolderSearch } from '@/components/folder/useFolderSearch';
import { useSelection } from '@/components/folder/useSelection';
import { SearchView } from '@/components/SearchView';
import { type Transfer, TransferDialog } from '@/components/TransferDialog';
import { UploadBar } from '@/components/UploadBar';
import { arrange, type TypeFilter } from '@/files/arrange';
import { usePrefs } from '@/files/prefs';
import { type OfflineState, offlineState, useOffline } from '@/offline/offline';
import { useClient } from '@/session/auth';
import { baseName, parentPath } from '@/shared/paths';
import { useListing } from '@/store/data';
import type { Drive, Entry, SearchResult } from '@/api/types';
import { AppBar } from '@/ui/AppBar';
import { IconButton } from '@/ui/buttons';

// Remembered for the session, so the choice sticks while moving between folders.
let preferGrid = false;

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
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const client = useClient();
  const prefs = usePrefs();
  const [grid, setGrid] = useState(preferGrid);

  const nav = useFolderNavigation(initialPath, height, grid ? gridSize(width, prefs.compact).columns : 1);
  const { path, isRoot, canGoUp, enter } = nav;
  const listing = useListing(client, drive, path);
  const entries = listing.data;
  // Not saved: a filter is for finding something now, and would be confusing in another folder tomorrow
  const [filter, setFilter] = useState<TypeFilter>('all');
  const visibleEntries = useMemo(() => entries && arrange(entries, prefs, filter), [entries, prefs, filter]);

  const find = useFolderSearch(drive, path);
  const selection = useSelection(path, entries, visibleEntries);
  const { selected, selecting } = selection;
  const actions = useFileActions(client, drive, listing.reload);
  const { open } = actions; // stable, unlike `actions` itself, which changes as progress ticks
  const offline = useOffline();
  const [menu, setMenu] = useState<Entry | null>(null);
  const [renaming, setRenaming] = useState<Entry | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const canCreate = !(drive.type === 'virtual' && isRoot);

  useBackPress(
    () => {
      if (selecting) selection.clear();
      else if (find.isOpen) find.close();
      else if (canGoUp) nav.up();
      else return false;
      return true;
    },
    // An empty search closes right away; with a query the results stay until the next back press
    () => {
      if (find.isOpen && !find.query.trim()) find.close();
    },
  );

  const openEntry = useCallback(
    (entry: Entry) => {
      if (entry.isDir) enter(entry.path);
      else open(entry);
    },
    [open, enter],
  );

  const onItemAction = (action: ItemAction, entry: Entry) => {
    const run: Record<ItemAction, () => void> = {
      open: () => openEntry(entry),
      share: () => void actions.share(entry),
      save: () => void actions.save(entry),
      offline: () => toggleOffline(entry, offlineState(offline, client, drive, entry), actions.setOffline),
      rename: () => setRenaming(entry),
      delete: () => actions.confirmDelete([entry]),
      copy: () => setTransfer({ mode: 'copy', drive, entries: [entry] }),
      move: () => setTransfer({ mode: 'move', drive, entries: [entry] }),
    };
    run[action]();
  };

  const onSelectionAction = (action: SelectionAction) => {
    if (action === 'delete') return actions.confirmDelete(selected, selection.clear);
    selection.clear();
    if (action === 'save') void actions.saveMany(selected);
    else if (action === 'rename') setRenaming(selected[0]);
    else setTransfer({ mode: action, drive, entries: selected });
  };

  if (find.isOpen) {
    const where = isRoot ? drive.name : baseName(path);
    return (
      <SearchView
        query={find.query}
        onQuery={find.setQuery}
        search={find.search}
        onBack={find.close}
        backLabel="Close search"
        placeholder={`Search in ${where}`}
        hint={{
          title: `Search in ${where}`,
          body: 'Finds names and text inside documents, including scans and photos.',
        }}
        driveOf={() => drive}
        colorized={prefs.colorIcons}
        onPress={(result: SearchResult) => {
          if (result.isDir) find.close();
          openEntry(result);
        }}
        onFolder={(result: SearchResult) => {
          find.close();
          nav.startAt(parentPath(result.path));
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {selecting ? (
        <SelectionTopBar selection={selection} />
      ) : (
        <AppBar
          title={<Breadcrumbs drive={drive} path={path} onNavigate={nav.jump} />}
          onBack={backAction(canGoUp, nav.up, isHome)}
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
      )}
      <FilterBar
        filter={filter}
        onFilter={setFilter}
        onSearch={() => {
          selection.clear();
          find.open();
        }}
      />
      <OfflineBanner />
      <FolderList
        drive={drive}
        path={path}
        listing={listing}
        visibleEntries={visibleEntries}
        grid={grid}
        selection={selection}
        progress={actions.progress}
        onPress={openEntry}
        onMenu={setMenu}
        onShowEverything={() => setFilter('all')}
        canCreate={canCreate}
        listProps={nav.listProps}
      />
      {selecting ? (
        <SelectionBar selected={selected} onAction={onSelectionAction} />
      ) : (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
          <UploadBar />
          <View style={{ alignSelf: 'flex-end' }}>
            {canCreate ? <AddButton drive={drive} path={path} entries={entries} /> : null}
          </View>
        </View>
      )}
      <ItemMenu
        entry={menu}
        drive={drive}
        offline={menu ? offlineState(offline, client, drive, menu) : undefined}
        onClose={() => setMenu(null)}
        onAction={onItemAction}
      />
      <RenameDialog drive={drive} entry={renaming} entries={entries} onClose={() => setRenaming(null)} />
      <TransferDialog transfer={transfer} onClose={() => setTransfer(null)} />
    </View>
  );
}

/** What the back arrow does: up a folder, or else to the screen before. None on the home screen's top folder. */
function backAction(canGoUp: boolean, up: () => void, isHome: boolean): (() => void) | undefined {
  if (canGoUp) return up;
  return isHome ? undefined : () => router.back();
}

function toggleOffline(entry: Entry, state: OfflineState, setOffline: (entry: Entry, on: boolean) => void) {
  // Kept by a folder above it: turning it off here would come back with that folder's next sync
  if (!state.isKeptDirectly && state.keptByFolder)
    ToastAndroid.show(`Kept on this phone with the folder “${state.keptByFolder}”`, ToastAndroid.SHORT);
  else setOffline(entry, !state.isKeptDirectly);
}

const styles = StyleSheet.create({
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0, gap: 16 },
});

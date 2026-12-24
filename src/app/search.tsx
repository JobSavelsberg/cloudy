import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openEntry } from '@/files/actions';
import { SearchResultRow } from '@/components/SearchResultRow';
import { useClient } from '@/session/auth';
import { cachedDrives, useDrives } from '@/store/data';
import { THUMB_SIZE } from '@/shared/config';
import { parentPath } from '@/shared/paths';
import { useSearch } from '@/files/search';
import { isViewable } from '@/files/viewer';
import type { Drive, SearchResult } from '@/api/types';
import { IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/indicators';
import { useColors } from '@/ui/theme';

function matchDrive(drives: Drive[], driveId: string): Drive | undefined {
  return drives.find((d) => d.id === driveId) ?? drives.find((d) => d.webDavUrl.includes('/dav/spaces/' + driveId));
}

export default function SearchScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const { data: fetchedDrives } = useDrives(client);
  const drives = useMemo(() => cachedDrives(client) ?? fetchedDrives ?? [], [client, fetchedDrives]);

  const [query, setQuery] = useState('');
  const { active, results, error, loading } = useSearch(client, query);

  function onPress(result: SearchResult) {
    const drive = matchDrive(drives, result.driveId);
    if (!drive) return;
    if (result.isDir) {
      router.push({ pathname: '/browse', params: { driveId: drive.id, path: result.path } });
    } else if (isViewable(result)) {
      router.push({ pathname: '/viewer', params: { driveId: drive.id, path: result.path } });
    } else {
      void openEntry(client, drive, result);
    }
  }

  function onFolder(result: SearchResult) {
    const drive = matchDrive(drives, result.driveId);
    if (!drive) return;
    const parent = result.path.slice(0, result.path.lastIndexOf('/')) || '/';
    router.push({ pathname: '/browse', params: { driveId: drive.id, path: parent } });
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.barOuter, { paddingTop: insets.top, backgroundColor: colors.surface }]}>
        <View style={styles.bar}>
          <IconButton icon="arrow-left" label="Back" onPress={() => router.back()} color={colors.onSurface} />
          <TextInput
            style={[styles.input, { color: colors.onSurface as string }]}
            placeholder="Search files and folders"
            placeholderTextColor={colors.onSurfaceVariant as string}
            value={query}
            onChangeText={setQuery}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 ? (
            <IconButton icon="close" label="Clear" onPress={() => setQuery('')} color={colors.onSurface} />
          ) : (
            <View style={{ width: 48 }} />
          )}
        </View>
      </View>

      {!active ? (
        <EmptyState
          top
          icon="magnify"
          title="Search everywhere"
          body="Finds names and text inside documents, including scans and photos, in all your spaces."
        />
      ) : error ? (
        <EmptyState top icon="cloud-off-outline" title="Search failed" body={error} />
      ) : loading && !results.length ? (
        <Spinner />
      ) : results.length === 0 ? (
        <EmptyState top icon="file-search-outline" title="No results" body={`Nothing matched "${query}"`} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(r) => `${r.driveId}:${r.path}`}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const drive = matchDrive(drives, item.driveId);
            if (!drive) return null;
            return (
              <SearchResultRow
                result={item}
                query={query}
                location={[drive.name, ...parentPath(item.path).split('/').filter(Boolean)].join(' › ')}
                thumb={client.thumbnail(drive, item, THUMB_SIZE)}
                onPress={onPress}
                onFolder={onFolder}
              />
            );
          }}
          contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 16 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  barOuter: { zIndex: 1, elevation: 1 },
  bar: { height: 64, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, fontSize: 16, paddingVertical: 8 },
});

import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openEntry } from '@/lib/actions';
import { useClient } from '@/lib/auth';
import { cachedDrives, errorMessage, useDrives } from '@/lib/data';
import { fileColor, fileIcon } from '@/lib/format';
import type { Drive, SearchResult } from '@/lib/types';
import { IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/misc';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

function matchDrive(drives: Drive[], driveId: string): Drive | undefined {
  return (
    drives.find((d) => d.id === driveId) ??
    drives.find((d) => d.webDavUrl.includes('/dav/spaces/' + driveId))
  );
}

function SearchRow({ result, drives, onPress, onFolder }: { result: SearchResult; drives: Drive[]; onPress: (r: SearchResult) => void; onFolder: (r: SearchResult) => void }) {
  const colors = useColors();
  const drive = matchDrive(drives, result.driveId);
  if (!drive) return null;

  const parentDir = result.path.slice(0, result.path.lastIndexOf('/'));
  const parts = parentDir.split('/').filter(Boolean);
  const location = [drive.name, ...parts].join(' · ');
  const folder = result.isDir;
  const iconBg = folder ? colors.secondaryContainer : colors.surfaceContainerHighest;
  const iconColor = folder
    ? colors.onSecondaryContainer
    : (fileColor(result.name, result.mime) ?? colors.onSurfaceVariant);

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onPress(result)}
        android_ripple={{ color: colors.outlineVariant }}
        style={styles.rowPressable}
        accessibilityRole="button"
        accessibilityLabel={result.name}
      >
        <View style={[styles.icon, { backgroundColor: iconBg }]}>
          <Icon name={fileIcon(result.name, result.mime, result.isDir)} size={24} color={iconColor} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyLarge" numberOfLines={1}>{result.name}</Text>
          <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>{location}</Text>
        </View>
      </Pressable>
      {!result.isDir ? (
        <IconButton icon="folder-open-outline" size={20} label="Go to containing folder" onPress={() => onFolder(result)} />
      ) : null}
    </View>
  );
}

export default function SearchScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const { data: fetchedDrives } = useDrives(client);
  const drives = useMemo(() => cachedDrives(client) ?? fetchedDrives ?? [], [client, fetchedDrives]);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (query.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setLoading(true);
      client.search(query).then(
        (r) => { if (!cancelled) { setResults(r); setSearchError(null); setLoading(false); } },
        (e: unknown) => { if (!cancelled) { setSearchError(errorMessage(e)); setLoading(false); } },
      );
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, client]);

  function onPress(result: SearchResult) {
    const drive = matchDrive(drives, result.driveId);
    if (!drive) return;
    if (result.isDir) {
      router.push({ pathname: '/browse', params: { driveId: drive.id, path: result.path } });
    } else {
      openEntry(client, drive, result);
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

      {loading ? (
        <Spinner />
      ) : searchError ? (
        <EmptyState icon="cloud-off-outline" title="Search failed" body={searchError} />
      ) : query.length < 2 ? (
        <EmptyState icon="magnify" title="Search your files" body="Searches file names and content across all spaces." />
      ) : results.length === 0 ? (
        <EmptyState icon="file-search-outline" title="No results" body={`Nothing matched "${query}"`} />
      ) : (
        <FlatList
          data={results}
          keyExtractor={(r) => `${r.driveId}:${r.path}`}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <SearchRow result={item} drives={drives} onPress={onPress} onFolder={onFolder} />}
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
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingRight: 4 },
  rowPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingLeft: 16, gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});

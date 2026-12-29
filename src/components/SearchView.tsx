import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SearchResultRow } from './SearchResultRow';
import { useClient } from '@/session/auth';
import type { Search } from '@/files/search';
import { THUMB_SIZE } from '@/shared/config';
import { parentPath } from '@/shared/paths';
import type { Drive, SearchResult } from '@/api/types';
import { IconButton } from '@/ui/buttons';
import { EmptyState, Spinner } from '@/ui/indicators';
import { useColors } from '@/ui/theme';

type Props = {
  query: string;
  onQuery: (query: string) => void;
  search: Search;
  onBack: () => void;
  backLabel: string;
  placeholder: string;
  /** Shown before anything is typed. */
  hint: { title: string; body: string };
  /** The space a result is in; results without one aren't shown. */
  driveOf: (result: SearchResult) => Drive | undefined;
  colorized?: boolean;
  onPress: (result: SearchResult) => void;
  onFolder: (result: SearchResult) => void;
};

/** Searching: the bar to type in and the results. In one folder, or in all spaces. */
export function SearchView({ query, onQuery, search, onBack, backLabel, placeholder, hint, ...results }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.bar, { marginTop: insets.top }]}>
        <IconButton icon="arrow-left" label={backLabel} onPress={onBack} color={colors.onSurface} />
        <TextInput
          style={[styles.input, { color: colors.onSurface as string }]}
          placeholder={placeholder}
          placeholderTextColor={colors.onSurfaceVariant as string}
          value={query}
          onChangeText={onQuery}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {query.length > 0 ? (
          <IconButton icon="close" label="Clear" onPress={() => onQuery('')} color={colors.onSurface} />
        ) : (
          <View style={{ width: 48 }} />
        )}
      </View>
      {search.active ? (
        <Results query={query} search={search} {...results} />
      ) : (
        <EmptyState top icon="magnify" title={hint.title} body={hint.body} />
      )}
    </View>
  );
}

type ResultsProps = Pick<Props, 'query' | 'search' | 'driveOf' | 'colorized' | 'onPress' | 'onFolder'>;

function Results({ query, search, driveOf, colorized, onPress, onFolder }: ResultsProps) {
  const client = useClient();
  const insets = useSafeAreaInsets();
  const { results, error, loading } = search;
  if (error) return <EmptyState top icon="cloud-off-outline" title="Search failed" body={error} />;
  if (loading && !results.length) return <Spinner />;
  if (!results.length)
    return <EmptyState top icon="file-search-outline" title="No results" body={`Nothing matched "${query}"`} />;
  return (
    <FlatList
      data={results}
      keyExtractor={(r) => `${r.driveId}:${r.path}`}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => {
        const drive = driveOf(item);
        if (!drive) return null;
        return (
          <SearchResultRow
            result={item}
            query={query}
            location={[drive.name, ...parentPath(item.path).split('/').filter(Boolean)].join(' › ')}
            thumb={client.thumbnail(drive, item, THUMB_SIZE)}
            colorized={colorized}
            onPress={onPress}
            onFolder={onFolder}
          />
        );
      }}
      contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 16 }}
    />
  );
}

const styles = StyleSheet.create({
  bar: { height: 64, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, fontSize: 16, paddingVertical: 8 },
});

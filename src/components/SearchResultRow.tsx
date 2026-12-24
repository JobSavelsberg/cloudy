import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { FileThumbnail } from '@/components/FileItem';
import { formatDate, formatSize, guessMime } from '@/shared/format';
import type { ImageSource, SearchResult } from '@/api/types';
import { matchPartsFromHighlights, matchPartsFromName } from '@/api/webdav';
import { IconButton } from '@/ui/buttons';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { LIST_PRESS_DELAY_MS } from '@/ui/press';

type Part = { text: string; match: boolean };

/** Where the query was found, for the line under the name. */
function matchLabel(result: SearchResult, nameMatched: boolean): string | null {
  if (nameMatched) return null;
  const mime = result.mime || guessMime(result.name);
  return mime.startsWith('image/') ? 'Text in image' : 'In content';
}

/**
 * One search result: the name with the query highlighted, where it lives, and, for
 * matches inside the file, a snippet of the text around the match.
 */
export const SearchResultRow = memo(function SearchResultRow({
  result,
  query,
  location,
  thumb,
  colorized = true,
  onPress,
  onFolder,
}: {
  result: SearchResult;
  query: string;
  /** e.g. "Personal › Finance". */
  location: string;
  thumb: ImageSource | null;
  colorized?: boolean;
  onPress: (r: SearchResult) => void;
  onFolder: (r: SearchResult) => void;
}) {
  const colors = useColors();
  const name = matchPartsFromName(result.name, query);
  const nameMatched = name.some((p) => p.match);
  const label = matchLabel(result, nameMatched);
  const snippet = result.highlights ? matchPartsFromHighlights(result.highlights) : [];
  const details = [location, result.isDir ? '' : formatSize(result.size), formatDate(result.modified)]
    .filter(Boolean)
    .join(' · ');

  const renderHighlighted = (parts: Part[], variant: 'bodyLarge' | 'bodySmall') =>
    parts.map((p, i) =>
      p.match ? (
        <Text key={i} variant={variant} color={colors.primary} style={styles.match}>
          {p.text}
        </Text>
      ) : (
        p.text
      ),
    );

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onPress(result)}
        unstable_pressDelay={LIST_PRESS_DELAY_MS}
        android_ripple={{ color: colors.outlineVariant }}
        style={styles.pressable}
        accessibilityRole="button"
        accessibilityLabel={result.name}
      >
        <FileThumbnail entry={result} thumb={thumb} size={40} radius={result.isDir ? 10 : 8} colorized={colorized} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyLarge" numberOfLines={1}>
            {renderHighlighted(name, 'bodyLarge')}
          </Text>
          <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1}>
            {details}
          </Text>
          {label ? (
            <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={2} style={styles.snippet}>
              <Text variant="labelMedium" color={colors.primary}>
                {label.toUpperCase()}
                {snippet.length ? '  ' : ''}
              </Text>
              {snippet.length ? renderHighlighted(snippet, 'bodySmall') : null}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <IconButton
        icon="folder-open-outline"
        size={20}
        label="Go to containing folder"
        onPress={() => onFolder(result)}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  pressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingLeft: 16,
    paddingVertical: 10,
    minHeight: 64,
  },
  match: { fontWeight: '700' },
  snippet: { marginTop: 4 },
});

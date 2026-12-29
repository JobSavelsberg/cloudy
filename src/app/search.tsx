import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { SearchView } from '@/components/SearchView';
import { openEntry } from '@/files/actions';
import { useSearch } from '@/files/search';
import { isViewable } from '@/files/viewer';
import { useClient } from '@/session/auth';
import { cachedDrives, useDrives } from '@/store/data';
import { parentPath } from '@/shared/paths';
import type { SearchResult } from '@/api/types';

/** Searches all spaces at once. */
export default function SearchScreen() {
  const client = useClient();
  const { data: fetchedDrives } = useDrives(client);
  const drives = useMemo(() => cachedDrives(client) ?? fetchedDrives ?? [], [client, fetchedDrives]);
  const [query, setQuery] = useState('');
  const search = useSearch(client, query);

  const driveOf = ({ driveId }: SearchResult) =>
    drives.find((d) => d.id === driveId) ?? drives.find((d) => d.webDavUrl.includes('/dav/spaces/' + driveId));

  function onPress(result: SearchResult) {
    const drive = driveOf(result);
    if (!drive) return;
    const params = { driveId: drive.id, path: result.path };
    if (result.isDir) router.push({ pathname: '/browse', params });
    else if (isViewable(result)) router.push({ pathname: '/viewer', params });
    else void openEntry(client, drive, result);
  }

  function onFolder(result: SearchResult) {
    const drive = driveOf(result);
    if (drive) router.push({ pathname: '/browse', params: { driveId: drive.id, path: parentPath(result.path) } });
  }

  return (
    <SearchView
      query={query}
      onQuery={setQuery}
      search={search}
      onBack={() => router.back()}
      backLabel="Back"
      placeholder="Search files and folders"
      hint={{
        title: 'Search everywhere',
        body: 'Finds names and text inside documents, including scans and photos, in all your spaces.',
      }}
      driveOf={driveOf}
      onPress={onPress}
      onFolder={onFolder}
    />
  );
}

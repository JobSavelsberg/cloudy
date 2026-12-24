import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Folder } from '@/components/Folder';
import { useClient } from '@/session/auth';
import { cachedDrives, useDrives } from '@/store/data';
import { AppBar } from '@/ui/AppBar';
import { EmptyState, Spinner } from '@/ui/indicators';

/** A drive opened at a given path, e.g. from search or after saving a shared file. */
export default function BrowseScreen() {
  const params = useLocalSearchParams<{ driveId: string; path?: string }>();
  const client = useClient();
  const drives = useDrives(client);
  const drive = (cachedDrives(client) ?? drives.data)?.find((d) => d.id === params.driveId);

  if (!drive) {
    return (
      <View style={{ flex: 1 }}>
        <AppBar title="" onBack={() => router.back()} />
        {drives.error ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load this space" body={drives.error} />
        ) : (
          <Spinner />
        )}
      </View>
    );
  }
  return <Folder drive={drive} initialPath={params.path ?? '/'} />;
}

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Folder } from '@/components/Folder';
import { useAuth, useClient } from '@/session/auth';
import { useDrives } from '@/store/data';
import { driveIcon, formatSize } from '@/shared/format';
import { usePendingShare } from '@/files/pendingShare';
import type { Drive } from '@/api/types';
import { AppBar } from '@/ui/AppBar';
import { Avatar } from '@/ui/Avatar';
import { EmptyState, Spinner } from '@/ui/indicators';
import { Sheet, SheetHeader, SheetItem } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

const ORDER: Record<string, number> = { personal: 0, virtual: 1 };

function sortDrives(drives: Drive[]): Drive[] {
  return [...drives].sort((a, b) => (ORDER[a.type] ?? 2) - (ORDER[b.type] ?? 2) || a.name.localeCompare(b.name));
}

function driveSubtitle(drive: Drive): string | undefined {
  const q = drive.quota;
  if (drive.type === 'personal' && q)
    return q.total ? `${formatSize(q.used)} of ${formatSize(q.total)} used` : `${formatSize(q.used)} used`;
  return drive.description || undefined;
}

/** Opens straight into Personal; other spaces and the account live behind the avatar. */
export default function HomeScreen() {
  const client = useClient();
  const { user, signOut } = useAuth();
  const { data: drives, error, refresh } = useDrives(client);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const pending = usePendingShare();

  // Files shared while signed out: continue once the home screen is up.
  useEffect(() => {
    if (pending.length) router.push('/save');
  }, [pending.length]);

  const drive = drives?.find((d) => d.id === pickedId) ?? drives?.find((d) => d.type === 'personal') ?? drives?.[0];
  const host = client.isDemo ? 'Demo mode' : client.server.replace(/^https?:\/\//, '');

  const avatar = (
    <Pressable
      onPress={() => setSheet(true)}
      accessibilityRole="button"
      accessibilityLabel="Spaces and account"
      hitSlop={8}
      style={styles.avatar}
    >
      <Avatar name={user?.displayName ?? '?'} size={32} />
    </Pressable>
  );

  return (
    <View style={{ flex: 1 }}>
      {drive ? (
        <Folder key={drive.id} drive={drive} initialPath="/" isHome headerAction={avatar} />
      ) : (
        <>
          <AppBar title="Cloudy" actions={avatar} />
          {error ? (
            <EmptyState
              icon="cloud-off-outline"
              title="Couldn't load your spaces"
              body={error}
              action={{ title: 'Try again', onPress: refresh }}
            />
          ) : drives ? (
            <EmptyState icon="folder-off-outline" title="No spaces" body="Your account doesn't have any spaces yet." />
          ) : (
            <Spinner />
          )}
        </>
      )}

      <Sheet visible={sheet} onClose={() => setSheet(false)}>
        <SheetHeader
          leading={<Avatar name={user?.displayName ?? '?'} size={48} />}
          title={user?.displayName ?? 'Signed in'}
          subtitle={[user?.email, host].filter(Boolean).join(' · ')}
        />
        {drives?.length ? (
          <ScrollView style={styles.drives}>
            {sortDrives(drives).map((d) => (
              <DriveItem
                key={d.id}
                drive={d}
                selected={d.id === drive?.id}
                onPress={() => {
                  setSheet(false);
                  setPickedId(d.id);
                }}
              />
            ))}
          </ScrollView>
        ) : null}
        {drive && drive.type !== 'virtual' ? (
          <SheetItem
            icon="delete-outline"
            label={drive.type === 'personal' ? 'Deleted files' : `Deleted files in ${drive.name}`}
            onPress={() => {
              setSheet(false);
              router.push({ pathname: '/trash', params: { driveId: drive.id } });
            }}
          />
        ) : null}
        <SheetItem
          icon="magnify"
          label="Search everywhere"
          onPress={() => {
            setSheet(false);
            router.push('/search');
          }}
        />
        <SheetItem
          icon="cog-outline"
          label="Settings"
          onPress={() => {
            setSheet(false);
            router.push('/settings');
          }}
        />
        <SheetItem
          icon="logout"
          label="Sign out"
          onPress={() => {
            setSheet(false);
            void signOut();
          }}
        />
      </Sheet>
    </View>
  );
}

function DriveItem({ drive, selected, onPress }: { drive: Drive; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  const client = useClient();
  const image = client.driveImage(drive, 96);
  const [imageFailed, setImageFailed] = useState(false);
  const subtitle = driveSubtitle(drive);
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: colors.outlineVariant }}
      style={styles.drive}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <View style={[styles.driveIcon, { backgroundColor: colors.secondaryContainer }]}>
        <Icon name={driveIcon(drive.type)} color={colors.onSecondaryContainer} />
        {image && !imageFailed ? (
          <Image
            source={image}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            onError={() => setImageFailed(true)}
          />
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyLarge" numberOfLines={1} color={selected ? colors.primary : undefined}>
          {drive.name}
        </Text>
        {subtitle ? (
          <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {selected ? <Icon name="check" color={colors.primary} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  avatar: { marginHorizontal: 8 },
  drives: { maxHeight: 320 },
  drive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 24,
    minHeight: 56,
    paddingVertical: 6,
  },
  driveIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

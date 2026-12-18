import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UploadBar } from '@/components/UploadBar';
import { useAuth, useClient } from '@/lib/auth';
import { clearCaches, useDrives } from '@/lib/data';
import { driveIcon, formatSize } from '@/lib/format';
import { usePendingShare } from '@/lib/share';
import type { Client, Drive } from '@/lib/types';
import { Avatar, EmptyState, ProgressBar, Spinner } from '@/ui/misc';
import { Sheet, SheetHeader, SheetItem } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

function openDrive(drive: Drive) {
  router.push({ pathname: '/browse', params: { driveId: drive.id, path: '/' } });
}

export default function Home() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const client = useClient();
  const { user, signOut } = useAuth();
  const { data: drives, error, loading, refreshing, refresh } = useDrives(client);
  const [account, setAccount] = useState(false);
  const pending = usePendingShare();

  // Files shared while signed out: continue once the home screen is up.
  useEffect(() => {
    if (pending.length) router.push('/save');
  }, [pending.length]);

  const personal = drives?.find((d) => d.type === 'personal');
  const spaces = (drives ?? []).filter((d) => d.type === 'project').sort((a, b) => a.name.localeCompare(b.name));
  const shared = drives?.find((d) => d.type === 'virtual');
  const host = client.isDemo ? 'Demo mode' : client.server.replace(/^https?:\/\//, '');
  const firstName = user?.displayName.split(' ')[0];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            progressViewOffset={insets.top}
            colors={[colors.primary as string]}
            progressBackgroundColor={colors.surfaceContainerHigh as string}
          />
        }
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text variant="headlineMedium" numberOfLines={1}>
              {firstName ? `Hi, ${firstName}` : 'Your files'}
            </Text>
            <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1}>
              {host}
            </Text>
          </View>
          <Pressable onPress={() => setAccount(true)} accessibilityRole="button" accessibilityLabel="Account" hitSlop={8}>
            <Avatar name={user?.displayName ?? '?'} size={40} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/search')}
          style={[styles.searchBar, { backgroundColor: colors.surfaceContainerHigh }]}
          accessibilityRole="search"
          accessibilityLabel="Search"
        >
          <Icon name="magnify" size={20} color={colors.onSurfaceVariant} />
          <Text variant="bodyLarge" color={colors.onSurfaceVariant}>Search files and folders</Text>
        </Pressable>

        {loading ? <Spinner /> : null}
        {error && !drives ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load your spaces" body={error} action={{ title: 'Try again', onPress: refresh }} />
        ) : null}

        {personal ? <PersonalCard drive={personal} /> : null}

        {spaces.length ? (
          <>
            <Text variant="titleSmall" color={colors.primary} style={styles.section}>
              Spaces
            </Text>
            <View style={[styles.group, { backgroundColor: colors.surfaceContainerLow }]}>
              {spaces.map((d) => (
                <DriveRow key={d.id} drive={d} client={client} />
              ))}
            </View>
          </>
        ) : null}

        {shared ? (
          <>
            <Text variant="titleSmall" color={colors.primary} style={styles.section}>
              Shared
            </Text>
            <View style={[styles.group, { backgroundColor: colors.surfaceContainerLow }]}>
              <DriveRow drive={shared} client={client} />
            </View>
          </>
        ) : null}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <UploadBar />
      </View>

      <Sheet visible={account} onClose={() => setAccount(false)}>
        <SheetHeader
          leading={<Avatar name={user?.displayName ?? '?'} size={48} />}
          title={user?.displayName ?? 'Signed in'}
          subtitle={[user?.email, host].filter(Boolean).join(' · ')}
        />
        <SheetItem
          icon="logout"
          label="Sign out"
          onPress={() => {
            setAccount(false);
            clearCaches();
            signOut();
          }}
        />
      </Sheet>
    </View>
  );
}

function PersonalCard({ drive }: { drive: Drive }) {
  const colors = useColors();
  const q = drive.quota;
  return (
    <View style={[styles.cardClip, { backgroundColor: colors.primaryContainer }]}>
      <Pressable onPress={() => openDrive(drive)} android_ripple={{ color: colors.onPrimaryContainer }} style={styles.card} accessibilityRole="button">
        <View style={styles.cardTop}>
          <Icon name="folder-account" size={32} color={colors.onPrimaryContainer} />
          <Icon name="chevron-right" color={colors.onPrimaryContainer} />
        </View>
        <Text variant="titleLarge" color={colors.onPrimaryContainer} style={{ marginTop: 20 }}>
          Personal
        </Text>
        {q ? (
          <>
            <Text variant="bodyMedium" color={colors.onPrimaryContainer} style={{ marginTop: 2, opacity: 0.85 }}>
              {q.total ? `${formatSize(q.used)} of ${formatSize(q.total)} used` : `${formatSize(q.used)} used`}
            </Text>
            {q.total ? (
              <ProgressBar value={q.used / q.total} color={colors.primary} style={{ marginTop: 12, backgroundColor: colors.surface as string }} />
            ) : null}
          </>
        ) : null}
      </Pressable>
    </View>
  );
}

function DriveRow({ drive, client }: { drive: Drive; client: Client }) {
  const colors = useColors();
  const image = client.spaceImage(drive, 96);
  const [failed, setFailed] = useState(false);
  return (
    <Pressable onPress={() => openDrive(drive)} android_ripple={{ color: colors.outlineVariant }} style={styles.row} accessibilityRole="button">
      <View style={[styles.rowIcon, { backgroundColor: colors.secondaryContainer }]}>
        <Icon name={driveIcon(drive.type)} color={colors.onSecondaryContainer} />
        {image && !failed ? (
          <Image source={image} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailed(true)} />
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyLarge" numberOfLines={1}>
          {drive.name}
        </Text>
        {drive.description ? (
          <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1}>
            {drive.description}
          </Text>
        ) : null}
      </View>
      <Icon name="chevron-right" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 24, gap: 16 },
  cardClip: { marginHorizontal: 16, borderRadius: 28, overflow: 'hidden' },
  card: { padding: 24 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { marginTop: 28, marginBottom: 8, marginHorizontal: 32 },
  group: { marginHorizontal: 16, borderRadius: 24, overflow: 'hidden', paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 60 },
  rowIcon: { width: 40, height: 40, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 16, right: 16, bottom: 0 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 16, paddingHorizontal: 16, height: 48, borderRadius: 24 },
});

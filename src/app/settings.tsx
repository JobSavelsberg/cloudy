import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { chooseSaveFolder, pickedFolderName } from '@/files/actions';
import { useClient } from '@/session/auth';
import { reloadAll } from '@/store/data';
import { setDemoDisconnected, useDemoDisconnected } from '@/api/demo';
import { type Prefs, setPref, usePrefs } from '@/files/prefs';
import type { IconName } from '@/shared/format';
import { VERSION } from '@/shared/version';
import { AppBar } from '@/ui/AppBar';
import { SegmentedButtons } from '@/ui/SegmentedButtons';
import { SheetItem, SheetLabel, SheetToggle } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

const THEMES: { key: Prefs['theme']; label: string; icon: IconName }[] = [
  // "Auto": follows the phone's dark mode; short enough for a third of the screen
  { key: 'system', label: 'Auto', icon: 'theme-light-dark' },
  { key: 'light', label: 'Light', icon: 'white-balance-sunny' },
  { key: 'dark', label: 'Dark', icon: 'weather-night' },
];

/** Preferences that apply everywhere and are kept on the device. */
export default function SettingsScreen() {
  const prefs = usePrefs();
  const client = useClient();
  const demoDisconnected = useDemoDisconnected();
  const colors = useColors();
  const [crashed, setCrashed] = useState(false);
  if (crashed) throw new Error('Crashed on purpose, from the demo settings');
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Settings" onBack={() => router.back()} />
      <ScrollView>
        <SheetLabel>Theme</SheetLabel>
        <View style={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 }}>
          <SegmentedButtons options={THEMES} value={prefs.theme} onChange={(t) => setPref('theme', t)} />
        </View>
        <SheetLabel>File list</SheetLabel>
        <SheetToggle
          icon="view-compact-outline"
          label="Compact layout"
          value={prefs.compact}
          onPress={() => setPref('compact', !prefs.compact)}
        />
        <SheetToggle
          icon="palette-outline"
          label="Colour icons"
          value={prefs.colorIcons}
          onPress={() => setPref('colorIcons', !prefs.colorIcons)}
        />
        <SheetToggle
          icon="information-outline"
          label="Show file size"
          value={prefs.showSize}
          onPress={() => setPref('showSize', !prefs.showSize)}
        />
        <SheetToggle
          icon="clock-outline"
          label="Show date modified"
          value={prefs.showModified}
          onPress={() => setPref('showModified', !prefs.showModified)}
        />
        <SheetLabel>Downloads</SheetLabel>
        <SheetItem
          icon="folder-download-outline"
          label="Download copies to"
          detail={prefs.saveFolder ? pickedFolderName(prefs.saveFolder) : 'Ask the first time'}
          onPress={() => void chooseSaveFolder()}
        />
        {client.isDemo ? (
          <>
            <SheetLabel>Demo</SheetLabel>
            <SheetToggle
              icon="cloud-off-outline"
              label="Pretend to be offline"
              value={demoDisconnected}
              onPress={() => {
                setDemoDisconnected(!demoDisconnected);
                reloadAll();
              }}
            />
            <SheetItem icon="alert-circle-outline" label="Crash this screen" onPress={() => setCrashed(true)} />
          </>
        ) : null}
        <Text
          variant="bodySmall"
          color={colors.onSurfaceVariant}
          selectable
          style={{ textAlign: 'center', marginVertical: 24 }}
        >
          {VERSION}
        </Text>
      </ScrollView>
    </View>
  );
}

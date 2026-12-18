import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { setPref, usePrefs } from '@/lib/prefs';
import { AppBar } from '@/ui/AppBar';
import { SheetLabel, SheetToggle } from '@/ui/Sheet';

/** Preferences that apply everywhere and are kept on the device. */
export default function Settings() {
  const prefs = usePrefs();
  return (
    <View style={{ flex: 1 }}>
      <AppBar title="Settings" onBack={() => router.back()} />
      <ScrollView>
        <SheetLabel>File list</SheetLabel>
        <SheetToggle icon="palette-outline" label="Colour icons" value={prefs.colorIcons} onPress={() => setPref('colorIcons', !prefs.colorIcons)} />
        <SheetToggle icon="information-outline" label="Show file size" value={prefs.showSize} onPress={() => setPref('showSize', !prefs.showSize)} />
        <SheetToggle icon="clock-outline" label="Show date modified" value={prefs.showModified} onPress={() => setPref('showModified', !prefs.showModified)} />
      </ScrollView>
    </View>
  );
}

import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cancelSignIn, useAuth } from '@/session/auth';
import { DEMO_SERVER, HAS_DEMO } from '@/shared/config';
import { errorMessage } from '@/store/data';
import { Button } from '@/ui/buttons';
import { Text } from '@/ui/Text';
import { typography, useColors } from '@/ui/theme';

export default function LoginScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [server, setServer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  // Which try is current: after Cancel, a late answer from the earlier try is ignored
  const attempt = useRef(0);

  // The field's colour while it has an error or the focus
  const focusColor = focused ? colors.primary : undefined;
  const stateColor = error ? colors.error : focusColor;

  const submitAddress = async (address: string) => {
    if (!address.trim()) return setError('Enter your server address');
    const mine = ++attempt.current;
    setBusy(true);
    setError(null);
    try {
      await signIn(address);
    } catch (e) {
      if (attempt.current === mine) setError(errorMessage(e));
    } finally {
      if (attempt.current === mine) setBusy(false);
    }
  };

  const cancel = () => {
    attempt.current++;
    cancelSignIn();
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        contentContainerStyle={[styles.page, { paddingTop: insets.top + 72, paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.logo, { backgroundColor: colors.inverseSurface }]}>
          <Image
            source={require('../../assets/images/logo-mark.png')}
            style={{ width: 56, height: 56, tintColor: colors.inverseOnSurface }}
            resizeMode="contain"
          />
        </View>
        <Text variant="headlineMedium" style={{ marginTop: 24 }}>
          Your files, your server
        </Text>
        <Text variant="bodyLarge" color={colors.onSurfaceVariant} style={{ marginTop: 8 }}>
          Sign in to your OpenCloud server to browse, open and upload files.
        </Text>

        <View style={{ marginTop: 40 }}>
          <Text
            variant="bodySmall"
            color={stateColor ?? colors.onSurfaceVariant}
            style={[styles.label, { backgroundColor: colors.background }]}
          >
            Server address
          </Text>
          <TextInput
            value={server}
            onChangeText={(t) => {
              setServer(t);
              setError(null);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onSubmitEditing={() => submitAddress(server)}
            placeholder="https://…"
            placeholderTextColor={colors.outline as string}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            editable={!busy}
            // Not selectionColor: on Android that paints an opaque highlight over the text
            cursorColor={colors.primary}
            selectionHandleColor={colors.primary}
            style={[
              typography.bodyLarge,
              styles.input,
              {
                color: colors.onSurface,
                borderColor: stateColor ?? colors.outline,
                borderWidth: focused || error ? 2 : 1,
              },
            ]}
          />
          <Text variant="bodySmall" color={error ? colors.error : colors.onSurfaceVariant} style={styles.help}>
            {error ?? 'The address you use for OpenCloud in the browser'}
          </Text>
        </View>

        <Button title="Sign in" onPress={() => submitAddress(server)} loading={busy} style={{ marginTop: 24 }} />
        {busy ? (
          <Button kind="text" title="Cancel" onPress={cancel} style={{ alignSelf: 'center', marginTop: 8 }} />
        ) : null}
        <View style={{ flex: 1 }} />
        {HAS_DEMO ? (
          <Button
            kind="text"
            title="Try it with demo data"
            onPress={() => submitAddress(DEMO_SERVER)}
            disabled={busy}
            style={{ alignSelf: 'center', marginTop: 32 }}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 24 },
  logo: { width: 80, height: 80, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', top: -8, left: 12, paddingHorizontal: 4, zIndex: 1 },
  input: { height: 56, borderRadius: 4, paddingHorizontal: 16 },
  help: { marginTop: 4, marginLeft: 16 },
});

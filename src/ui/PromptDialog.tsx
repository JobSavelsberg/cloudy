import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from './buttons';
import { Text } from './Text';
import { typography, useColors } from './theme';

type Props = {
  visible: boolean;
  title: string;
  initialValue?: string;
  confirmLabel: string;
  validate?: (value: string) => string | null;
  onCancel: () => void;
  onConfirm: (value: string) => Promise<void> | void;
};

/** Material 3 dialog with a single text field (new folder, rename). */
export function PromptDialog({ visible, onCancel, ...rest }: Props) {
  const colors = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.center}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onCancel} />
        {/* Mounted only while open, so every opening starts from initialValue. */}
        {visible ? <Body onCancel={onCancel} {...rest} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Body({ title, initialValue = '', confirmLabel, validate, onCancel, onConfirm }: Omit<Props, 'visible'>) {
  const colors = useColors();
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);

  // Focus and select the name without its extension, like most file managers do.
  useEffect(() => {
    const dot = initialValue.lastIndexOf('.');
    const end = dot > 0 ? dot : initialValue.length;
    const t = setTimeout(() => {
      input.current?.focus();
      input.current?.setSelection(0, end);
    }, 150);
    return () => clearTimeout(t);
  }, [initialValue]);

  const submit = async () => {
    const v = value.trim();
    const problem = validate?.(v) ?? null;
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await onConfirm(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <View style={[styles.dialog, { backgroundColor: colors.surfaceContainerHigh }]}>
      <Text variant="headlineSmall" style={{ marginBottom: 16 }}>
        {title}
      </Text>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => {
          setValue(t);
          setError(null);
        }}
        onSubmitEditing={submit}
        // Keep the keyboard up on Enter: if the name is refused, it can be fixed right away
        submitBehavior="submit"
        autoCorrect={false}
        autoCapitalize="none"
        // Not selectionColor: on Android that paints an opaque highlight over the text
        cursorColor={colors.primary}
        selectionHandleColor={colors.primary}
        style={[
          typography.bodyLarge,
          styles.input,
          { color: colors.onSurface, borderColor: error ? colors.error : colors.primary },
        ]}
      />
      <Text variant="bodySmall" color={colors.error} style={{ minHeight: 20, marginTop: 4, marginLeft: 16 }}>
        {error ?? ''}
      </Text>
      <View style={styles.actions}>
        <Button kind="text" title="Cancel" onPress={onCancel} />
        <Button kind="text" title={confirmLabel} onPress={submit} loading={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: 32 },
  dialog: { borderRadius: 28, padding: 24, paddingBottom: 16 },
  input: { borderWidth: 2, borderRadius: 4, paddingHorizontal: 14, height: 56 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
});

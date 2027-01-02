import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Button } from '@/ui/buttons';
import { Icon, Text } from '@/ui/Text';
import type { IconName } from '@/shared/format';

type Props = {
  icon: IconName;
  text: string;
  /** Offers to try again, besides opening it in another app. */
  onRetry?: () => void;
  onOpenElsewhere: () => void;
  style?: StyleProp<ViewStyle>;
};

/** In the viewer, in place of a file Cloudy can't show itself. */
export function CantShow({ icon, text, onRetry, onOpenElsewhere, style }: Props) {
  return (
    <View style={[styles.center, style]}>
      <Icon name={icon} size={48} color="rgba(255,255,255,0.7)" />
      <Text color="#ffffff" style={styles.message}>
        {text}
      </Text>
      {onRetry && <Button title="Try again" kind="tonal" onPress={onRetry} />}
      <Button title="Open in another app" kind="tonal" onPress={onOpenElsewhere} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  message: { textAlign: 'center' },
});

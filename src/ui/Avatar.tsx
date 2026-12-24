import { View } from 'react-native';

import { initials } from '@/shared/format';

import { Text } from './Text';
import { useColors } from './theme';

/** A round badge with someone's initials, for the signed-in account. */
export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.tertiaryContainer,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant={size > 40 ? 'titleMedium' : 'labelLarge'} color={colors.onTertiaryContainer}>
        {initials(name)}
      </Text>
    </View>
  );
}

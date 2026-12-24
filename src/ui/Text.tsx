import { MaterialCommunityIcons } from '@expo/vector-icons';
import { type ColorValue, Text as RNText, type TextProps } from 'react-native';

import type { IconName } from '@/shared/format';

import { type TypeVariant, typography, useColors } from './theme';

type Props = TextProps & { variant?: TypeVariant; color?: ColorValue };

export function Text({ variant = 'bodyLarge', color, style, ...rest }: Props) {
  const colors = useColors();
  return <RNText {...rest} style={[typography[variant], { color: color ?? colors.onSurface }, style]} />;
}

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: ColorValue }) {
  const colors = useColors();
  // The icon component's types only accept strings, but PlatformColor works at runtime.
  return <MaterialCommunityIcons name={name} size={size} color={(color ?? colors.onSurfaceVariant) as string} />;
}

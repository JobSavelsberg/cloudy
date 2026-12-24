import { type ColorValue, Platform, PlatformColor, useColorScheme } from 'react-native';

/**
 * Material 3 colour roles. On Android 14+ these come straight from the system's
 * dynamic (wallpaper-based) colour scheme; on Android 12–13 from the tonal palettes;
 * everywhere else from a fixed fallback scheme.
 */
export type Colors = {
  primary: ColorValue;
  onPrimary: ColorValue;
  primaryContainer: ColorValue;
  onPrimaryContainer: ColorValue;
  secondaryContainer: ColorValue;
  onSecondaryContainer: ColorValue;
  tertiaryContainer: ColorValue;
  onTertiaryContainer: ColorValue;
  background: ColorValue;
  surface: ColorValue;
  surfaceContainerLow: ColorValue;
  surfaceContainer: ColorValue;
  surfaceContainerHigh: ColorValue;
  surfaceContainerHighest: ColorValue;
  onSurface: ColorValue;
  onSurfaceVariant: ColorValue;
  outline: ColorValue;
  outlineVariant: ColorValue;
  error: ColorValue;
  errorContainer: ColorValue;
  onErrorContainer: ColorValue;
  /** Snackbar background. */
  inverseSurface: ColorValue;
  inverseOnSurface: ColorValue;
  scrim: ColorValue;
};

// Fallback: a calm blue-teal scheme generated from #3B6E8F.
const light: Colors = {
  primary: '#2D6385',
  onPrimary: '#FFFFFF',
  primaryContainer: '#C9E6FF',
  onPrimaryContainer: '#004B6E',
  secondaryContainer: '#D3E4F5',
  onSecondaryContainer: '#38485A',
  tertiaryContainer: '#ECDCFF',
  onTertiaryContainer: '#53406E',
  background: '#F7F9FF',
  surface: '#F7F9FF',
  surfaceContainerLow: '#F1F4F9',
  surfaceContainer: '#EBEEF3',
  surfaceContainerHigh: '#E5E8EE',
  surfaceContainerHighest: '#E0E3E8',
  onSurface: '#181C20',
  onSurfaceVariant: '#41474D',
  outline: '#72787E',
  outlineVariant: '#C1C7CE',
  error: '#BA1A1A',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#93000A',
  inverseSurface: '#2D3135',
  inverseOnSurface: '#EEF1F6',
  scrim: 'rgba(0,0,0,0.32)',
};

const dark: Colors = {
  primary: '#98CCF3',
  onPrimary: '#003350',
  primaryContainer: '#074B6C',
  onPrimaryContainer: '#C9E6FF',
  secondaryContainer: '#38485A',
  onSecondaryContainer: '#D3E4F5',
  tertiaryContainer: '#53406E',
  onTertiaryContainer: '#ECDCFF',
  background: '#101418',
  surface: '#101418',
  surfaceContainerLow: '#181C20',
  surfaceContainer: '#1C2024',
  surfaceContainerHigh: '#272A2F',
  surfaceContainerHighest: '#31353A',
  onSurface: '#E0E3E8',
  onSurfaceVariant: '#C1C7CE',
  outline: '#8B9198',
  outlineVariant: '#41474D',
  error: '#FFB4AB',
  errorContainer: '#93000A',
  onErrorContainer: '#FFDAD6',
  inverseSurface: '#E0E3E8',
  inverseOnSurface: '#2D3135',
  scrim: 'rgba(0,0,0,0.5)',
};

const c = (name: string) => PlatformColor(`@android:color/${name}`);

/** Android 14+: real Material 3 roles from the system. */
function system(mode: 'light' | 'dark', fallback: Colors): Colors {
  const r = (role: string) => c(`system_${role}_${mode}`);
  return {
    primary: r('primary'),
    onPrimary: r('on_primary'),
    primaryContainer: r('primary_container'),
    onPrimaryContainer: r('on_primary_container'),
    secondaryContainer: r('secondary_container'),
    onSecondaryContainer: r('on_secondary_container'),
    tertiaryContainer: r('tertiary_container'),
    onTertiaryContainer: r('on_tertiary_container'),
    background: r('background'),
    surface: r('surface'),
    surfaceContainerLow: r('surface_container_low'),
    surfaceContainer: r('surface_container'),
    surfaceContainerHigh: r('surface_container_high'),
    surfaceContainerHighest: r('surface_container_highest'),
    onSurface: r('on_surface'),
    onSurfaceVariant: r('on_surface_variant'),
    outline: r('outline'),
    outlineVariant: r('outline_variant'),
    error: r('error'),
    errorContainer: r('error_container'),
    onErrorContainer: r('on_error_container'),
    // Inverse roles only became public in API 37; use the opposite scheme's surface.
    inverseSurface: c(`system_on_surface_${mode}`),
    inverseOnSurface: c(`system_surface_${mode}`),
    scrim: fallback.scrim,
  };
}

/** Android 12–13: build roles from the accent/neutral tonal palettes. */
function tonal(mode: 'light' | 'dark', fallback: Colors): Colors {
  const t = (palette: string, tone: number) => c(`system_${palette}_${tone}`);
  const L = mode === 'light';
  return {
    primary: t('accent1', L ? 600 : 200),
    onPrimary: t('accent1', L ? 0 : 800),
    primaryContainer: t('accent1', L ? 100 : 700),
    onPrimaryContainer: t('accent1', L ? 900 : 100),
    secondaryContainer: t('accent2', L ? 100 : 700),
    onSecondaryContainer: t('accent2', L ? 900 : 100),
    tertiaryContainer: t('accent3', L ? 100 : 700),
    onTertiaryContainer: t('accent3', L ? 900 : 100),
    background: t('neutral1', L ? 10 : 900),
    surface: t('neutral1', L ? 10 : 900),
    surfaceContainerLow: t('neutral1', L ? 50 : 900),
    surfaceContainer: t('neutral1', L ? 50 : 800),
    surfaceContainerHigh: t('neutral1', L ? 100 : 800),
    surfaceContainerHighest: t('neutral1', L ? 100 : 700),
    onSurface: t('neutral1', L ? 900 : 100),
    onSurfaceVariant: t('neutral2', L ? 700 : 200),
    outline: t('neutral2', L ? 500 : 400),
    outlineVariant: t('neutral2', L ? 200 : 700),
    error: fallback.error,
    errorContainer: fallback.errorContainer,
    onErrorContainer: fallback.onErrorContainer,
    inverseSurface: t('neutral1', L ? 800 : 100),
    inverseOnSurface: t('neutral1', L ? 50 : 800),
    scrim: fallback.scrim,
  };
}

const apiLevel = Platform.OS === 'android' ? Number(Platform.Version) : 0;

const schemes = {
  light: apiLevel >= 34 ? system('light', light) : apiLevel >= 31 ? tonal('light', light) : light,
  dark: apiLevel >= 34 ? system('dark', dark) : apiLevel >= 31 ? tonal('dark', dark) : dark,
};

/** Plain hex values, for APIs that can't take PlatformColor (navigation theme, status bar). */
export const staticColors = { light, dark };

/** The app's colours. On Android these are `PlatformColor`s, so never do string or alpha maths on them. */
export function useColors(): Colors {
  return useColorScheme() === 'dark' ? schemes.dark : schemes.light;
}

export function useIsDark(): boolean {
  return useColorScheme() === 'dark';
}

/** Material 3 type scale (Roboto is the Android system font). */
export const typography = {
  displaySmall: { fontSize: 36, lineHeight: 44 },
  headlineMedium: { fontSize: 28, lineHeight: 36 },
  headlineSmall: { fontSize: 24, lineHeight: 32 },
  titleLarge: { fontSize: 22, lineHeight: 28 },
  titleMedium: { fontSize: 16, lineHeight: 24, fontWeight: '500' as const, letterSpacing: 0.15 },
  titleSmall: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const, letterSpacing: 0.1 },
  bodyLarge: { fontSize: 16, lineHeight: 24, letterSpacing: 0.5 },
  bodyMedium: { fontSize: 14, lineHeight: 20, letterSpacing: 0.25 },
  bodySmall: { fontSize: 12, lineHeight: 16, letterSpacing: 0.4 },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const, letterSpacing: 0.1 },
  labelMedium: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const, letterSpacing: 0.5 },
};

export type TypeVariant = keyof typeof typography;

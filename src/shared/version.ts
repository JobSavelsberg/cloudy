import Constants from 'expo-constants';

import { versionLabel } from './format';

const config = Constants.expoConfig;

/** Which build this is. Set by the release workflow (.github/workflows/release.yml). */
export const VERSION = versionLabel(
  config?.version,
  config?.android?.versionCode,
  config?.extra?.commit as string | undefined,
);

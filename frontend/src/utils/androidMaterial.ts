import { Platform, PressableAndroidRippleConfig } from 'react-native';

import { VybeAlpha } from '@/constants/vybe';

export const isAndroid = Platform.OS === 'android';

export type MaterialRippleTone = 'light' | 'dark' | 'danger';

/**
 * Returns a tokenized Android Material ripple configuration on Android,
 * or undefined on iOS/web so cross-platform Pressable components feel native.
 * Uses only centralized VybeAlpha tokens (zero hardcoded hex/rgba values).
 */
export function getMaterialRipple(
  tone: MaterialRippleTone = 'light',
  borderless = false
): PressableAndroidRippleConfig | undefined {
  if (!isAndroid) return undefined;

  const color =
    tone === 'dark'
      ? VybeAlpha.whiteLine22
      : tone === 'danger'
        ? VybeAlpha.errorTint28
        : VybeAlpha.goldTint22;

  return {
    color,
    borderless,
    foreground: true,
  };
}

/**
 * Maps semantic Material 3 elevation levels to Android dp elevation.
 */
export function getMaterialElevation(level: 0 | 1 | 2 | 3) {
  if (!isAndroid) return undefined;
  const dp = level === 0 ? 0 : level === 1 ? 1 : level === 2 ? 3 : 6;
  return { elevation: dp };
}

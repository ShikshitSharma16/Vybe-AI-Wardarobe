import { StyleSheet, View } from 'react-native';

import { VybeAlpha, VybeColors, VybeRadii } from '@/constants/vybe';
import { AppIcon, AppIconPlatformName } from './AppIcon';

export type VybeIllustrationVariant =
  | 'wardrobe-empty'
  | 'outfit-empty'
  | 'search-empty'
  | 'ai-focus'
  | 'studio-frame';

type VybeIllustrationProps = {
  variant: VybeIllustrationVariant;
  icon?: AppIconPlatformName;
  tone?: 'light' | 'dark';
};

const VARIANT_ICON: Record<VybeIllustrationVariant, AppIconPlatformName> = {
  'wardrobe-empty': 'hanger',
  'outfit-empty': 'sparkles',
  'search-empty': 'search',
  'ai-focus': 'mic',
  'studio-frame': 'photo_camera',
};

/**
 * Lightweight architectural emblem/illustration primitive styled cleanly
 * without raster asset overhead or third-party SVG dependency bloat.
 */
export function VybeIllustration({
  variant,
  icon,
  tone = 'light',
}: VybeIllustrationProps) {
  const isDark = tone === 'dark';
  const resolvedIcon = icon || VARIANT_ICON[variant];

  return (
    <View style={styles.stage}>
      <View
        style={[
          styles.outerHalo,
          isDark ? styles.outerHaloDark : styles.outerHaloLight,
        ]}
      />
      <View
        style={[
          styles.innerMedallion,
          isDark ? styles.innerMedallionDark : styles.innerMedallionLight,
        ]}
      >
        <View style={styles.cornerTickTop} />
        <View style={styles.cornerTickBottom} />
        <AppIcon
          name={resolvedIcon}
          size={24}
          color={isDark ? VybeColors.softGold : VybeColors.champagneBronze}
          active
        />
      </View>
      <View style={styles.accentDot} />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: 82,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  outerHalo: {
    position: 'absolute',
    width: 78,
    height: 78,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  outerHaloLight: {
    borderColor: VybeColors.warmTaupe,
    backgroundColor: VybeColors.champagneSoft,
  },
  outerHaloDark: {
    borderColor: VybeAlpha.goldBorder35,
    backgroundColor: VybeColors.graphite,
  },
  innerMedallion: {
    width: 54,
    height: 54,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  innerMedallionLight: {
    backgroundColor: VybeColors.white,
    borderColor: VybeColors.hairline,
  },
  innerMedallionDark: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeAlpha.goldBorder35,
  },
  cornerTickTop: {
    position: 'absolute',
    top: 4,
    width: 10,
    height: 1.5,
    backgroundColor: VybeColors.softGold,
  },
  cornerTickBottom: {
    position: 'absolute',
    bottom: 4,
    width: 10,
    height: 1.5,
    backgroundColor: VybeColors.softGold,
  },
  accentDot: {
    position: 'absolute',
    top: 8,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.softGold,
    borderWidth: 1.5,
    borderColor: VybeColors.white,
  },
});

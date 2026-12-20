import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import {
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';

export type SectionCardVariant =
  | 'elevated'
  | 'linen'
  | 'obsidian'
  | 'hairline'
  | 'champagne';

type SectionCardProps = {
  children: ReactNode;
  variant?: SectionCardVariant;
  padding?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Standardized surface card prioritizing clean tonal contrast across
 * Warm Ivory light surfaces and selective Obsidian AI surfaces.
 */
export function SectionCard({
  children,
  variant = 'elevated',
  padding = VybeSpacing.md,
  style,
}: SectionCardProps) {
  return (
    <View
      style={[
        styles.base,
        variant === 'elevated' && styles.elevated,
        variant === 'linen' && styles.linen,
        variant === 'obsidian' && styles.obsidian,
        variant === 'hairline' && styles.hairline,
        variant === 'champagne' && styles.champagne,
        { padding },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: VybeRadii.sm,
  },
  elevated: {
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  linen: {
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.warmTaupe,
  },
  obsidian: {
    backgroundColor: VybeColors.obsidian,
    borderWidth: 1,
    borderColor: VybeAlpha.goldBorder35,
    ...VybeElevation.elevatedHero,
  },
  hairline: {
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  champagne: {
    backgroundColor: VybeColors.champagneSoft,
    borderWidth: 1,
    borderColor: VybeColors.champagne,
  },
});

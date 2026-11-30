import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import {
  VybeColors,
  VybeElevation,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';

export type SectionCardVariant = 'elevated' | 'linen' | 'obsidian' | 'hairline';

type SectionCardProps = {
  children: ReactNode;
  variant?: SectionCardVariant;
  padding?: number;
  style?: StyleProp<ViewStyle>;
};

/**
 * Standardized surface card prioritizing clean tonal contrast over heavy boxes.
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
    borderRadius: VybeRadii.lg,
  },
  elevated: {
    backgroundColor: VybeColors.white,
    ...VybeElevation.subtleCard,
  },
  linen: {
    backgroundColor: VybeColors.linen,
  },
  obsidian: {
    backgroundColor: VybeColors.obsidian,
  },
  hairline: {
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
});


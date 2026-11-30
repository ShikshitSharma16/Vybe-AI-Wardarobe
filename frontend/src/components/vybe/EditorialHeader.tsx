import { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { VybeColors, VybeSpacing, VybeTypeScale } from '@/constants/vybe';

type EditorialHeaderProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  rightSlot?: ReactNode;
  showDivider?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Luxury editorial section/screen masthead pairing monospaced eyebrow
 * telemetry with serif display typography and an optional right accessory.
 */
export function EditorialHeader({
  eyebrow,
  title,
  subtitle,
  rightSlot,
  showDivider = false,
  style,
}: EditorialHeaderProps) {
  return (
    <View style={[styles.container, showDivider && styles.divider, style]}>
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text style={styles.title}>{title}</Text>
        </View>
        {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: VybeSpacing.md,
  },
  divider: {
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  titleBlock: {
    flex: 1,
  },
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: VybeSpacing.xxs,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
  },
  subtitle: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.xs,
  },
  rightSlot: {
    paddingTop: VybeSpacing.xxs,
  },
});


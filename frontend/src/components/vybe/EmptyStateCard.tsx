import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon, AppIconPlatformName } from './AppIcon';

type EmptyStateCardProps = {
  icon?: AppIconPlatformName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyStateCard({
  icon = 'sparkles',
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.iconCircle}>
        <AppIcon
          name={icon}
          size={22}
          color={VybeColors.champagneBronze}
          active
        />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
        >
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    paddingVertical: VybeSpacing.xl,
    paddingHorizontal: VybeSpacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    ...VybeElevation.subtleCard,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.linen,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: VybeSpacing.sm,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
    textAlign: 'center',
    marginBottom: VybeSpacing.xs,
  },
  description: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    textAlign: 'center',
    maxWidth: 290,
  },
  button: {
    marginTop: VybeSpacing.md,
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    backgroundColor: VybeColors.obsidian,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: VybeRadii.pill,
  },
  pressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.canvas,
    fontSize: 13,
  },
});

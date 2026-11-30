import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Animated, { FadeInUp, ReduceMotion } from 'react-native-reanimated';

import {
  VybeColors,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';

export type ToastBannerVariant = 'success' | 'warning' | 'error' | 'info';

type ToastBannerProps = {
  visible?: boolean;
  variant?: ToastBannerVariant;
  title?: string;
  message: string;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
};

const VARIANT_CONFIG: Record<
  ToastBannerVariant,
  { bg: string; fg: string; icon: string }
> = {
  success: {
    bg: VybeColors.successBg,
    fg: VybeColors.success,
    icon: 'checkmark.circle',
  },
  warning: {
    bg: VybeColors.warningBg,
    fg: VybeColors.warning,
    icon: 'warning',
  },
  error: {
    bg: VybeColors.errorBg,
    fg: VybeColors.error,
    icon: 'error',
  },
  info: {
    bg: VybeColors.sageMist,
    fg: VybeColors.atelierOlive,
    icon: 'info',
  },
};

/**
 * Clean inline feedback banner with subtle reduced-motion-aware entrance.
 */
export function ToastBanner({
  visible = true,
  variant = 'info',
  title,
  message,
  onDismiss,
  style,
}: ToastBannerProps) {
  if (!visible || !message) return null;

  const cfg = VARIANT_CONFIG[variant];

  return (
    <Animated.View
      entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}
      style={[styles.banner, { backgroundColor: cfg.bg }, style]}
      accessibilityRole="alert"
    >
      <View style={styles.iconWrap}>
        <AppIcon name={cfg.icon} size={18} color={cfg.fg} />
      </View>
      <View style={styles.textWrap}>
        {title ? (
          <Text style={[styles.title, { color: cfg.fg }]}>{title}</Text>
        ) : null}
        <Text style={[styles.message, { color: cfg.fg }]}>{message}</Text>
      </View>
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          style={styles.dismissBtn}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
        >
          <AppIcon name="close" size={16} color={cfg.fg} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: VybeRadii.md,
    paddingVertical: VybeSpacing.sm,
    paddingHorizontal: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  iconWrap: {
    paddingTop: 1,
  },
  textWrap: {
    flex: 1,
  },
  title: {
    ...VybeTypeScale.caption,
    fontWeight: '700',
    marginBottom: 2,
  },
  message: {
    ...VybeTypeScale.bodySmall,
  },
  dismissBtn: {
    minWidth: VybeLayout.touchTargetMin,
    minHeight: VybeLayout.touchTargetMin,
    marginVertical: -10,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});


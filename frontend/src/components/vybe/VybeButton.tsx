import { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

import {
  VybeColors,
  VybeElevation,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon, AppIconPlatformName } from './AppIcon';
import { getMaterialRipple, isAndroid } from '@/utils/androidMaterial';

export type VybeButtonVariant =
  | 'primary'
  | 'secondary'
  | 'gold'
  | 'olive'
  | 'ghost'
  | 'destructive';

type VybeButtonProps = {
  label: string;
  onPress: () => void;
  variant?: VybeButtonVariant;
  size?: 'regular' | 'compact';
  icon?: AppIconPlatformName;
  rightIcon?: AppIconPlatformName;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  children?: ReactNode;
};

/**
 * Standardized accessible VYBE pill action button enforcing consistent touch targets,
 * tonal luxury hierarchy, press feedback, and clean spinner ergonomics.
 */
export function VybeButton({
  label,
  onPress,
  variant = 'primary',
  size = 'regular',
  icon,
  rightIcon,
  loading = false,
  loadingLabel,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style,
  textStyle,
  children,
}: VybeButtonProps) {
  const isDisabled = disabled || loading;

  const fgColor =
    variant === 'primary'
      ? VybeColors.white
      : variant === 'olive'
        ? VybeColors.white
        : variant === 'gold'
          ? VybeColors.obsidian
          : variant === 'secondary'
            ? VybeColors.accent
            : variant === 'destructive'
              ? VybeColors.error
              : VybeColors.ink;

  const rippleTone =
    variant === 'primary' || variant === 'olive'
      ? 'dark'
      : variant === 'destructive'
        ? 'danger'
        : 'light';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      android_ripple={isDisabled ? undefined : getMaterialRipple(rippleTone)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        size === 'compact' ? styles.compactHeight : styles.regularHeight,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'gold' && styles.gold,
        variant === 'olive' && styles.olive,
        variant === 'ghost' && styles.ghost,
        variant === 'destructive' && styles.destructive,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={fgColor} />
          <Text
            maxFontSizeMultiplier={1.25}
            style={[
              styles.label,
              size === 'compact' && styles.compactLabel,
              { color: fgColor },
              textStyle,
            ]}
            numberOfLines={1}
          >
            {loadingLabel || label}
          </Text>
        </View>
      ) : children ? (
        children
      ) : (
        <View style={styles.row}>
          {icon ? (
            <AppIcon
              name={icon}
              size={size === 'compact' ? 15 : 17}
              color={fgColor}
              active
            />
          ) : null}
          <Text
            maxFontSizeMultiplier={1.25}
            style={[
              styles.label,
              size === 'compact' && styles.compactLabel,
              { color: fgColor },
              textStyle,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
          {rightIcon ? (
            <AppIcon
              name={rightIcon}
              size={size === 'compact' ? 14 : 16}
              color={fgColor}
            />
          ) : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: VybeRadii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.lg,
    overflow: isAndroid ? 'hidden' : 'visible',
  },
  regularHeight: {
    minHeight: VybeLayout.buttonHeight,
  },
  compactHeight: {
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    minHeight: 20,
  },
  primary: {
    backgroundColor: VybeColors.inkStrong,
    ...VybeElevation.subtleCard,
  },
  secondary: {
    backgroundColor: VybeColors.accentTint,
    borderWidth: 1,
    borderColor: VybeColors.accentBorder,
  },
  gold: {
    backgroundColor: VybeColors.softGold,
    ...VybeElevation.subtleCard,
  },
  olive: {
    backgroundColor: VybeColors.atelierOlive,
    ...VybeElevation.subtleCard,
  },
  ghost: {
    backgroundColor: 'transparent',
    paddingHorizontal: VybeSpacing.sm,
  },
  destructive: {
    backgroundColor: VybeColors.errorBg,
    borderWidth: 1,
    borderColor: VybeColors.errorBorder,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: isAndroid
    ? { opacity: 0.96 }
    : {
        opacity: 0.88,
        transform: [{ scale: VybeMotion.pressScale }],
      },
  label: {
    ...VybeTypeScale.button,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  compactLabel: {
    fontSize: 13,
    lineHeight: 17,
  },
});

import { useState } from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';

import {
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon, AppIconPlatformName } from './AppIcon';

type VybeTextInputProps = TextInputProps & {
  label?: string;
  helperText?: string;
  leftIcon?: AppIconPlatformName;
  onClear?: () => void;
  containerStyle?: StyleProp<ViewStyle>;
  inputWrapperStyle?: StyleProp<ViewStyle>;
  tone?: 'light' | 'dark';
};

/**
 * Accessible centralized VYBE input field with Warm Ivory surface,
 * Champagne Gold focus highlight, and optional clear button.
 */
export function VybeTextInput({
  label,
  helperText,
  leftIcon,
  onClear,
  value,
  containerStyle,
  inputWrapperStyle,
  style,
  tone = 'light',
  onFocus,
  onBlur,
  ...rest
}: VybeTextInputProps) {
  const [focused, setFocused] = useState(false);
  const isDark = tone === 'dark';
  const showClear = Boolean(onClear && typeof value === 'string' && value.length > 0);

  return (
    <View style={containerStyle}>
      {label ? (
        <Text
          style={[
            styles.label,
            isDark && { color: VybeColors.champagne },
          ]}
        >
          {label}
        </Text>
      ) : null}
      {helperText ? (
        <Text
          style={[
            styles.helper,
            isDark && { color: VybeColors.mutedSage },
          ]}
        >
          {helperText}
        </Text>
      ) : null}

      <View
        style={[
          styles.wrapper,
          isDark ? styles.wrapperDark : styles.wrapperLight,
          focused && (isDark ? styles.wrapperFocusDark : styles.wrapperFocusLight),
          rest.multiline && styles.multilineWrap,
          inputWrapperStyle,
        ]}
      >
        {leftIcon ? (
          <View style={styles.leftIcon}>
            <AppIcon
              name={leftIcon}
              size={17}
              color={focused ? VybeColors.champagneBronze : VybeColors.mutedStone}
            />
          </View>
        ) : null}

        <TextInput
          value={value}
          placeholderTextColor={
            isDark ? VybeColors.mutedSage : VybeColors.mutedStone
          }
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            isDark && styles.inputDark,
            rest.multiline && styles.multilineInput,
            style,
          ]}
          {...rest}
        />

        {showClear ? (
          <Pressable
            onPress={onClear}
            style={styles.clearBtn}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Clear text"
          >
            <AppIcon
              name="close"
              size={16}
              color={isDark ? VybeColors.champagne : VybeColors.slateInk}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.2,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.xxs + 2,
  },
  helper: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
    marginTop: -2,
    marginBottom: VybeSpacing.xs,
  },
  wrapper: {
    minHeight: VybeLayout.inputHeight,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.sm + 2,
  },
  wrapperLight: {
    backgroundColor: VybeColors.canvas,
    borderColor: VybeColors.inputBorder,
  },
  wrapperDark: {
    backgroundColor: VybeColors.graphite,
    borderColor: VybeColors.darkElevated,
  },
  wrapperFocusLight: {
    borderColor: VybeColors.focusBorder,
    backgroundColor: VybeColors.white,
  },
  wrapperFocusDark: {
    borderColor: VybeColors.softGold,
  },
  multilineWrap: {
    minHeight: 82,
    alignItems: 'flex-start',
    paddingVertical: VybeSpacing.sm,
  },
  leftIcon: {
    marginRight: VybeSpacing.xs,
  },
  input: {
    flex: 1,
    fontFamily: VybeFonts.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: VybeColors.ink,
    padding: 0,
  },
  inputDark: {
    color: VybeColors.canvas,
  },
  multilineInput: {
    minHeight: 62,
    textAlignVertical: 'top',
  },
  clearBtn: {
    minWidth: VybeLayout.touchTargetMin,
    minHeight: VybeLayout.touchTargetMin,
    marginRight: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

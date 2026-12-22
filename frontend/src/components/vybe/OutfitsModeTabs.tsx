import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import {
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';

export type StudioMode = 'generate' | 'assistant' | 'saved';

const STUDIO_TABS: readonly { key: StudioMode; label: string }[] = [
  { key: 'generate', label: 'Generate' },
  { key: 'assistant', label: 'AI Stylist' },
  { key: 'saved', label: 'Saved Looks' },
];

type OutfitsModeTabsProps = {
  mode: StudioMode;
  onSelectMode: (mode: StudioMode) => void;
  showStyleCheckBar?: boolean;
  onOpenStyleCheck: () => void;
};

/**
 * Animated Atelier segmented switcher for Outfits Studio modes plus
 * the compact Visual Style Check entry bar.
 */
export function OutfitsModeTabs({
  mode,
  onSelectMode,
  showStyleCheckBar = true,
  onOpenStyleCheck,
}: OutfitsModeTabsProps) {
  const reducedMotion = useReducedMotion();
  const [containerWidth, setContainerWidth] = useState(0);
  const translateX = useSharedValue(0);

  const activeIndex = Math.max(
    0,
    STUDIO_TABS.findIndex((t) => t.key === mode)
  );
  const innerWidth = Math.max(0, containerWidth - 8);
  const segmentWidth = innerWidth / STUDIO_TABS.length;

  useEffect(() => {
    if (segmentWidth <= 0) return;
    const target = activeIndex * segmentWidth;
    if (reducedMotion) {
      translateX.value = target;
    } else {
      translateX.value = withTiming(target, {
        duration: VybeMotion.fast,
        easing: Easing.out(Easing.cubic),
      });
    }
    return () => {
      cancelAnimation(translateX);
    };
  }, [activeIndex, reducedMotion, segmentWidth, translateX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0 && nextWidth !== containerWidth) {
      setContainerWidth(nextWidth);
    }
  };

  return (
    <View>
      <View style={styles.modeTabs} onLayout={handleLayout}>
        {segmentWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeIndicator,
              { width: segmentWidth },
              indicatorStyle,
            ]}
          />
        ) : null}

        {STUDIO_TABS.map((tab) => {
          const active = mode === tab.key;
          return (
            <Pressable
              key={tab.key}
              style={styles.modeTab}
              onPress={() => onSelectMode(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[styles.modeTabText, active && styles.modeTabTextActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showStyleCheckBar ? (
        <Pressable
          style={({ pressed }) => [
            styles.standaloneCheckBar,
            pressed && styles.pressed,
          ]}
          onPress={onOpenStyleCheck}
          accessibilityRole="button"
          accessibilityLabel="Style Check"
        >
          <View style={styles.standaloneIconRing}>
            <AppIcon
              name="photo_camera"
              size={16}
              color={VybeColors.accent}
            />
          </View>
          <Text style={styles.standaloneCheckTitle} numberOfLines={1}>
            Style Check
          </Text>
          <AppIcon
            name="chevron_right"
            size={16}
            color={VybeColors.mutedStone}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
    position: 'relative',
  },
  activeIndicator: {
    position: 'absolute',
    top: 4,
    left: 4,
    bottom: 4,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
  },
  modeTab: {
    flex: 1,
    minHeight: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.xs,
  },
  modeTabText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.slateInk,
  },
  modeTabTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.white,
  },
  standaloneCheckBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
  },
  standaloneIconRing: {
    width: 32,
    height: 32,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  standaloneCheckTitle: {
    flex: 1,
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: VybeColors.inkStrong,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
});

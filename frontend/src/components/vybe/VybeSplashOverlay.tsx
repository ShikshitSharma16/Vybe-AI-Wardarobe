import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { VybeColors, VybeFontFallbacks, VybeFonts } from '@/constants/vybe';

type VybeSplashOverlayProps = {
  appReady: boolean;
  fontsReady: boolean;
};

/**
 * Restrained VYBE Atelier splash overlay bridging native splash dismissal
 * smoothly into the Alabaster workspace while honoring reduced motion.
 */
export function VybeSplashOverlay({
  appReady,
  fontsReady,
}: VybeSplashOverlayProps) {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const overlayOpacity = useSharedValue(1);
  const contentOpacity = useSharedValue(reducedMotion ? 1 : 0.86);
  const contentScale = useSharedValue(reducedMotion ? 1 : 0.97);

  useEffect(() => {
    if (reducedMotion) {
      contentOpacity.value = 1;
      contentScale.value = 1;
      return;
    }
    contentOpacity.value = withTiming(1, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
    });
    contentScale.value = withTiming(1, {
      duration: 320,
      easing: Easing.out(Easing.cubic),
    });
  }, [contentOpacity, contentScale, reducedMotion]);

  useEffect(() => {
    if (!appReady) return;
    const delayMs = reducedMotion ? 40 : 120;
    const durationMs = reducedMotion ? 160 : 380;
    overlayOpacity.value = withDelay(
      delayMs,
      withTiming(
        0,
        {
          duration: durationMs,
          easing: Easing.out(Easing.quad),
        },
        (finished) => {
          'worklet';
          if (finished) {
            scheduleOnRN(setVisible, false);
          }
        }
      )
    );
  }, [appReady, overlayOpacity, reducedMotion]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const brandStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.value,
    transform: [{ scale: contentScale.value }],
  }));

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.overlay, containerStyle]}
      accessibilityElementsHidden
    >
      <Animated.View style={[styles.brandLockup, brandStyle]}>
        <Text
          style={[
            styles.wordmark,
            {
              fontFamily: fontsReady
                ? VybeFonts.serifBold
                : VybeFontFallbacks.serif,
            },
          ]}
        >
          VYBE
        </Text>
        <View style={styles.rule} />
        <Text
          style={[
            styles.tagline,
            {
              fontFamily: fontsReady
                ? VybeFonts.monoMedium
                : VybeFontFallbacks.mono,
            },
          ]}
        >
          WARDROBE INTELLIGENCE
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  brandLockup: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  wordmark: {
    fontSize: 44,
    letterSpacing: 7,
    color: VybeColors.canvas,
  },
  rule: {
    width: 36,
    height: 1.5,
    backgroundColor: VybeColors.champagneBronze,
    marginVertical: 14,
  },
  tagline: {
    fontSize: 10,
    letterSpacing: 3.2,
    color: VybeColors.sageMist,
  },
});

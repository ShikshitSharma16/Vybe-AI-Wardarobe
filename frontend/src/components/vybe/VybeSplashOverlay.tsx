import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { VybeColors, VybeMotion } from '@/constants/vybe';
import { VybeBrandMark } from './VybeBrandMark';

type VybeSplashOverlayProps = {
  appReady: boolean;
  fontsReady: boolean;
};

/**
 * Restrained VYBE Atelier splash overlay bridging native splash dismissal
 * smoothly into the Warm Ivory workspace while honoring reduced motion
 * and guaranteeing clean unmounting on native and web.
 */
export function VybeSplashOverlay({
  appReady,
  fontsReady,
}: VybeSplashOverlayProps) {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const overlayOpacity = useSharedValue(1);
  const contentOpacity = useSharedValue(reducedMotion ? 1 : 0.88);
  const contentScale = useSharedValue(reducedMotion ? 1 : 0.97);

  useEffect(() => {
    if (reducedMotion) {
      contentOpacity.value = 1;
      contentScale.value = 1;
      return;
    }
    contentOpacity.value = withTiming(1, {
      duration: VybeMotion.fast,
      easing: Easing.out(Easing.cubic),
    });
    contentScale.value = withTiming(1, {
      duration: VybeMotion.normal,
      easing: Easing.out(Easing.cubic),
    });
  }, [contentOpacity, contentScale, reducedMotion]);

  useEffect(() => {
    if (!appReady) return;
    const delayMs = reducedMotion ? 20 : 90;
    const durationMs = reducedMotion ? 120 : 280;
    overlayOpacity.value = withDelay(
      delayMs,
      withTiming(0, {
        duration: durationMs,
        easing: Easing.out(Easing.quad),
      })
    );
    // Deterministic JS unmount guarantees overlay never lingers on web or slow frames
    const unmountTimer = setTimeout(() => {
      setVisible(false);
    }, delayMs + durationMs + 40);

    return () => clearTimeout(unmountTimer);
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
        <View style={styles.frameCornerTL} />
        <View style={styles.frameCornerBR} />
        <VybeBrandMark
          tone="dark"
          size="hero"
          showTagline
          fontsReady={fontsReady}
        />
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
    paddingHorizontal: 36,
    paddingVertical: 28,
    position: 'relative',
  },
  frameCornerTL: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 14,
    height: 14,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: VybeColors.softGold,
  },
  frameCornerBR: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: VybeColors.softGold,
  },
});

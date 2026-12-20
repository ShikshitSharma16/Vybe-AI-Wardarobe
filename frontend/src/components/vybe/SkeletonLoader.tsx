import { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { VybeAlpha, VybeColors, VybeRadii, VybeSpacing } from '@/constants/vybe';

function SkeletonBlock({
  height,
  width = '100%',
  borderRadius = VybeRadii.sm,
  style,
}: {
  height: number;
  width?: number | `${number}%`;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    if (reducedMotion) {
      pulse.value = 0.7;
      return;
    }
    pulse.value = withRepeat(
      withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    return () => {
      cancelAnimation(pulse);
    };
  }, [pulse, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  return (
    <Animated.View
      style={[
        {
          height,
          width,
          borderRadius,
          backgroundColor: VybeAlpha.skeletonBase,
        },
        animStyle,
        style,
      ]}
    />
  );
}

/**
 * Battery-conscious editorial skeleton cards replacing bare spinner placeholders.
 */
export function HeroLookSkeleton() {
  return (
    <View style={styles.heroWrap} accessibilityLabel="Loading featured look">
      <View style={styles.collageRow}>
        <SkeletonBlock
          height={230}
          width="60%"
          borderRadius={VybeRadii.lg}
        />
        <View style={styles.sideCol}>
          <SkeletonBlock height={110} borderRadius={VybeRadii.md} />
          <SkeletonBlock height={110} borderRadius={VybeRadii.md} />
        </View>
      </View>
      <SkeletonBlock height={12} width="42%" style={{ marginTop: 12 }} />
      <SkeletonBlock height={24} width="78%" style={{ marginTop: 6 }} />
      <SkeletonBlock height={14} width="92%" style={{ marginTop: 6 }} />
    </View>
  );
}

export function GarmentGridSkeleton({ count = 4 }: { count?: number }) {
  const items = Array.from({ length: count });
  return (
    <View style={styles.gridWrap} accessibilityLabel="Loading wardrobe garments">
      {items.map((_, idx) => (
        <View key={idx} style={styles.gridTile}>
          <SkeletonBlock height={206} borderRadius={VybeRadii.md} />
          <SkeletonBlock height={10} width="40%" style={{ marginTop: 8 }} />
          <SkeletonBlock height={15} width="78%" style={{ marginTop: 4 }} />
          <SkeletonBlock height={12} width="55%" style={{ marginTop: 4 }} />
        </View>
      ))}
    </View>
  );
}

export function OutfitCardSkeleton() {
  return (
    <View style={styles.outfitCard} accessibilityLabel="Loading outfit recommendation">
      <View style={styles.outfitHeadRow}>
        <View style={{ flex: 1, gap: 6 }}>
          <SkeletonBlock height={10} width="44%" />
          <SkeletonBlock height={22} width="82%" />
        </View>
        <SkeletonBlock height={40} width={72} borderRadius={VybeRadii.sm} />
      </View>
      <View style={styles.piecesRow}>
        <SkeletonBlock height={146} width={112} borderRadius={VybeRadii.md} />
        <SkeletonBlock height={146} width={112} borderRadius={VybeRadii.md} />
        <SkeletonBlock height={146} width={112} borderRadius={VybeRadii.md} />
      </View>
      <SkeletonBlock height={56} borderRadius={VybeRadii.md} style={{ marginTop: 14 }} />
      <SkeletonBlock height={48} borderRadius={VybeRadii.pill} style={{ marginTop: 14 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  heroWrap: {
    marginBottom: VybeSpacing.md,
  },
  collageRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  sideCol: {
    flex: 1,
    gap: VybeSpacing.sm,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: VybeSpacing.md,
    paddingTop: VybeSpacing.xs,
  },
  gridTile: {
    width: '48%',
  },
  outfitCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md + 2,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.lg,
  },
  outfitHeadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
  },
  piecesRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
});

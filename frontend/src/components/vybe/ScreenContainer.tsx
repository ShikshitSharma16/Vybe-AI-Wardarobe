import { ReactNode } from 'react';
import {
  Platform,
  RefreshControlProps,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Edge, useSafeAreaInsets } from 'react-native-safe-area-context';

import { VybeColors, VybeSpacing } from '@/constants/vybe';
import { useResponsiveLayout } from '@/utils/responsive';

type ScreenContainerProps = {
  children: ReactNode;
  scrollable?: boolean;
  edges?: Edge[];
  horizontalPadding?: number;
  backgroundColor?: string;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

const toNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/**
 * Safe-area-aware editorial screen wrapper on the Studio Gallery canvas.
 * Merges caller contentContainerStyle safely so top/bottom system insets and
 * responsive horizontal gutters are never accidentally wiped out.
 */
export function ScreenContainer({
  children,
  scrollable = true,
  edges = ['top'],
  horizontalPadding,
  backgroundColor = VybeColors.canvasWarm,
  refreshControl,
  style,
  contentContainerStyle,
}: ScreenContainerProps) {
  const insets = useSafeAreaInsets();
  const { horizontalGutter, maxContentWidth } = useResponsiveLayout();
  const effectivePadding = horizontalPadding ?? horizontalGutter;

  const flatCallerStyle = StyleSheet.flatten(contentContainerStyle) || {};
  const {
    padding: callerPadding,
    paddingVertical: callerPaddingVertical,
    paddingHorizontal: callerPaddingHorizontal,
    paddingTop: callerPaddingTop,
    paddingBottom: callerPaddingBottom,
    paddingLeft: callerPaddingLeft,
    paddingRight: callerPaddingRight,
    ...restCallerContentStyle
  } = flatCallerStyle;

  const resolvedCallerTop =
    toNumber(callerPaddingTop) ??
    toNumber(callerPaddingVertical) ??
    toNumber(callerPadding);
  const resolvedCallerBottom =
    toNumber(callerPaddingBottom) ??
    toNumber(callerPaddingVertical) ??
    toNumber(callerPadding);
  const resolvedCallerLeft =
    toNumber(callerPaddingLeft) ??
    toNumber(callerPaddingHorizontal) ??
    toNumber(callerPadding);
  const resolvedCallerRight =
    toNumber(callerPaddingRight) ??
    toNumber(callerPaddingHorizontal) ??
    toNumber(callerPadding);

  const safeTop = edges.includes('top')
    ? Math.max(resolvedCallerTop ?? VybeSpacing.sm, VybeSpacing.sm)
    : (resolvedCallerTop ?? 0);

  const safeBottom = edges.includes('bottom')
    ? Math.max(insets.bottom, VybeSpacing.lg) +
      Math.max(resolvedCallerBottom ?? VybeSpacing.md, VybeSpacing.xs)
    : Math.max(resolvedCallerBottom ?? VybeSpacing.xl, VybeSpacing.xl);

  const safeLeft =
    (edges.includes('left') ? insets.left : 0) +
    (resolvedCallerLeft ?? effectivePadding);
  const safeRight =
    (edges.includes('right') ? insets.right : 0) +
    (resolvedCallerRight ?? effectivePadding);

  const nonScrollInsetStyle: ViewStyle = {
    paddingTop: edges.includes('top') ? insets.top + VybeSpacing.sm : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: (edges.includes('left') ? insets.left : 0) + effectivePadding,
    paddingRight:
      (edges.includes('right') ? insets.right : 0) + effectivePadding,
  };

  if (!scrollable) {
    return (
      <View
        style={[
          styles.base,
          { backgroundColor },
          nonScrollInsetStyle,
          style,
        ]}
      >
        <View
          style={[
            styles.innerWidth,
            styles.innerWidthFill,
            { maxWidth: maxContentWidth },
          ]}
        >
          {children}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.base, { backgroundColor }]}>
      {edges.includes('top') && insets.top > 0 ? (
        <View style={{ height: insets.top, backgroundColor }} />
      ) : null}
      <ScrollView
        style={[styles.base, { backgroundColor }, style]}
        contentContainerStyle={[
          styles.scrollContent,
          restCallerContentStyle,
          {
            paddingTop: safeTop,
            paddingBottom: safeBottom,
            paddingLeft: safeLeft,
            paddingRight: safeRight,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        <View style={[styles.innerWidth, { maxWidth: maxContentWidth }]}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  innerWidth: {
    width: '100%',
    alignSelf: 'center',
  },
  innerWidthFill: {
    flex: 1,
  },
});

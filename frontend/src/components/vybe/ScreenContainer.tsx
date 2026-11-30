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

import { VybeColors, VybeLayout, VybeSpacing } from '@/constants/vybe';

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

/**
 * Safe-area-aware editorial screen wrapper on Warm Alabaster canvas.
 * Preserves bottom inset even when scrollable callers customize contentContainerStyle.
 */
export function ScreenContainer({
  children,
  scrollable = true,
  edges = ['top'],
  horizontalPadding = VybeSpacing.screenGutter,
  backgroundColor = VybeColors.canvas,
  refreshControl,
  style,
  contentContainerStyle,
}: ScreenContainerProps) {
  const insets = useSafeAreaInsets();

  const insetStyle: ViewStyle = {
    paddingTop: edges.includes('top') ? Math.max(insets.top, VybeSpacing.md) : 0,
    paddingBottom: edges.includes('bottom')
      ? Math.max(insets.bottom, VybeSpacing.md)
      : VybeSpacing.lg,
    paddingLeft: edges.includes('left') ? insets.left : 0,
    paddingRight: edges.includes('right') ? insets.right : 0,
  };

  if (!scrollable) {
    return (
      <View
        style={[
          styles.base,
          { backgroundColor },
          insetStyle,
          { paddingHorizontal: horizontalPadding },
          style,
        ]}
      >
        <View style={[styles.innerWidth, styles.innerWidthFill]}>
          {children}
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.base, { backgroundColor }, style]}
      contentContainerStyle={[
        styles.scrollContent,
        insetStyle,
        { paddingHorizontal: horizontalPadding },
        contentContainerStyle,
      ]}
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
    >
      <View style={styles.innerWidth}>{children}</View>
      {edges.includes('bottom') && insets.bottom > 0 ? (
        <View style={{ height: insets.bottom }} />
      ) : null}
    </ScrollView>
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
    maxWidth: VybeLayout.maxContentWidth,
    alignSelf: 'center',
  },
  innerWidthFill: {
    flex: 1,
  },
});

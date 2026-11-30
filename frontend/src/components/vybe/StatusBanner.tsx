import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIcon } from './AppIcon';

type StatusBannerProps = {
  loading?: boolean;
  loadingText?: string;
  error?: string | null;
  onRetry?: () => void;
};

export function StatusBanner({
  loading,
  loadingText = 'Loading...',
  error,
  onRetry,
}: StatusBannerProps) {
  if (!loading && !error) return null;

  return (
    <View
      style={[styles.container, Boolean(error) && !loading && styles.errorBox]}
      accessibilityRole={error ? 'alert' : 'progressbar'}
    >
      {loading ? (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={VybeColors.champagneBronze} />
          <Text style={styles.loadingText}>{loadingText}</Text>
        </View>
      ) : (
        <View style={styles.errorRow}>
          <View style={styles.errorLeft}>
            <AppIcon name="warning" size={18} color={VybeColors.error} active />
            <Text style={styles.errorText}>{error}</Text>
          </View>
          {onRetry ? (
            <Pressable
              style={({ pressed }) => [
                styles.retryButton,
                pressed && { opacity: 0.8 },
              ]}
              onPress={onRetry}
              accessibilityRole="button"
              accessibilityLabel="Retry request"
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    paddingVertical: VybeSpacing.sm,
    paddingHorizontal: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  errorBox: {
    backgroundColor: VybeColors.errorBg,
    borderColor: VybeColors.errorBg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
  },
  loadingText: {
    ...VybeTypeScale.bodySmall,
    fontFamily: VybeFonts.sansMedium,
    color: VybeColors.slateInk,
  },
  errorRow: {
    gap: VybeSpacing.sm,
  },
  errorLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.xs,
  },
  errorText: {
    flex: 1,
    ...VybeTypeScale.bodySmall,
    color: VybeColors.error,
  },
  retryButton: {
    alignSelf: 'flex-start',
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    backgroundColor: VybeColors.obsidian,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: VybeRadii.pill,
  },
  retryText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.canvas,
  },
});

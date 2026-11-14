import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { VybeTheme } from '@/constants/vybe';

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
    <View style={styles.card}>
      {loading ? (
        <View style={styles.row}>
          <ActivityIndicator color={VybeTheme.oliveAccent} />
          <Text style={styles.loadingText}>{loadingText}</Text>
        </View>
      ) : (
        <View>
          <Text style={styles.errorText}>{error}</Text>
          {onRetry ? (
            <Pressable style={styles.retryButton} onPress={onRetry}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: VybeTheme.inkSecondary,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.dangerText,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: VybeTheme.sageTint,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: VybeTheme.olivePrimary,
  },
});


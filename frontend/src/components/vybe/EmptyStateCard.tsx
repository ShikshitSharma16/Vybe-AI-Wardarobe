import { Pressable, StyleSheet, Text, View } from 'react-native';

import { VybeTheme } from '@/constants/vybe';
import { AppIcon } from './AppIcon';
import { SymbolViewProps } from 'expo-symbols';

type EmptyStateCardProps = {
  icon?: SymbolViewProps['name'];
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyStateCard({
  icon = { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.iconCircle}>
        <AppIcon name={icon} size={24} color={VybeTheme.oliveAccent} fallback="✦" />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
      {actionLabel && onAction ? (
        <Pressable
          style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}
          onPress={onAction}
        >
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  iconCircle: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: VybeTheme.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: VybeTheme.ink,
    textAlign: 'center',
    marginBottom: 8,
  },
  description: {
    fontSize: 13,
    lineHeight: 20,
    color: VybeTheme.muted,
    textAlign: 'center',
    maxWidth: 280,
  },
  button: {
    marginTop: 16,
    backgroundColor: VybeTheme.olivePrimary,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
});


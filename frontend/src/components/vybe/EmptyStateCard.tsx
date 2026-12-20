import { StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeElevation,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { AppIconPlatformName } from './AppIcon';
import { VybeButton } from './VybeButton';
import { VybeIllustration, VybeIllustrationVariant } from './VybeIllustration';

type EmptyStateCardProps = {
  icon?: AppIconPlatformName;
  illustration?: VybeIllustrationVariant;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyStateCard({
  icon = 'sparkles',
  illustration,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateCardProps) {
  const resolvedVariant: VybeIllustrationVariant =
    illustration ||
    (icon === 'hanger'
      ? 'wardrobe-empty'
      : icon === 'search'
        ? 'search-empty'
        : 'outfit-empty');

  return (
    <View style={styles.card}>
      <VybeIllustration variant={resolvedVariant} icon={icon} />
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <VybeButton
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          size="compact"
          style={styles.button}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    paddingVertical: VybeSpacing.xl,
    paddingHorizontal: VybeSpacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    ...VybeElevation.subtleCard,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
    textAlign: 'center',
    marginTop: VybeSpacing.sm,
    marginBottom: VybeSpacing.xs,
  },
  description: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    textAlign: 'center',
    maxWidth: 296,
  },
  button: {
    marginTop: VybeSpacing.md,
  },
});

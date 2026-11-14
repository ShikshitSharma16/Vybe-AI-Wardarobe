import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { VybeTheme } from '@/constants/vybe';
import { Garment } from '@/types/vybe';

type GarmentCardProps = {
  garment: Garment;
  onPress: () => void;
};

export function GarmentCard({ garment, onPress }: GarmentCardProps) {
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
    >
      <Image
        source={{ uri: garment.imageUrl }}
        style={styles.image}
        contentFit="cover"
        transition={200}
      />

      <View style={styles.body}>
        <View style={styles.badgeRow}>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryText} numberOfLines={1}>
              {garment.category}
            </Text>
          </View>
          <Text style={styles.wearText}>{garment.wearCount ?? 0}×</Text>
        </View>

        <Text style={styles.name} numberOfLines={1}>
          {garment.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {garment.color}
          {garment.style ? ` · ${garment.style}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: VybeTheme.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.99 }],
  },
  image: {
    width: '100%',
    height: 155,
    backgroundColor: VybeTheme.surfaceMuted,
  },
  body: {
    padding: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  categoryPill: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    maxWidth: '75%',
  },
  categoryText: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
    textTransform: 'capitalize',
  },
  wearText: {
    fontSize: 11,
    fontWeight: '700',
    color: VybeTheme.muted,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginBottom: 2,
  },
  meta: {
    fontSize: 12,
    color: VybeTheme.muted,
    textTransform: 'capitalize',
  },
});


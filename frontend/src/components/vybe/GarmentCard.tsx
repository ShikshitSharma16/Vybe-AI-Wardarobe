import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { Garment } from '@/types/vybe';
import { AppIcon } from './AppIcon';

type GarmentCardProps = {
  garment: Garment;
  onPress: () => void;
};

/**
 * Editorial image-first archive tile using 3:4 lookbook proportions,
 * reliable non-collapsing image layout, and graceful fallback when missing/failed.
 */
export function GarmentCard({ garment, onPress }: GarmentCardProps) {
  const wearCount = garment.wearCount ?? 0;
  const imageUri =
    typeof garment.imageUrl === 'string' ? garment.imageUrl.trim() : '';
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const imageError = imageUri.length > 0 && failedUri === imageUri;
  const showImage = imageUri.length > 0 && !imageError;

  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${garment.name}, ${garment.category}, ${garment.color}`}
    >
      <View style={styles.imageFrame}>
        {showImage ? (
          <Image
            key={imageUri}
            source={{ uri: imageUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={200}
            cachePolicy="memory-disk"
            onError={() => setFailedUri(imageUri)}
          />
        ) : (
          <View style={styles.fallbackFrame}>
            <AppIcon
              name="hanger"
              size={24}
              color={VybeColors.champagneBronze}
            />
            <Text style={styles.fallbackText}>IMAGE UNAVAILABLE</Text>
          </View>
        )}

        <View style={styles.wearBadge}>
          <Text style={styles.wearText}>{wearCount}×</Text>
        </View>
      </View>

      <View style={styles.captionBlock}>
        <Text style={styles.categoryEyebrow} numberOfLines={1}>
          {garment.category}
        </Text>
        <Text style={styles.name} numberOfLines={1}>
          {garment.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {garment.color}
          {garment.style ? ` · ${garment.style}` : ''}
          {garment.brand ? ` · ${garment.brand}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: '100%',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  imageFrame: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    ...VybeElevation.subtleCard,
  },
  fallbackFrame: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.sm,
    backgroundColor: VybeColors.linen,
  },
  fallbackText: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.mutedStone,
    textAlign: 'center',
  },
  wearBadge: {
    position: 'absolute',
    top: VybeSpacing.xs,
    right: VybeSpacing.xs,
    zIndex: 2,
    backgroundColor: 'rgba(20, 21, 19, 0.78)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: VybeRadii.pill,
  },
  wearText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.canvas,
  },
  captionBlock: {
    paddingTop: VybeSpacing.xs,
    paddingHorizontal: 2,
  },
  categoryEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  name: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    lineHeight: 18,
    color: VybeColors.ink,
    marginBottom: 1,
  },
  meta: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.mutedStone,
    textTransform: 'capitalize',
  },
});

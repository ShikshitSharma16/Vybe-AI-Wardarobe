import { Image, ImageLoadEventData } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';

import {
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { Garment } from '@/types/vybe';
import { resolveGarmentCatalogueDisplay } from '@/utils/cataloguePresentation';
import { AppIcon } from './AppIcon';

type GarmentCardProps = {
  garment: Garment;
  imageFit?: 'contain' | 'cover';
  measuredAspectRatio?: number;
  onMeasureAspectRatio?: (garmentId: string, ratio: number) => void;
  onPress: () => void;
};

/**
 * Pinterest-style image-dominant pin tile.
 * Adapts container aspect ratio to the actual loaded image dimensions so
 * garments display naturally without distortion or boxed card clutter.
 */
export function GarmentCard({
  garment,
  imageFit = 'contain',
  measuredAspectRatio,
  onMeasureAspectRatio,
  onPress,
}: GarmentCardProps) {
  const wearCount = garment.wearCount ?? 0;
  const catalogue = resolveGarmentCatalogueDisplay(garment, false);
  const imageUri = catalogue.displayUri;
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [localRatio, setLocalRatio] = useState<number | null>(null);

  const modelFailed =
    catalogue.isModelWorn &&
    failedUri === catalogue.modelUri &&
    catalogue.originalUri.length > 0;
  const activeUri = modelFailed ? catalogue.originalUri : imageUri;
  const activeIsModel = catalogue.isModelWorn && !modelFailed;
  const imageError = activeUri.length > 0 && failedUri === activeUri;
  const showImage = activeUri.length > 0 && !imageError;

  const effectiveAspectRatio =
    localRatio ??
    measuredAspectRatio ??
    catalogue.framingSpec.aspectRatio;

  const handleImageLoad = (event: ImageLoadEventData) => {
    const w = event?.source?.width;
    const h = event?.source?.height;
    if (typeof w === 'number' && typeof h === 'number' && w > 0 && h > 0) {
      const clamped = Math.max(0.62, Math.min(1.35, w / h));
      setLocalRatio(clamped);
      onMeasureAspectRatio?.(garment._id, clamped);
    }
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.pin, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${garment.name}, ${garment.category}, ${garment.color}`}
    >
      <View style={[styles.imageWrap, { aspectRatio: effectiveAspectRatio }]}>
        {showImage ? (
          activeIsModel ? (
            <Image
              key={activeUri}
              source={{ uri: activeUri }}
              style={styles.garmentImage}
              contentFit="cover"
              contentPosition={catalogue.framingSpec.contentPosition}
              transition={VybeMotion.fast}
              cachePolicy="memory-disk"
              onLoad={handleImageLoad}
              onError={() => setFailedUri(activeUri)}
            />
          ) : (
            <Image
              key={activeUri}
              source={{ uri: activeUri }}
              style={styles.garmentImage}
              contentFit={imageFit}
              transition={VybeMotion.fast}
              cachePolicy="memory-disk"
              onLoad={handleImageLoad}
              onError={() => setFailedUri(activeUri)}
            />
          )
        ) : (
          <View style={styles.fallbackFrame}>
            <AppIcon
              name="hanger"
              size={22}
              color={VybeColors.mutedStone}
            />
            <Text style={styles.fallbackText}>IMAGE UNAVAILABLE</Text>
          </View>
        )}

        {catalogue.isPending ? (
          <View style={styles.pendingPill}>
            <Text style={styles.pendingPillText}>PREPARING</Text>
          </View>
        ) : null}

        {wearCount > 0 ? (
          <View style={styles.wearPill}>
            <Text style={styles.wearPillText}>{wearCount}×</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.captionBlock}>
        <Text style={styles.name} numberOfLines={1}>
          {garment.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {garment.category} · {garment.color}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pin: {
    width: '100%',
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  imageWrap: {
    width: '100%',
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.canvas,
    position: 'relative',
  },
  garmentImage: {
    width: '100%',
    height: '100%',
  },
  fallbackFrame: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.sm,
    backgroundColor: VybeColors.canvas,
  },
  fallbackText: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.mutedStone,
    textAlign: 'center',
  },
  pendingPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    zIndex: 2,
    backgroundColor: VybeColors.atelierOlive,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
  },
  pendingPillText: {
    ...VybeTypeScale.telemetry,
    fontSize: 8.5,
    color: VybeColors.white,
  },
  wearPill: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    zIndex: 2,
    backgroundColor: VybeAlpha.obsidianOverlay48,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: VybeRadii.pill,
  },
  wearPillText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.white,
  },
  captionBlock: {
    paddingTop: 5,
    paddingHorizontal: 2,
    gap: 1,
  },
  name: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 17,
    color: VybeColors.ink,
  },
  meta: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11,
    lineHeight: 14,
    color: VybeColors.mutedStone,
  },
});

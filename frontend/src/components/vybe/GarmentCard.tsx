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
import {
  formatGarmentDisplayName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';
import { getMaterialRipple } from '@/utils/androidMaterial';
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
  const displayName = formatGarmentDisplayName(garment);
  const catalogue = resolveGarmentCatalogueDisplay(garment, false);
  const imageUri = catalogue.displayUri;
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const modelFailed =
    catalogue.isModelWorn &&
    failedUri === catalogue.modelUri &&
    catalogue.originalUri.length > 0;
  const activeUri = modelFailed ? catalogue.originalUri : imageUri;
  const activeIsModel = catalogue.isModelWorn && !modelFailed;
  const imageError = activeUri.length > 0 && failedUri === activeUri;
  const showImage = activeUri.length > 0 && !imageError;

  const handleImageLoad = (_event: ImageLoadEventData) => {
    // Keep uniform catalogue card proportions (3:4) so every card in the grid matches.
    onMeasureAspectRatio?.(garment._id, 3 / 4);
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={onPress}
      android_ripple={getMaterialRipple('light')}
      accessibilityRole="button"
      accessibilityLabel={displayName}
    >
      <View style={styles.imageWrap}>
        {showImage ? (
          activeIsModel ? (
            <Image
              key={activeUri}
              source={{ uri: activeUri }}
              style={styles.garmentImage}
              contentFit={catalogue.isCutout ? 'contain' : 'cover'}
              contentPosition={catalogue.isCutout ? 'center' : catalogue.framingSpec.contentPosition}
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
            <Text style={styles.fallbackText}>No photo</Text>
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
          {displayName}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.white,
    padding: 6,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  imageWrap: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.xs,
    overflow: 'hidden',
    backgroundColor: VybeColors.canvas,
    padding: 6,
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
    height: 30,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  name: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 17,
    color: VybeColors.ink,
  },
});

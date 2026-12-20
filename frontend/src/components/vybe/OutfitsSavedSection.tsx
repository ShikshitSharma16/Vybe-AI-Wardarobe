import { ReactElement } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { VybeLayout, VybeSpacing } from '@/constants/vybe';
import { OutfitRecommendation, SavedOutfit } from '@/types/vybe';
import { getSavedOutfitKey, mapSavedOutfitToRecommendation } from '@/utils/shopping';
import { EmptyStateCard } from './EmptyStateCard';
import {
  OutfitRecommendationCard,
  OutfitWearFeedbackPayload,
} from './OutfitRecommendationCard';
import { OutfitCardSkeleton } from './SkeletonLoader';
import { StatusBanner } from './StatusBanner';

type OutfitsSavedSectionProps = {
  headerComponent: ReactElement;
  savedOutfits: SavedOutfit[];
  loading: boolean;
  error: string | null;
  busyKey: string | null;
  onRetry: () => void;
  onGenerateOutfits: () => void;
  onWearOutfit: (
    outfit: OutfitRecommendation,
    key: string,
    savedId: string,
    feedback?: OutfitWearFeedbackPayload
  ) => void;
  onRateOutfit: (
    outfit: OutfitRecommendation,
    payload: { rating: number; reasons: string[] },
    key: string,
    savedId: string
  ) => Promise<string>;
  onStyleCheck: (outfit: OutfitRecommendation) => void;
  onTryOn?: (outfit: OutfitRecommendation) => void;
  onDeleteSaved: (savedId: string) => void;
};

/**
 * Virtualized Saved Looks collection rendered via FlatList to scale smoothly
 * across larger curated wardrobes without redundant outer delete buttons.
 */
export function OutfitsSavedSection({
  headerComponent,
  savedOutfits,
  loading,
  error,
  busyKey,
  onRetry,
  onGenerateOutfits,
  onWearOutfit,
  onRateOutfit,
  onStyleCheck,
  onTryOn,
  onDeleteSaved,
}: OutfitsSavedSectionProps) {
  return (
    <FlatList
      data={savedOutfits}
      keyExtractor={(item) => item._id}
      showsVerticalScrollIndicator={false}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={5}
      removeClippedSubviews
      contentContainerStyle={styles.listContent}
      ListHeaderComponent={
        <View style={styles.headerWrap}>
          {headerComponent}
          <StatusBanner loading={false} error={error} onRetry={onRetry} />
        </View>
      }
      renderItem={({ item }) => {
        const asRec: OutfitRecommendation = mapSavedOutfitToRecommendation(item);
        const key = getSavedOutfitKey(item._id);
        return (
          <View style={styles.itemWrap}>
            <OutfitRecommendationCard
              outfit={asRec}
              busyAction={
                busyKey?.startsWith(key) ? busyKey.split('-').pop() : null
              }
              onWear={(wearFeedback) =>
                onWearOutfit(asRec, key, item._id, wearFeedback)
              }
              onRateSubmit={(payload) =>
                onRateOutfit(asRec, payload, key, item._id)
              }
              onStyleCheck={() => onStyleCheck(asRec)}
              onTryOn={onTryOn ? () => onTryOn(asRec) : undefined}
              onDeleteSaved={() => onDeleteSaved(item._id)}
            />
          </View>
        );
      }}
      ListEmptyComponent={
        loading ? (
          <View style={styles.itemWrap}>
            <OutfitCardSkeleton />
          </View>
        ) : !error ? (
          <View style={styles.itemWrap}>
            <EmptyStateCard
              icon="sparkles"
              title="No saved looks yet"
              description="Save looks from Generate or AI Stylist."
              actionLabel="Generate Outfits"
              onAction={onGenerateOutfits}
            />
          </View>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingBottom: VybeSpacing.xxl,
    width: '100%',
    maxWidth: VybeLayout.maxContentWidth,
    alignSelf: 'center',
  },
  headerWrap: {
    width: '100%',
  },
  itemWrap: {
    width: '100%',
  },
});

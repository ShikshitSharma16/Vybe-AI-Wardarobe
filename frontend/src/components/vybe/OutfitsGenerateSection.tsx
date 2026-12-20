import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  OCCASIONS,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { OutfitRecommendation } from '@/types/vybe';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
} from '@/utils/todaysPick';
import { AppIcon } from './AppIcon';
import { EmptyStateCard } from './EmptyStateCard';
import {
  OutfitRecommendationCard,
  OutfitWearFeedbackPayload,
} from './OutfitRecommendationCard';
import { OutfitCardSkeleton } from './SkeletonLoader';
import { StatusBanner } from './StatusBanner';

type OutfitsGenerateSectionProps = {
  selectedOccasion: string;
  selectedSeason: TodaySeasonOption;
  engineMode: string;
  recommendations: OutfitRecommendation[];
  loading: boolean;
  error: string | null;
  readinessMessage: string | null;
  busyKey: string | null;
  onSelectOccasion: (occasion: string) => void;
  onSelectSeason: (season: string) => void;
  onGenerate: () => void;
  onSaveOutfit: (outfit: OutfitRecommendation, key: string) => void;
  onWearOutfit: (
    outfit: OutfitRecommendation,
    key: string,
    feedback?: OutfitWearFeedbackPayload
  ) => void;
  onFeedbackOutfit: (
    outfit: OutfitRecommendation,
    action: 'accepted' | 'rejected',
    key: string
  ) => void;
  onRateOutfit: (
    outfit: OutfitRecommendation,
    payload: { rating: number; reasons: string[] },
    key: string
  ) => Promise<string>;
  onStyleCheck: (outfit: OutfitRecommendation) => void;
  onTryOn?: (outfit: OutfitRecommendation) => void;
};

/**
 * Editorial Lookbook discovery mode: compact inline occasion & season bar,
 * a dominant Featured Look hero, and curated outfit combinations below.
 */
export function OutfitsGenerateSection({
  selectedOccasion,
  selectedSeason,
  engineMode,
  recommendations,
  loading,
  error,
  readinessMessage,
  busyKey,
  onSelectOccasion,
  onSelectSeason,
  onGenerate,
  onSaveOutfit,
  onWearOutfit,
  onFeedbackOutfit,
  onRateOutfit,
  onStyleCheck,
  onTryOn,
}: OutfitsGenerateSectionProps) {
  const featuredOutfit = recommendations[0] || null;
  const discoveryOutfits = recommendations.slice(1);

  const renderCard = (
    outfit: OutfitRecommendation,
    index: number,
    isFeaturedHero = false
  ) => {
    const key = outfit.combinationKey || `rec-${index}`;
    const actionPrefix = busyKey?.startsWith(key)
      ? busyKey.split('-').pop()
      : null;
    return (
      <OutfitRecommendationCard
        key={key}
        outfit={outfit}
        index={index}
        isFeaturedHero={isFeaturedHero}
        busyAction={actionPrefix}
        onSave={() => onSaveOutfit(outfit, key)}
        onWear={(wearFeedback) => onWearOutfit(outfit, key, wearFeedback)}
        onFeedback={(action) => onFeedbackOutfit(outfit, action, key)}
        onRateSubmit={(payload) => onRateOutfit(outfit, payload, key)}
        onStyleCheck={() => onStyleCheck(outfit)}
        onTryOn={onTryOn ? () => onTryOn(outfit) : undefined}
      />
    );
  };

  return (
    <>
      {/* Compact Discovery Controls */}
      <View style={styles.controlsStrip}>
        <View style={styles.occasionRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
          >
            {OCCASIONS.map((occ) => {
              const active = selectedOccasion.toLowerCase() === occ.toLowerCase();
              return (
                <Pressable
                  key={occ}
                  onPress={() => onSelectOccasion(occ)}
                  style={({ pressed }) => [
                    styles.filterChip,
                    active && styles.filterChipActive,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {occ}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable
            onPress={onGenerate}
            disabled={loading}
            style={({ pressed }) => [
              styles.generateIconBtn,
              loading && styles.disabled,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Generate outfits"
          >
            <AppIcon
              name="sparkles"
              size={14}
              color={VybeColors.white}
              active
            />
            <Text style={styles.generateIconText}>
              {loading ? 'Styling...' : 'Refresh'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.seasonRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsScroll}
          >
            {TODAY_SEASONS.map((season) => {
              const active = selectedSeason === season;
              return (
                <Pressable
                  key={season}
                  onPress={() => onSelectSeason(season)}
                  style={[
                    styles.seasonChip,
                    active && styles.seasonChipActive,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.seasonChipText,
                      active && styles.seasonChipTextActive,
                    ]}
                  >
                    {season}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.engineLabel}>
            {engineMode === 'rule-based + personalized' ? 'PERSONALIZED' : 'RULES'}
          </Text>
        </View>

        {!loading &&
        selectedSeason !== 'All-Season' &&
        recommendations.length > 0 &&
        !recommendations.some((o) => hasExactSeasonMatch(o, selectedSeason)) ? (
          <Text style={styles.seasonFallbackNote}>
            Showing closest {selectedSeason} matches
          </Text>
        ) : null}
      </View>

      <StatusBanner loading={false} error={error} onRetry={onGenerate} />

      {loading && recommendations.length === 0 ? (
        <OutfitCardSkeleton />
      ) : !loading && !error && recommendations.length === 0 ? (
        <EmptyStateCard
          icon="hanger"
          title="Your lookbook is waiting"
          description={
            readinessMessage || 'Add at least 1 top and 1 bottom to generate looks.'
          }
          actionLabel="Add Clothing"
          onAction={() => router.push('/(tabs)/add')}
        />
      ) : (
        <View style={styles.lookbookFeed}>
          {featuredOutfit ? (
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionEyebrow}>FEATURED LOOK</Text>
                <Pressable
                  onPress={onGenerate}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Generate another look"
                >
                  <Text style={styles.sectionAction}>New Look →</Text>
                </Pressable>
              </View>
              {renderCard(featuredOutfit, 0, true)}
            </View>
          ) : null}

          {discoveryOutfits.length > 0 ? (
            <View style={styles.sectionWrap}>
              <Text style={styles.sectionEyebrow}>
                OUTFIT DISCOVERY · {discoveryOutfits.length}{' '}
                {discoveryOutfits.length === 1 ? 'COMBINATION' : 'COMBINATIONS'}
              </Text>
              {discoveryOutfits.map((outfit, idx) =>
                renderCard(outfit, idx + 1, false)
              )}
            </View>
          ) : null}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.6 },
  controlsStrip: {
    gap: VybeSpacing.xs + 2,
    paddingBottom: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  occasionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  chipsScroll: {
    flexDirection: 'row',
    gap: 6,
    paddingRight: 4,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  filterChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  filterChipTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.white,
  },
  generateIconBtn: {
    height: 32,
    paddingHorizontal: 11,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.charcoal,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  generateIconText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.white,
  },
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  seasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvas,
  },
  seasonChipActive: {
    backgroundColor: VybeColors.sageMist,
  },
  seasonChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.mutedStone,
  },
  seasonChipTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.atelierOlive,
  },
  engineLabel: {
    ...VybeTypeScale.telemetry,
    fontSize: 9,
    color: VybeColors.mutedStone,
  },
  seasonFallbackNote: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 11,
    color: VybeColors.mutedStone,
  },
  lookbookFeed: {
    gap: VybeSpacing.md,
  },
  sectionWrap: {
    gap: VybeSpacing.xs + 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionEyebrow: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    letterSpacing: 1.4,
    color: VybeColors.mutedStone,
  },
  sectionAction: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
});

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  FEEDBACK_REASONS,
  NEGATIVE_FEEDBACK_REASONS,
  POSITIVE_FEEDBACK_REASONS,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { OutfitRecommendation } from '@/types/vybe';
import {
  getShoppingItemLookupKey,
  resolveOutfitShoppingPresentation,
} from '@/utils/shopping';
import { AppIcon } from './AppIcon';
import { ChipSelector } from './ChipSelector';
import {
  ShoppingMissingItemRow,
  ShoppingProductLookupFn,
} from './ShoppingMissingItemRow';
import { ToastBanner } from './ToastBanner';

export type OutfitWearFeedbackPayload = {
  rating?: number | null;
  reasons?: string[];
};

type OutfitRecommendationCardProps = {
  outfit: OutfitRecommendation;
  index?: number;
  busyAction?: string | null;
  onSave?: () => void;
  onWear?: (feedback?: OutfitWearFeedbackPayload) => void;
  onFeedback?: (action: 'accepted' | 'rejected') => void;
  onRateSubmit?: (payload: {
    rating: number;
    reasons: string[];
  }) => Promise<string | void>;
  onStyleCheck?: () => void;
  onFindShoppingProducts?: ShoppingProductLookupFn;
};

const SLOT_LABELS: Record<string, string> = {
  top: 'Top',
  bottom: 'Bottom',
  outerwear: 'Layer',
  shoes: 'Shoes',
  traditional: 'Traditional',
  accessory: 'Accessory',
};

export function OutfitRecommendationCard({
  outfit,
  index,
  busyAction,
  onSave,
  onWear,
  onFeedback,
  onRateSubmit,
  onStyleCheck,
  onFindShoppingProducts,
}: OutfitRecommendationCardProps) {
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [ratingStatus, setRatingStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [failedGarmentUris, setFailedGarmentUris] = useState<
    Record<string, boolean>
  >({});

  const isPersonalized = outfit.source === 'personalized-engine';
  const safeMatchScore = Number.isFinite(outfit.score)
    ? Math.max(0, Math.min(100, Math.round(outfit.score)))
    : 0;

  const orderedReasons =
    selectedRating !== null && selectedRating <= 2
      ? [...NEGATIVE_FEEDBACK_REASONS, ...POSITIVE_FEEDBACK_REASONS]
      : [...FEEDBACK_REASONS];

  const toggleReason = (reason: string) => {
    setRatingStatus(null);
    setSelectedReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]
    );
  };

  const handleSubmitRating = async () => {
    if (!onRateSubmit || selectedRating === null) return;
    setRatingStatus(null);
    try {
      const msg = await onRateSubmit({
        rating: selectedRating,
        reasons: selectedReasons,
      });
      setRatingStatus({
        type: 'success',
        message: msg || `Saved ${selectedRating}/5 feedback.`,
      });
    } catch (err) {
      setRatingStatus({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to save rating.',
      });
    }
  };

  const garmentsList = outfit.items || [];
  const shoppingPresentation = resolveOutfitShoppingPresentation(outfit);
  const hasAuthoritativeMissingRows =
    (outfit.missingItems && outfit.missingItems.length > 0) ||
    shoppingPresentation.shouldRenderCta;

  return (
    <Animated.View
      entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
      style={styles.card}
    >
      {/* Editorial Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <View style={styles.eyebrowRow}>
            <Text style={styles.eyebrow}>
              {outfit.occasion.toUpperCase()} ·{' '}
              {isPersonalized ? 'PERSONALIZED' : 'RULE-BASED'}
            </Text>
          </View>
          <Text style={styles.title}>
            {index !== undefined ? `Look ${index + 1} · ` : ''}
            {outfit.title}
          </Text>
        </View>

        <View style={styles.scoreBadge}>
          <Text style={styles.scoreLabel}>MATCH</Text>
          <Text style={styles.scoreText}>{safeMatchScore}/100</Text>
        </View>
      </View>

      {/* Wardrobe Ensemble Composition */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.subLabel}>AVAILABLE IN YOUR WARDROBE</Text>
        <Text style={styles.pieceCountMeta}>
          {garmentsList.length} {garmentsList.length === 1 ? 'PIECE' : 'PIECES'}
        </Text>
      </View>

      {garmentsList.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.itemsRow}
        >
          {garmentsList.map((item) => {
            const garmentUri =
              typeof item.garment.imageUrl === 'string'
                ? item.garment.imageUrl.trim()
                : '';
            const trackKey = `${item.slot}-${item.garment._id}-${garmentUri}`;
            const showFallback =
              !garmentUri || Boolean(failedGarmentUris[trackKey]);
            const resolvedSlotLabel =
              ['outerwear', 'shoes', 'accessory'].includes(item.slot) &&
              item.garment.category &&
              !['accessories', 'accessory', 'shoes'].includes(
                item.garment.category.trim().toLowerCase()
              )
                ? item.garment.category
                : SLOT_LABELS[item.slot] || item.slot;

            return (
              <Pressable
                key={`${item.slot}-${item.garment._id}`}
                style={({ pressed }) => [
                  styles.pieceCard,
                  pressed && styles.pressed,
                ]}
                onPress={() => router.push(`/garment/${item.garment._id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${item.garment.name}, ${resolvedSlotLabel}`}
              >
                <View style={styles.pieceImageFrame}>
                  {showFallback ? (
                    <View style={styles.pieceImageFallback}>
                      <AppIcon
                        name="hanger"
                        size={22}
                        color={VybeColors.champagneBronze}
                      />
                    </View>
                  ) : (
                    <Image
                      source={{ uri: garmentUri }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={180}
                      cachePolicy="memory-disk"
                      onError={() =>
                        setFailedGarmentUris((prev) => ({
                          ...prev,
                          [trackKey]: true,
                        }))
                      }
                    />
                  )}
                  <View style={styles.slotChip}>
                    <Text style={styles.slotChipText} numberOfLines={1}>
                      {resolvedSlotLabel.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <Text style={styles.pieceName} numberOfLines={1}>
                  {item.garment.name}
                </Text>
                <Text style={styles.pieceColor} numberOfLines={1}>
                  {item.garment.color}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : (
        <View style={styles.emptyPiecesBox}>
          <Text style={styles.emptyPiecesText}>
            No wardrobe garments linked to this look entry.
          </Text>
        </View>
      )}

      {/* Styling Rationale & Fallback Honesty */}
      {outfit.explanation || outfit.rejectedFallback ? (
        <View style={styles.explanationBox}>
          <Text style={styles.explanationTitle}>WHY THIS WORKS</Text>
          {outfit.rejectedFallback ? (
            <Text style={styles.fallbackNotice}>
              All available options for this request were previously marked not for me — showing your best available fallback.
            </Text>
          ) : null}
          {outfit.explanation ? (
            <Text style={styles.explanationText}>{outfit.explanation}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Weather Layering, Owned Accessories & Missing Protection */}
      {outfit.weatherGuidance ? (
        <View style={styles.weatherBox}>
          <Text style={styles.explanationTitle}>WEATHER LAYERS &amp; ACCESSORIES</Text>
          <Text style={styles.explanationText}>
            {outfit.weatherGuidance.layeringGuidance}
            {outfit.weatherGuidance.hourlyComfortNote
              ? ` ${outfit.weatherGuidance.hourlyComfortNote}`
              : ''}
          </Text>

          {outfit.weatherGuidance.ownedAdditions.length > 0 ? (
            <View style={styles.weatherListBlock}>
              <Text style={styles.weatherSubLabel}>IN YOUR WARDROBE</Text>
              {outfit.weatherGuidance.ownedAdditions.map((item) => (
                <Text key={item.key} style={styles.weatherOwnedText}>
                  • {item.garment?.name || item.label} ({item.importance}) — {item.reason}
                </Text>
              ))}
            </View>
          ) : null}

          {outfit.weatherGuidance.missingEssentials.length > 0 ? (
            <View style={styles.weatherListBlock}>
              <Text style={styles.weatherSubLabel}>MISSING ESSENTIALS</Text>
              {outfit.weatherGuidance.missingEssentials.map((item) => (
                <Text key={item.label} style={styles.weatherEssentialText}>
                  • {item.label} — {item.reason}
                </Text>
              ))}
              <Text style={styles.weatherOptionalText}>
                Tap &quot;Tap to Find Products&quot; in the shopping section below to browse options.
              </Text>
            </View>
          ) : null}

          {outfit.weatherGuidance.missingOptional.length > 0 ? (
            <View style={styles.weatherListBlock}>
              <Text style={styles.weatherSubLabel}>OPTIONAL ADDITIONS</Text>
              {outfit.weatherGuidance.missingOptional.map((item) => (
                <Text key={item.label} style={styles.weatherOptionalText}>
                  • {item.label} — {item.reason}
                </Text>
              ))}
              <Text style={styles.weatherOptionalText}>
                Tap &quot;Tap to Find Products&quot; below to browse optional additions.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Completing Pieces & Shopping Guidance */}
      {hasAuthoritativeMissingRows ? (
        <View style={styles.missingBox}>
          <Text style={styles.subLabel}>
            SUGGESTED MISSING ITEMS &amp; SHOPPING
          </Text>
          {shoppingPresentation.displayMissingItems.map((missing, idx) => (
            <ShoppingMissingItemRow
              key={getShoppingItemLookupKey({
                outfitKey: outfit.combinationKey || outfit.title,
                slot: missing.slot,
                label: missing.label,
                occasion: outfit.occasion,
                index: idx,
              })}
              missing={missing}
              occasion={outfit.occasion}
              outfitKey={outfit.combinationKey || outfit.title}
              outfitItems={garmentsList}
              showDivider={idx > 0}
              onLookupProducts={onFindShoppingProducts}
            />
          ))}
        </View>
      ) : (
        <View style={styles.completeShoppingNote}>
          <Text style={styles.completeShoppingTitle}>
            {shoppingPresentation.effectiveStatus === 'covered'
              ? shoppingPresentation.emptyHeadline || 'NO ADDITIONAL PURCHASE NEEDED'
              : shoppingPresentation.emptyHeadline || 'CORE OUTFIT COVERED'}
          </Text>
          <Text style={styles.completeShoppingText}>
            {shoppingPresentation.effectiveStatus === 'covered'
              ? shoppingPresentation.emptyMessage ||
                'Your wardrobe already covers the pieces needed for this outfit and current conditions.'
              : shoppingPresentation.emptyMessage}
          </Text>
        </View>
      )}

      {/* Primary Editorial Actions */}
      {onWear || onSave ? (
        <View style={styles.actionsRow}>
          {onWear ? (
            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                busyAction === 'wear' && styles.disabled,
                pressed && !busyAction && styles.pressed,
              ]}
              onPress={() =>
                onWear(
                  selectedRating !== null || selectedReasons.length > 0
                    ? {
                        rating: selectedRating,
                        reasons: selectedReasons,
                      }
                    : undefined
                )
              }
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel="Mark outfit as worn"
            >
              {busyAction === 'wear' ? (
                <ActivityIndicator color={VybeColors.white} size="small" />
              ) : (
                <View style={styles.btnContentRow}>
                  <AppIcon
                    name="checkmark.circle"
                    size={16}
                    color={VybeColors.white}
                  />
                  <Text style={styles.primaryBtnText}>Mark as Worn</Text>
                </View>
              )}
            </Pressable>
          ) : null}

          {onSave ? (
            <Pressable
              style={({ pressed }) => [
                styles.secondaryBtn,
                busyAction === 'save' && styles.disabled,
                pressed && !busyAction && styles.pressed,
              ]}
              onPress={onSave}
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel="Save look to collection"
            >
              {busyAction === 'save' ? (
                <ActivityIndicator
                  color={VybeColors.obsidian}
                  size="small"
                />
              ) : (
                <Text style={styles.secondaryBtnText}>Save Look</Text>
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Feedback & Visual Style Check Row */}
      {onFeedback || onStyleCheck ? (
        <View style={styles.feedbackRow}>
          {onFeedback ? (
            <View style={styles.feedbackLeftGroup}>
              <Pressable
                style={({ pressed }) => [
                  styles.feedbackPill,
                  pressed && styles.pressed,
                ]}
                onPress={() => onFeedback('accepted')}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel="Like outfit"
              >
                <AppIcon
                  name="thumb_up"
                  size={14}
                  color={VybeColors.atelierOlive}
                />
                <Text style={styles.feedbackText}>Like</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.feedbackPill,
                  pressed && styles.pressed,
                ]}
                onPress={() => onFeedback('rejected')}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel="Mark outfit not for me"
              >
                <AppIcon
                  name="thumb_down"
                  size={14}
                  color={VybeColors.mutedStone}
                />
                <Text style={styles.feedbackText}>Not for me</Text>
              </Pressable>
            </View>
          ) : null}

          {onStyleCheck ? (
            <Pressable
              style={({ pressed }) => [
                styles.styleCheckPill,
                pressed && styles.pressed,
              ]}
              onPress={onStyleCheck}
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel="Run Style Check on this outfit"
            >
              <AppIcon
                name="sparkles"
                size={14}
                color={VybeColors.champagneBronze}
              />
              <Text style={styles.styleCheckText}>Style Check</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Granular Star & Reason Rating */}
      {onRateSubmit ? (
        <View style={styles.ratingBox}>
          <View style={styles.starHeader}>
            <Text style={styles.starLabel}>RATE THIS LOOK</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => {
                const active = selectedRating !== null && star <= selectedRating;
                return (
                  <Pressable
                    key={star}
                    hitSlop={4}
                    style={[styles.starBtn, active && styles.starBtnActive]}
                    onPress={() => {
                      setRatingStatus(null);
                      setSelectedRating(star);
                    }}
                    disabled={Boolean(busyAction)}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${star} out of 5`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.starGlyph,
                        active && styles.starGlyphActive,
                      ]}
                    >
                      {active ? '★' : '☆'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {selectedRating !== null ? (
              <Text style={styles.starValue}>{selectedRating}/5</Text>
            ) : null}
          </View>

          {selectedRating !== null ? (
            <View style={styles.reasonsPanel}>
              <Text style={styles.reasonsHint}>
                Optional reasons (or save star rating directly):
              </Text>
              <ChipSelector
                options={orderedReasons}
                selected={selectedReasons}
                onSelect={toggleReason}
              />
              <View style={styles.ratingActionRow}>
                <Pressable
                  style={[
                    styles.submitRatingBtn,
                    busyAction === 'rate' && styles.disabled,
                  ]}
                  onPress={() => void handleSubmitRating()}
                  disabled={Boolean(busyAction)}
                  accessibilityRole="button"
                  accessibilityLabel="Save star rating and feedback"
                >
                  {busyAction === 'rate' ? (
                    <ActivityIndicator color={VybeColors.white} size="small" />
                  ) : (
                    <Text style={styles.submitRatingText}>Save Feedback</Text>
                  )}
                </Pressable>
                <Pressable
                  style={styles.clearRatingBtn}
                  onPress={() => {
                    setSelectedRating(null);
                    setSelectedReasons([]);
                    setRatingStatus(null);
                  }}
                  disabled={Boolean(busyAction)}
                  accessibilityRole="button"
                  accessibilityLabel="Clear rating"
                >
                  <Text style={styles.clearRatingText}>Clear</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {ratingStatus ? (
            <ToastBanner
              variant={ratingStatus.type === 'success' ? 'success' : 'error'}
              message={ratingStatus.message}
              onDismiss={() => setRatingStatus(null)}
              style={styles.ratingToast}
            />
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md + 2,
    marginBottom: VybeSpacing.lg,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    ...VybeElevation.subtleCard,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  headerCopy: {
    flex: 1,
  },
  eyebrowRow: {
    marginBottom: 4,
  },
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.atelierOlive,
    letterSpacing: 1.4,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  scoreBadge: {
    backgroundColor: VybeColors.obsidian,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 3,
    borderRadius: VybeRadii.sm,
    alignItems: 'flex-end',
  },
  scoreLabel: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 8.5,
    letterSpacing: 1.1,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  scoreText: {
    ...VybeTypeScale.telemetry,
    color: VybeColors.champagneSoft,
    marginTop: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.xs,
  },
  subLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.mutedStone,
  },
  pieceCountMeta: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9.5,
    letterSpacing: 1,
    color: VybeColors.mutedStone,
  },
  itemsRow: {
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.xxs,
  },
  pieceCard: {
    width: 118,
  },
  pieceImageFrame: {
    width: 118,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    position: 'relative',
    marginBottom: 6,
  },
  pieceImageFallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotChip: {
    position: 'absolute',
    top: 7,
    left: 7,
    maxWidth: '88%',
    backgroundColor: 'rgba(20, 21, 19, 0.78)',
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  slotChipText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 8.5,
    letterSpacing: 0.9,
    color: VybeColors.white,
  },
  pieceName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    lineHeight: 16,
    color: VybeColors.ink,
  },
  pieceColor: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
    textTransform: 'capitalize',
    marginTop: 1,
  },
  emptyPiecesBox: {
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  emptyPiecesText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.mutedStone,
  },
  explanationBox: {
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm + 2,
    marginTop: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  explanationTitle: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: 4,
  },
  explanationText: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 20,
    color: VybeColors.slateInk,
  },
  fallbackNotice: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.warning,
    marginBottom: 4,
  },
  weatherBox: {
    backgroundColor: VybeColors.sageMist,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm + 2,
    marginTop: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  weatherListBlock: {
    marginTop: VybeSpacing.xs,
  },
  weatherSubLabel: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.7,
    color: VybeColors.atelierOlive,
    marginBottom: 2,
  },
  weatherOwnedText: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.success,
  },
  weatherEssentialText: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.warning,
  },
  weatherOptionalText: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
  },
  missingBox: {
    marginTop: VybeSpacing.md,
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm + 2,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  completeShoppingNote: {
    marginTop: VybeSpacing.md,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm + 2,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  completeShoppingTitle: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
    marginBottom: 3,
  },
  completeShoppingText: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.md,
  },
  primaryBtn: {
    flex: 1.2,
    minHeight: 46,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.md,
  },
  btnContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  primaryBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13,
    color: VybeColors.white,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 46,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.md,
  },
  secondaryBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13,
    color: VybeColors.obsidian,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  feedbackLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  feedbackPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  feedbackText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
  styleCheckPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: VybeSpacing.sm + 2,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.champagneSoft,
    borderWidth: 1,
    borderColor: 'rgba(154, 123, 79, 0.35)',
  },
  styleCheckText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  ratingBox: {
    marginTop: VybeSpacing.md,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  starHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  starLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starBtn: {
    width: 38,
    height: 38,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starBtnActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  starGlyph: {
    fontSize: 15,
    color: VybeColors.mutedStone,
  },
  starGlyphActive: {
    color: VybeColors.champagneSoft,
  },
  starValue: {
    ...VybeTypeScale.telemetry,
    color: VybeColors.atelierOlive,
  },
  reasonsPanel: {
    marginTop: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  reasonsHint: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  ratingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.xxs,
  },
  submitRatingBtn: {
    minHeight: 38,
    backgroundColor: VybeColors.atelierOlive,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  submitRatingText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.white,
  },
  clearRatingBtn: {
    minHeight: 38,
    paddingHorizontal: VybeSpacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearRatingText: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
  },
  ratingToast: {
    marginTop: VybeSpacing.xs,
  },
});

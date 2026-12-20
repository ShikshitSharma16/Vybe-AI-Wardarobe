import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  FEEDBACK_REASONS,
  GARMENT_COLOR_SWATCHES,
  NEGATIVE_FEEDBACK_REASONS,
  POSITIVE_FEEDBACK_REASONS,
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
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
import { VybeButton } from './VybeButton';

export type OutfitWearFeedbackPayload = {
  rating?: number | null;
  reasons?: string[];
};

type OutfitRecommendationCardProps = {
  outfit: OutfitRecommendation;
  index?: number;
  isFeaturedHero?: boolean;
  busyAction?: string | null;
  onSave?: () => void;
  onWear?: (feedback?: OutfitWearFeedbackPayload) => void;
  onFeedback?: (action: 'accepted' | 'rejected') => void;
  onRateSubmit?: (payload: {
    rating: number;
    reasons: string[];
  }) => Promise<string | void>;
  onStyleCheck?: () => void;
  onTryOn?: () => void;
  onDeleteSaved?: () => void;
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

function formatCompactWeatherChip(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const tempMatch = raw.match(/(-?\d+(?:\.\d+)?)\s*°\s*C/i);
  const cityPart = raw.includes(':') ? raw.split(':')[0].split(',')[0].trim() : '';
  if (tempMatch) {
    const tempStr = `${Math.round(Number(tempMatch[1]))}°C`;
    return cityPart && cityPart.length <= 14 ? `${cityPart} · ${tempStr}` : tempStr;
  }
  return raw.length > 22 ? `${raw.slice(0, 20).trim()}…` : raw;
}

export function OutfitRecommendationCard({
  outfit,
  index,
  isFeaturedHero = false,
  busyAction,
  onSave,
  onWear,
  onFeedback,
  onRateSubmit,
  onStyleCheck,
  onTryOn,
  onDeleteSaved,
  onFindShoppingProducts,
}: OutfitRecommendationCardProps) {
  const [ratingExpanded, setRatingExpanded] = useState(false);
  const [stylistNotesOpen, setStylistNotesOpen] = useState(false);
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

  const compactWeatherChip = formatCompactWeatherChip(
    outfit.weatherGuidance?.summaryText
  ) ||
    (outfit.weatherGuidance?.conditionTags?.length
      ? outfit.weatherGuidance.conditionTags.slice(0, 2).join(' · ')
      : null);
  const coveredAccessibilityHint =
    shoppingPresentation.effectiveStatus === 'covered'
      ? shoppingPresentation.emptyMessage ||
        'Your wardrobe already covers the pieces needed for this outfit and current conditions.'
      : shoppingPresentation.emptyMessage || undefined;

  const leadItem = garmentsList[0] || null;
  const secondaryItems = garmentsList.slice(1, 3);
  const extraGarmentCount = Math.max(0, garmentsList.length - 3);

  const renderGarmentTile = (
    item: (typeof garmentsList)[number],
    frameStyle: object,
    badgeLabel?: string
  ) => {
    const garmentUri =
      typeof item.garment.imageUrl === 'string'
        ? item.garment.imageUrl.trim()
        : '';
    const trackKey = `${item.slot}-${item.garment._id}-${garmentUri}`;
    const showFallback = !garmentUri || Boolean(failedGarmentUris[trackKey]);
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
        style={({ pressed }) => [frameStyle, pressed && styles.pressed]}
        onPress={() => router.push(`/garment/${item.garment._id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Inspect ${item.garment.name}, ${resolvedSlotLabel}`}
      >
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
            style={styles.pieceImage}
            contentFit="contain"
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
        {badgeLabel ? (
          <View style={styles.extraCountPill}>
            <Text style={styles.extraCountText}>{badgeLabel}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <Animated.View
      entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)}
      style={[styles.card, isFeaturedHero && styles.heroCard]}
    >
      {/* Editorial Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>
            {isFeaturedHero ? 'FEATURED · ' : ''}
            {(outfit.occasion || 'Casual').toUpperCase()} ·{' '}
            {isPersonalized ? 'PERSONALIZED' : 'RULE-BASED'}
          </Text>
          <Text style={styles.title} numberOfLines={2}>
            {index !== undefined ? `Look ${index + 1} · ` : ''}
            {outfit.title}
          </Text>
        </View>

        <View style={styles.scoreBadge}>
          <Text style={styles.scoreLabel}>MATCH</Text>
          <Text style={styles.scoreText}>{safeMatchScore}%</Text>
        </View>
      </View>

      {/* Editorial Outfit Collage + Linked Piece Index */}
      {leadItem ? (
        <>
          <View style={styles.collageRow}>
            {renderGarmentTile(
              leadItem,
              secondaryItems.length > 0
                ? styles.collageLeadFrame
                : styles.collageSoloFrame
            )}
            {secondaryItems.length > 0 ? (
              <View style={styles.collageSideCol}>
                {secondaryItems.map((item, idx) =>
                  renderGarmentTile(
                    item,
                    styles.collageSideFrame,
                    idx === 1 && extraGarmentCount > 0
                      ? `+${extraGarmentCount}`
                      : undefined
                  )
                )}
              </View>
            ) : null}
          </View>

          <View style={styles.pieceLedgerRow}>
            {garmentsList.map((item) => {
              const swatch = GARMENT_COLOR_SWATCHES[item.garment.color] || null;
              return (
                <Pressable
                  key={`legend-${item.slot}-${item.garment._id}`}
                  style={({ pressed }) => [
                    styles.pieceLedgerChip,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => router.push(`/garment/${item.garment._id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${item.garment.name}`}
                >
                  {swatch ? (
                    <View
                      style={[styles.colorDot, { backgroundColor: swatch }]}
                    />
                  ) : null}
                  <Text style={styles.pieceLedgerName} numberOfLines={1}>
                    {item.garment.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.emptyPiecesBox}>
          <Text style={styles.emptyPiecesText}>No garments linked</Text>
        </View>
      )}

      {/* Compact Climate Suitability Bar & Layer Ledger (Zero Flexbox Collapse) */}
      {outfit.rejectedFallback || outfit.weatherGuidance ? (
        <View style={styles.visualClimateBox}>
          {outfit.rejectedFallback ? (
            <View style={styles.fallbackBadgeRow}>
              <AppIcon name="info" size={13} color={VybeColors.warning} />
              <Text style={styles.fallbackBadgeText}>FALLBACK PICK</Text>
            </View>
          ) : null}

          {outfit.weatherGuidance ? (
            <View style={styles.weatherBox}>
              <View style={styles.weatherHeaderRow}>
                <View style={styles.weatherTitleRow}>
                  <AppIcon
                    name="cloud"
                    size={14}
                    color={VybeColors.atelierOlive}
                    active
                  />
                  <Text style={styles.explanationTitle} numberOfLines={1}>
                    WEATHER LAYERS &amp; ACCESSORIES
                  </Text>
                </View>
                {compactWeatherChip ? (
                  <View style={styles.weatherTempPill}>
                    <Text style={styles.weatherTempText} numberOfLines={1}>
                      {compactWeatherChip}
                    </Text>
                  </View>
                ) : null}
              </View>

              {outfit.weatherGuidance.ownedAdditions.length > 0 ? (
                <View style={styles.weatherLedgerRow}>
                  <AppIcon
                    name="checkmark.circle"
                    size={12}
                    color={VybeColors.success}
                  />
                  <Text style={styles.weatherSubLabel}>IN YOUR WARDROBE</Text>
                  <Text style={styles.weatherLedgerValue} numberOfLines={1}>
                    {outfit.weatherGuidance.ownedAdditions
                      .map((item) => item.garment?.name || item.label)
                      .join(' · ')}
                  </Text>
                </View>
              ) : null}

              {outfit.weatherGuidance.missingEssentials.length > 0 ? (
                <View style={styles.weatherLedgerRow}>
                  <View style={styles.essentialDot} />
                  <Text style={styles.weatherSubLabel}>MISSING ESSENTIALS</Text>
                  <Text style={styles.weatherEssentialValue} numberOfLines={2}>
                    {outfit.weatherGuidance.missingEssentials
                      .map((item) => item.label)
                      .join(' · ')}
                  </Text>
                </View>
              ) : null}

              {outfit.weatherGuidance.missingOptional.length > 0 ? (
                <View style={styles.weatherLedgerRow}>
                  <Text style={styles.optionalPlus}>+</Text>
                  <Text style={styles.weatherSubLabel}>OPTIONAL ADDITIONS</Text>
                  <Text style={styles.weatherLedgerValue} numberOfLines={1}>
                    {outfit.weatherGuidance.missingOptional
                      .map((item) => item.label)
                      .join(' · ')}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Progressive Disclosure: Fabric, Accessories & Fragrance Stylist Notes */}
      {outfit.fabricGuidance || outfit.accessoryGuidance || outfit.fragranceGuidance ? (
        <View style={styles.stylistNotesContainer}>
          <Pressable
            onPress={() => setStylistNotesOpen((prev) => !prev)}
            style={({ pressed }) => [
              styles.stylistToggleBtn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Toggle fabric, accessory, and fragrance styling notes"
          >
            <AppIcon
              name="sparkles"
              size={13}
              color={VybeColors.atelierOlive}
              active
            />
            <Text style={styles.stylistToggleText}>
              Fabric · Accessories · Fragrance
            </Text>
            <AppIcon
              name={stylistNotesOpen ? 'chevron_up' : 'chevron_down'}
              size={14}
              color={VybeColors.slateInk}
            />
          </Pressable>

          {stylistNotesOpen ? (
            <View style={styles.stylistDetailsCard}>
              {outfit.fabricGuidance ? (
                <View style={styles.stylistDetailRow}>
                  <Text style={styles.stylistDetailLabel}>FABRIC</Text>
                  <Text style={styles.stylistDetailText}>
                    {outfit.fabricGuidance.summary}
                  </Text>
                  {outfit.fabricGuidance.garmentFabrics &&
                  outfit.fabricGuidance.garmentFabrics.length > 0 ? (
                    <View style={styles.fabricStatusList}>
                      {outfit.fabricGuidance.garmentFabrics.map((gf, gIdx) => {
                        const statusText =
                          gf.statusLabel ||
                          (gf.source === 'confirmed'
                            ? 'Confirmed'
                            : gf.source === 'hint'
                              ? 'Estimated'
                              : 'Not specified');
                        const needsEdit = gf.source !== 'confirmed' && Boolean(gf.garmentId);
                        return (
                          <Pressable
                            key={`${gf.garmentId || gf.name}-${gIdx}`}
                            disabled={!needsEdit}
                            onPress={() => {
                              if (gf.garmentId) {
                                router.push(`/garment/${gf.garmentId}`);
                              }
                            }}
                            style={styles.fabricStatusRow}
                            accessibilityRole={needsEdit ? 'button' : 'text'}
                            accessibilityLabel={`${gf.name}: ${gf.fabric} (${statusText})`}
                          >
                            <Text style={styles.fabricGarmentName} numberOfLines={1}>
                              {gf.name}: {gf.fabric}
                            </Text>
                            <Text
                              style={
                                gf.source === 'confirmed'
                                  ? styles.fabricBadgeConfirmed
                                  : styles.fabricBadgePending
                              }
                            >
                              {statusText}
                              {needsEdit ? ' · Edit ›' : ''}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {outfit.accessoryGuidance &&
              outfit.accessoryGuidance.items.length > 0 ? (
                <View style={styles.stylistDetailRow}>
                  <Text style={styles.stylistDetailLabel}>ACCESSORIES</Text>
                  {outfit.accessoryGuidance.items
                    .filter((a) => a.owned)
                    .map((a, idx) => (
                      <Text
                        key={`owned-acc-${a.kind}-${idx}`}
                        style={styles.stylistOwnedRow}
                      >
                        ✓ Owned · {a.garment?.name || a.label}
                      </Text>
                    ))}
                  {outfit.accessoryGuidance.items
                    .filter((a) => !a.owned)
                    .map((a, idx) => (
                      <ShoppingMissingItemRow
                        key={`missing-acc-${a.kind}-${idx}`}
                        missing={{
                          slot: a.slot || 'accessory',
                          label: a.label,
                          reason: a.reason,
                          priority: 'low',
                          importance: 'optional',
                          requirementType: 'styling_improvement',
                          searchQuery: a.searchQuery || a.label,
                        }}
                        occasion={outfit.occasion}
                        outfitKey={`${outfit.combinationKey || outfit.title}::acc-${a.kind}`}
                        outfitItems={garmentsList}
                        showDivider={idx > 0}
                        onLookupProducts={onFindShoppingProducts}
                      />
                    ))}
                </View>
              ) : null}

              {outfit.fragranceGuidance ? (
                <View style={styles.stylistDetailRow}>
                  <Text style={styles.stylistDetailLabel}>FRAGRANCE</Text>
                  <Text style={styles.stylistDetailText}>
                    {outfit.fragranceGuidance.scentFamily} (
                    {outfit.fragranceGuidance.intensity}) ·{' '}
                    {outfit.fragranceGuidance.notes.join(', ')}
                  </Text>
                  {outfit.fragranceGuidance.ownedMatch ? (
                    <Text style={styles.stylistOwnedRow}>
                      ✓ Owned · {outfit.fragranceGuidance.ownedMatch}
                    </Text>
                  ) : (
                    <ShoppingMissingItemRow
                      missing={{
                        slot: 'fragrance',
                        label: outfit.fragranceGuidance.scentFamily,
                        reason: outfit.fragranceGuidance.reason,
                        priority: 'low',
                        importance: 'optional',
                        requirementType: 'styling_improvement',
                        searchQuery:
                          outfit.fragranceGuidance.searchQuery ||
                          `${outfit.fragranceGuidance.scentFamily} eau de parfum`,
                      }}
                      occasion={outfit.occasion}
                      outfitKey={`${outfit.combinationKey || outfit.title}::fragrance`}
                      outfitItems={garmentsList}
                      showDivider={false}
                      onLookupProducts={onFindShoppingProducts}
                    />
                  )}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Completing Pieces & Authoritative Purchase Discovery */}
      {hasAuthoritativeMissingRows ? (
        <View style={styles.missingBox}>
          <View style={styles.missingHeaderRow}>
            <Text style={styles.subLabel}>
              SUGGESTED MISSING ITEMS &amp; SHOPPING
            </Text>
            <View style={styles.missingCountBadge}>
              <Text style={styles.missingCountText}>
                {shoppingPresentation.displayMissingItems.length}
              </Text>
            </View>
          </View>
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
        <View
          style={styles.completeShoppingStrip}
          accessible
          accessibilityLabel={
            shoppingPresentation.effectiveStatus === 'covered'
              ? shoppingPresentation.emptyHeadline ||
                'NO ADDITIONAL PURCHASE NEEDED'
              : shoppingPresentation.emptyHeadline || 'CORE OUTFIT COVERED'
          }
          accessibilityHint={coveredAccessibilityHint}
        >
          <View style={styles.completeStripRow}>
            <AppIcon
              name={
                shoppingPresentation.effectiveStatus === 'covered'
                  ? 'checkmark.circle'
                  : 'info'
              }
              size={15}
              color={VybeColors.atelierOlive}
              active
            />
            <Text style={styles.completeShoppingTitle} numberOfLines={1}>
              {shoppingPresentation.effectiveStatus === 'covered'
                ? shoppingPresentation.emptyHeadline ||
                  'NO ADDITIONAL PURCHASE NEEDED'
                : shoppingPresentation.emptyHeadline || 'CORE OUTFIT COVERED'}
            </Text>
          </View>
        </View>
      )}

      {/* Primary Editorial Actions (Standardized VybeButton) */}
      {onWear || onSave ? (
        <View style={styles.actionsRow}>
          {onWear ? (
            <VybeButton
              label="Mark as Worn"
              loadingLabel="Logging..."
              icon="checkmark.circle"
              variant="primary"
              size="compact"
              loading={busyAction === 'wear'}
              disabled={Boolean(busyAction)}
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
              accessibilityLabel="Mark outfit as worn"
              style={styles.wearFlex}
            />
          ) : null}

          {onSave ? (
            <VybeButton
              label="Save Look"
              loadingLabel="Saving..."
              variant="secondary"
              size="compact"
              loading={busyAction === 'save'}
              disabled={Boolean(busyAction)}
              onPress={onSave}
              accessibilityLabel="Save look to collection"
              style={styles.saveFlex}
            />
          ) : null}
        </View>
      ) : null}

      {/* Secondary Quick Actions & Progressive Rating Drawer */}
      {onFeedback || onStyleCheck || onTryOn || onRateSubmit || onDeleteSaved ? (
        <View style={styles.secondaryToolbar}>
          {onTryOn ? (
            <Pressable
              style={({ pressed }) => [
                styles.tryOnPill,
                pressed && styles.pressed,
              ]}
              onPress={onTryOn}
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel={`Try on ${outfit.title} in Virtual Try-On Studio`}
            >
              <AppIcon
                name="person"
                size={14}
                color={VybeColors.softGold}
                active
              />
              <Text style={styles.tryOnPillText}>Try On</Text>
            </Pressable>
          ) : null}

          {onFeedback ? (
            <>
              <Pressable
                style={({ pressed }) => [
                  styles.utilityPill,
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
                <Text style={styles.utilityPillText}>Like</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.utilityPill,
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
                <Text style={styles.utilityPillText}>Skip</Text>
              </Pressable>
            </>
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

          {onRateSubmit ? (
            <Pressable
              style={({ pressed }) => [
                styles.utilityPill,
                ratingExpanded && styles.utilityPillActive,
                pressed && styles.pressed,
              ]}
              onPress={() => setRatingExpanded((prev) => !prev)}
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel={
                ratingExpanded ? 'Hide rating controls' : 'Rate this look'
              }
              accessibilityState={{ expanded: ratingExpanded }}
            >
              <Text
                style={[
                  styles.utilityPillText,
                  ratingExpanded && styles.utilityPillTextActive,
                ]}
              >
                {selectedRating ? `Rated ${selectedRating}/5` : 'Rate ☆'}
              </Text>
            </Pressable>
          ) : null}

          {onDeleteSaved ? (
            <Pressable
              style={({ pressed }) => [
                styles.removeIconPill,
                pressed && styles.pressed,
              ]}
              onPress={onDeleteSaved}
              disabled={Boolean(busyAction)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${outfit.title} from Saved Looks`}
            >
              <AppIcon name="trash" size={14} color={VybeColors.error} />
              <Text style={styles.removePillText}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Expandable Star Rating & Reasons Drawer */}
      {onRateSubmit && (ratingExpanded || ratingStatus) ? (
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          style={styles.ratingBox}
        >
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
                <VybeButton
                  label="Save Feedback"
                  loadingLabel="Saving..."
                  variant="olive"
                  size="compact"
                  loading={busyAction === 'rate'}
                  disabled={Boolean(busyAction)}
                  onPress={() => void handleSubmitRating()}
                  accessibilityLabel="Save star rating and feedback"
                />
                <VybeButton
                  label="Clear"
                  variant="ghost"
                  size="compact"
                  disabled={Boolean(busyAction)}
                  onPress={() => {
                    setSelectedRating(null);
                    setSelectedReasons([]);
                    setRatingStatus(null);
                  }}
                  accessibilityLabel="Clear rating"
                />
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
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    padding: VybeSpacing.md,
    marginBottom: VybeSpacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  heroCard: {
    borderColor: VybeColors.warmTaupe,
    padding: VybeSpacing.md + 2,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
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
  eyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.atelierOlive,
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  scoreBadge: {
    backgroundColor: VybeColors.atelierOlive,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 3,
    borderRadius: VybeRadii.xs,
    alignItems: 'flex-end',
  },
  scoreLabel: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 8.5,
    letterSpacing: 1.1,
    color: VybeAlpha.whiteMuted86,
  },
  scoreText: {
    ...VybeTypeScale.telemetry,
    color: VybeColors.white,
    marginTop: 1,
  },
  subLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.mutedStone,
  },
  collageRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
  },
  collageLeadFrame: {
    flex: 1.35,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.xs,
    overflow: 'hidden',
    backgroundColor: VybeColors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 4,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collageSoloFrame: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 8,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collageSideCol: {
    flex: 1,
    gap: VybeSpacing.xs,
  },
  collageSideFrame: {
    flex: 1,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    padding: 4,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pieceImage: {
    width: '100%',
    height: '100%',
  },
  pieceImageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotChip: {
    position: 'absolute',
    top: 6,
    left: 6,
    maxWidth: '86%',
    backgroundColor: VybeAlpha.obsidianOverlay82,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  slotChipText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 8.5,
    letterSpacing: 0.9,
    color: VybeColors.white,
  },
  extraCountPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  extraCountText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.champagneSoft,
  },
  pieceLedgerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
    paddingBottom: VybeSpacing.xxs,
  },
  pieceLedgerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingRight: 6,
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: VybeRadii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.inputBorder,
  },
  pieceLedgerName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.ink,
    maxWidth: 165,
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
  visualClimateBox: {
    marginTop: VybeSpacing.md,
    gap: VybeSpacing.xs,
  },
  fallbackBadgeRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: VybeColors.warningBg,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  fallbackBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.6,
    color: VybeColors.warning,
  },
  explanationTitle: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
  },
  weatherBox: {
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    gap: 6,
  },
  weatherHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  weatherTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  weatherTempPill: {
    flexShrink: 1,
    maxWidth: '45%',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  weatherTempText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.atelierOlive,
  },
  weatherLedgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  weatherSubLabel: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9,
    letterSpacing: 0.6,
    color: VybeColors.atelierOlive,
  },
  weatherLedgerValue: {
    flex: 1,
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11.5,
    color: VybeColors.ink,
  },
  weatherEssentialValue: {
    flex: 1,
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11.5,
    color: VybeColors.warning,
  },
  essentialDot: {
    width: 7,
    height: 7,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.warning,
    marginHorizontal: 2.5,
  },
  optionalPlus: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
    width: 12,
    textAlign: 'center',
  },
  missingBox: {
    marginTop: VybeSpacing.md,
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm + 2,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  missingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.xs,
  },
  missingCountBadge: {
    minWidth: 22,
    height: 20,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  missingCountText: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 10,
    color: VybeColors.champagneSoft,
  },
  completeShoppingStrip: {
    marginTop: VybeSpacing.sm + 2,
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.xs,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  completeStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  completeShoppingTitle: {
    flex: 1,
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.md,
  },
  wearFlex: {
    flex: 1.2,
  },
  saveFlex: {
    flex: 1,
  },
  secondaryToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  utilityPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  utilityPillActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  utilityPillText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
  utilityPillTextActive: {
    color: VybeColors.champagneSoft,
  },
  tryOnPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm + 2,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    borderWidth: 1,
    borderColor: VybeAlpha.goldBorder35,
  },
  tryOnPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.white,
  },
  styleCheckPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: VybeSpacing.sm + 2,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.champagneSoft,
    borderWidth: 1,
    borderColor: VybeAlpha.goldBorder35,
  },
  styleCheckText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  removeIconPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.errorBg,
    borderWidth: 1,
    borderColor: VybeColors.errorBorder,
  },
  removePillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.error,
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
    gap: 5,
  },
  starBtn: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starBtnActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.softGold,
  },
  starGlyph: {
    fontSize: 16,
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
  ratingToast: {
    marginTop: VybeSpacing.xs,
  },
  stylistNotesContainer: {
    marginTop: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  stylistToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs + 2,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  stylistToggleText: {
    flex: 1,
    ...VybeTypeScale.caption,
    color: VybeColors.ink,
  },
  stylistDetailsCard: {
    padding: VybeSpacing.sm,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    gap: VybeSpacing.xs,
  },
  stylistDetailRow: {
    gap: 2,
  },
  stylistDetailLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
  },
  stylistDetailText: {
    ...VybeTypeScale.caption,
    color: VybeColors.ink,
    lineHeight: 16,
  },
  fabricStatusList: {
    marginTop: 4,
    gap: 4,
  },
  fabricStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
    paddingVertical: 2,
  },
  fabricGarmentName: {
    flex: 1,
    ...VybeTypeScale.caption,
    color: VybeColors.ink,
  },
  fabricBadgeConfirmed: {
    ...VybeTypeScale.caption,
    fontSize: 10.5,
    color: VybeColors.success,
  },
  fabricBadgePending: {
    ...VybeTypeScale.caption,
    fontSize: 10.5,
    color: VybeColors.champagneBronze,
  },
  stylistOwnedRow: {
    ...VybeTypeScale.caption,
    color: VybeColors.success,
    marginTop: 2,
  },
});

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  GARMENT_COLOR_SWATCHES,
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
  formatGarmentDisplayName,
  formatShortOutfitName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';
import {
  getShoppingItemLookupKey,
  resolveOutfitShoppingPresentation,
} from '@/utils/shopping';
import { AppIcon } from './AppIcon';
import { InfoPopover } from './InfoPopover';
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
  const [stylistNotesOpen, setStylistNotesOpen] = useState(false);
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const [selectedReasons] = useState<string[]>([]);
  const [reactionChoice, setReactionChoice] = useState<
    'accepted' | 'rejected' | null
  >(null);
  const starsRowWidthRef = useRef(150);
  const latestSwipeRatingRef = useRef<number | null>(null);
  const [ratingStatus, setRatingStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [failedGarmentUris, setFailedGarmentUris] = useState<
    Record<string, boolean>
  >({});

  const computeRatingFromX = (locationX: number) => {
    const width = Math.max(starsRowWidthRef.current, 100);
    const ratio = Math.max(0, Math.min(0.999, locationX / width));
    return Math.min(5, Math.max(1, Math.floor(ratio * 5) + 1));
  };

  const commitInstantRating = (star: number) => {
    setRatingStatus(null);
    setSelectedRating(star);
    if (onRateSubmit && !busyAction) {
      void onRateSubmit({ rating: star, reasons: selectedReasons })
        .then((msg) =>
          setRatingStatus({
            type: 'success',
            message: typeof msg === 'string' && msg ? msg : 'Rating saved.',
          })
        )
        .catch(() => {});
    }
  };

  const isPersonalized = outfit.source === 'personalized-engine';
  const safeMatchScore = Number.isFinite(outfit.score)
    ? Math.max(0, Math.min(100, Math.round(outfit.score)))
    : 0;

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
    const catalogueDisplay = resolveGarmentCatalogueDisplay(item.garment, false);
    const garmentUri = catalogueDisplay.displayUri;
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
            {(outfit.occasion || 'Casual').toUpperCase()}
            {isPersonalized ? ' · FOR YOU' : ''}
          </Text>
          <Text style={styles.title} numberOfLines={1}>
            {formatShortOutfitName(outfit, index ?? 0)}
          </Text>
        </View>

        <View style={styles.scoreBadge}>
          <Text style={styles.scoreText} numberOfLines={1}>
            {safeMatchScore}%
          </Text>
          <InfoPopover
            title={`${safeMatchScore}% Match`}
            badge={outfit.occasion || 'Casual'}
            body={
              outfit.explanation ||
              'Scored on color harmony, occasion fit, season, and your saved preferences.'
            }
            iconSize={13}
            iconColor={VybeColors.white}
            accessibilityLabel="About this match score"
          />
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
              const rawColor = (item.garment.color || '').trim();
              const matchedKey =
                GARMENT_COLOR_SWATCHES[rawColor]
                  ? rawColor
                  : rawColor
                      .split(/[\s,/&-]+/)
                      .find((tok) => Boolean(GARMENT_COLOR_SWATCHES[tok]));
              const swatch = matchedKey
                ? GARMENT_COLOR_SWATCHES[matchedKey]
                : null;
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
                    {formatGarmentDisplayName(item.garment)}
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
              <Text style={styles.fallbackBadgeText}>ALTERNATIVE PICK</Text>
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
                    WEATHER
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
                  <Text style={styles.weatherSubLabel}>OWNED</Text>
                  <Text style={styles.weatherLedgerValue} numberOfLines={1}>
                    {outfit.weatherGuidance.ownedAdditions
                      .map((item) =>
                        item.garment ? formatGarmentDisplayName(item.garment) : item.label
                      )
                      .join(' · ')}
                  </Text>
                </View>
              ) : null}

              {outfit.weatherGuidance.missingEssentials.length > 0 ? (
                <View style={styles.weatherLedgerRow}>
                  <View style={styles.essentialDot} />
                  <Text style={styles.weatherSubLabel}>NEEDED</Text>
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
                  <Text style={styles.weatherSubLabel}>OPTIONAL</Text>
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
              name="layers"
              size={13}
              color={VybeColors.atelierOlive}
              active
            />
            <Text style={styles.stylistToggleText}>
              Styling details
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

      {/* Balanced 50% / 50% Action Grid with strict visual hierarchy */}
      {onTryOn || onWear || onSave || onFeedback || onStyleCheck || onRateSubmit || onDeleteSaved ? (
        <View style={styles.splitActionCard}>
          {/* Left Half — Primary Outfit Actions */}
          <View style={styles.actionColLeft}>
            {onTryOn ? (
              <Pressable
                style={({ pressed }) => [
                  styles.primaryTryOnBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onTryOn}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel={`Try on ${outfit.title}`}
              >
                <AppIcon name="person" size={15} color={VybeColors.white} active />
                <Text style={styles.primaryTryOnText} numberOfLines={1}>
                  Try On
                </Text>
              </Pressable>
            ) : null}

            {onWear ? (
              <Pressable
                style={({ pressed }) => [
                  styles.outlinedSecondaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() =>
                  onWear(
                    selectedRating !== null || selectedReasons.length > 0
                      ? { rating: selectedRating, reasons: selectedReasons }
                      : undefined
                  )
                }
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel="Mark outfit as worn"
              >
                <AppIcon
                  name="checkmark.circle"
                  size={14}
                  color={VybeColors.inkStrong}
                />
                <Text style={styles.outlinedSecondaryText} numberOfLines={1}>
                  {busyAction === 'wear' ? 'Logging…' : 'Mark as Worn'}
                </Text>
              </Pressable>
            ) : null}

            {onSave ? (
              <Pressable
                style={({ pressed }) => [
                  styles.ghostTertiaryBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onSave}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel="Save look"
              >
                <Text style={styles.ghostTertiaryText} numberOfLines={1}>
                  {busyAction === 'save' ? 'Saving…' : 'Save Look'}
                </Text>
              </Pressable>
            ) : onDeleteSaved ? (
              <Pressable
                style={({ pressed }) => [
                  styles.utilityRemoveBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onDeleteSaved}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${outfit.title} from Saved Looks`}
              >
                <AppIcon name="trash" size={14} color={VybeColors.error} />
                <Text style={styles.utilityRemoveText} numberOfLines={1}>
                  Remove
                </Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.actionColDivider} />

          {/* Right Half — Always-Visible Swipeable 5-Star Rating + Reactions + Utility */}
          <View style={styles.actionColRight}>
            <View
              style={styles.inlineStarsTrack}
              onLayout={(e) => {
                starsRowWidthRef.current = e.nativeEvent.layout.width;
              }}
              onStartShouldSetResponder={() => false}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(evt) => {
                const star = computeRatingFromX(evt.nativeEvent.locationX);
                latestSwipeRatingRef.current = star;
                setSelectedRating(star);
              }}
              onResponderMove={(evt) => {
                const star = computeRatingFromX(evt.nativeEvent.locationX);
                if (star !== latestSwipeRatingRef.current) {
                  latestSwipeRatingRef.current = star;
                  setSelectedRating(star);
                }
              }}
              onResponderRelease={() => {
                if (latestSwipeRatingRef.current !== null) {
                  commitInstantRating(latestSwipeRatingRef.current);
                  latestSwipeRatingRef.current = null;
                }
              }}
              accessibilityRole="adjustable"
              accessibilityLabel="Rate this look from 1 to 5 stars"
            >
              {[1, 2, 3, 4, 5].map((star) => {
                const active = selectedRating !== null && star <= selectedRating;
                return (
                  <Pressable
                    key={star}
                    hitSlop={4}
                    style={styles.inlineStarCell}
                    onPress={() => commitInstantRating(star)}
                    disabled={Boolean(busyAction)}
                    accessibilityRole="button"
                    accessibilityLabel={`Rate ${star} out of 5`}
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.inlineStarGlyph,
                        active && styles.inlineStarGlyphActive,
                      ]}
                    >
                      {active ? '★' : '☆'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {onFeedback ? (
              <View style={styles.reactionRow}>
                <Pressable
                  style={({ pressed }) => [
                    styles.reactionPill,
                    reactionChoice === 'accepted' && styles.reactionPillLikeActive,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => {
                    setReactionChoice('accepted');
                    onFeedback('accepted');
                  }}
                  disabled={Boolean(busyAction)}
                  accessibilityRole="button"
                  accessibilityLabel="Like outfit"
                >
                  <AppIcon
                    name="thumb_up"
                    size={14}
                    color={
                      reactionChoice === 'accepted'
                        ? VybeColors.accent
                        : VybeColors.inkStrong
                    }
                    active={reactionChoice === 'accepted'}
                  />
                  <Text
                    style={[
                      styles.reactionPillText,
                      reactionChoice === 'accepted' && styles.reactionTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    Like
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.reactionPill,
                    reactionChoice === 'rejected' && styles.reactionPillSkipActive,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => {
                    setReactionChoice('rejected');
                    onFeedback('rejected');
                  }}
                  disabled={Boolean(busyAction)}
                  accessibilityRole="button"
                  accessibilityLabel="Skip outfit"
                >
                  <AppIcon
                    name="thumb_down"
                    size={14}
                    color={
                      reactionChoice === 'rejected'
                        ? VybeColors.error
                        : VybeColors.mutedStone
                    }
                    active={reactionChoice === 'rejected'}
                  />
                  <Text
                    style={[
                      styles.reactionPillText,
                      reactionChoice === 'rejected' && styles.reactionTextSkip,
                    ]}
                    numberOfLines={1}
                  >
                    Skip
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {onStyleCheck ? (
              <Pressable
                style={({ pressed }) => [
                  styles.utilityCheckBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onStyleCheck}
                disabled={Boolean(busyAction)}
                accessibilityRole="button"
                accessibilityLabel="Run Style Check on this outfit"
              >
                <AppIcon name="eye" size={14} color={VybeColors.accent} />
                <Text style={styles.utilityCheckText} numberOfLines={1}>
                  Style Check
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {onRateSubmit && ratingStatus ? (
        <ToastBanner
          variant={ratingStatus.type === 'success' ? 'success' : 'error'}
          message={ratingStatus.message}
          onDismiss={() => setRatingStatus(null)}
          style={styles.ratingToast}
        />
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
    padding: VybeSpacing.md,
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
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  title: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: VybeColors.atelierOlive,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    borderRadius: VybeRadii.xs,
  },
  scoreLabel: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    letterSpacing: 0.6,
    color: VybeAlpha.whiteMuted86,
  },
  scoreText: {
    ...VybeTypeScale.telemetry,
    color: VybeColors.white,
    marginTop: 1,
  },
  subLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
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
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  slotChipText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.4,
    color: VybeColors.white,
  },
  extraCountPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  extraCountText: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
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
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  fallbackBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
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
    borderRadius: VybeRadii.xs,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  weatherTempText: {
    ...VybeTypeScale.telemetry,
    fontSize: 12,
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
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.atelierOlive,
  },
  weatherLedgerValue: {
    flex: 1,
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.ink,
  },
  weatherEssentialValue: {
    flex: 1,
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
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
    padding: VybeSpacing.md,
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
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  missingCountText: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 12,
    color: VybeColors.champagneSoft,
  },
  completeShoppingStrip: {
    marginTop: VybeSpacing.md,
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.xs,
  },
  completeStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  completeShoppingTitle: {
    flex: 1,
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    letterSpacing: 0.2,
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
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
  },
  utilityPillActive: {
    backgroundColor: VybeColors.obsidian,
    paddingHorizontal: VybeSpacing.sm,
  },
  utilityPillText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.slateInk,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  utilityPillTextActive: {
    color: VybeColors.champagneSoft,
  },
  tryOnPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
  },
  tryOnPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.white,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  styleCheckPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
  },
  styleCheckText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.atelierOlive,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  removeIconPill: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.errorBg,
  },
  removePillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.error,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  splitActionCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginTop: VybeSpacing.md,
    paddingTop: VybeSpacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
    gap: VybeSpacing.sm,
  },
  actionColLeft: {
    flex: 1,
    gap: VybeSpacing.xs,
    justifyContent: 'space-between',
  },
  actionColDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: VybeColors.hairline,
  },
  actionColRight: {
    flex: 1,
    gap: VybeSpacing.xs,
    justifyContent: 'space-between',
  },
  primaryTryOnBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.inkStrong,
    paddingHorizontal: VybeSpacing.sm,
  },
  primaryTryOnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 17,
    color: VybeColors.white,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  outlinedSecondaryBtn: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    paddingHorizontal: VybeSpacing.xs,
  },
  outlinedSecondaryText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.inkStrong,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  ghostTertiaryBtn: {
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.canvasWarm,
    paddingHorizontal: VybeSpacing.xs,
  },
  ghostTertiaryText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.inkStrong,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  inlineStarsTrack: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.canvas,
    paddingHorizontal: 4,
  },
  inlineStarCell: {
    flex: 1,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineStarGlyph: {
    fontSize: 18,
    color: VybeColors.mutedStone,
  },
  inlineStarGlyphActive: {
    color: VybeColors.softGold,
  },
  reactionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  reactionPill: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: 4,
  },
  reactionPillLikeActive: {
    backgroundColor: VybeColors.accentTint,
    borderColor: VybeColors.accentBorder,
  },
  reactionPillSkipActive: {
    backgroundColor: VybeColors.errorBg,
    borderColor: VybeColors.errorBorder,
  },
  reactionPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.inkStrong,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  reactionTextActive: {
    color: VybeColors.accent,
  },
  reactionTextSkip: {
    color: VybeColors.error,
  },
  utilityCheckBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.accentTint,
    paddingHorizontal: VybeSpacing.xs,
  },
  utilityCheckText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.accent,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  utilityRemoveBtn: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.errorBg,
    paddingHorizontal: VybeSpacing.xs,
  },
  utilityRemoveText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.error,
    textAlignVertical: 'center',
    includeFontPadding: false,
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
    fontSize: 12,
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
    paddingVertical: VybeSpacing.sm,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.canvas,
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
    gap: VybeSpacing.xs,
  },
  stylistDetailRow: {
    gap: 2,
  },
  stylistDetailLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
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
    fontSize: 12,
    color: VybeColors.success,
  },
  fabricBadgePending: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  stylistOwnedRow: {
    ...VybeTypeScale.caption,
    color: VybeColors.success,
    marginTop: 2,
  },
});

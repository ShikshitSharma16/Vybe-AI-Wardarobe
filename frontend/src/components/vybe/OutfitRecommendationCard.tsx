import { Image } from 'expo-image';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  FEEDBACK_REASONS,
  NEGATIVE_FEEDBACK_REASONS,
  POSITIVE_FEEDBACK_REASONS,
  VybeTheme,
} from '@/constants/vybe';
import { CatalogProduct, OutfitRecommendation } from '@/types/vybe';
import { AppIcon } from './AppIcon';
import { ChipSelector } from './ChipSelector';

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
}: OutfitRecommendationCardProps) {
  const [selectedRating, setSelectedRating] = useState<number | null>(null);
  const [selectedReasons, setSelectedReasons] = useState<string[]>([]);
  const [ratingStatus, setRatingStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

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

  const handleOpenExternalUrl = async (url: string) => {
    if (!url || !url.startsWith('https://')) {
      Alert.alert('Invalid link', 'This product URL is not valid.');
      return;
    }
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert('Unable to open link', 'No browser handler found on this device.');
      }
    } catch {
      Alert.alert('Unable to open link', 'Could not open shopping page.');
    }
  };

  const renderProductCard = (product: CatalogProduct, isAboveBudget = false) => (
    <View key={product.id} style={styles.productCard}>
      <View style={styles.productTopRow}>
        {product.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={styles.productThumb}
            contentFit="cover"
          />
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={styles.productMetaRow}>
            <Text style={styles.productRetailer}>{product.retailer}</Text>
            <View
              style={[
                styles.productBudgetTag,
                isAboveBudget && styles.productAboveBudgetTag,
              ]}
            >
              <Text
                style={[
                  styles.productBudgetTagText,
                  isAboveBudget && styles.productAboveBudgetTagText,
                ]}
              >
                {isAboveBudget && product.exceedsBudgetByInr > 0
                  ? `Above budget (+₹${product.exceedsBudgetByInr})`
                  : !product.priceAvailable
                    ? 'Price Unavailable'
                    : 'Within Budget'}
              </Text>
            </View>
          </View>
          <Text style={styles.productTitle} numberOfLines={2}>
            {product.title}
          </Text>
          {product.brand ? (
            <Text style={styles.productBrand}>{product.brand}</Text>
          ) : null}
          <View style={styles.productPriceRow}>
            <Text style={styles.productPrice}>{product.formattedPrice}</Text>
            {product.rating !== null && product.rating !== undefined ? (
              <Text style={styles.productRating}>★ {product.rating}</Text>
            ) : null}
          </View>
        </View>
      </View>
      <Pressable
        style={styles.buyBtn}
        onPress={() => void handleOpenExternalUrl(product.productUrl)}
      >
        <Text style={styles.buyBtnText}>
          {product.isDirectProductLink
            ? 'View Product / Buy Now'
            : 'Open Search Result'}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>
            {outfit.occasion.toUpperCase()} ·{' '}
            {isPersonalized ? 'PERSONALIZED' : 'RULE-BASED'}
          </Text>
          <Text style={styles.title}>
            {index !== undefined ? `Look ${index + 1}: ` : ''}
            {outfit.title}
          </Text>
        </View>
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreText}>Match {safeMatchScore}/100</Text>
        </View>
      </View>

      {/* Section 1: Available in Your Wardrobe */}
      <Text style={styles.subLabel}>AVAILABLE IN YOUR WARDROBE</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.itemsRow}
      >
        {outfit.items.map((item) => (
          <View key={`${item.slot}-${item.garment._id}`} style={styles.pieceCard}>
            <Image
              source={{ uri: item.garment.imageUrl }}
              style={styles.pieceImage}
              contentFit="cover"
            />
            <Text style={styles.slotLabel}>
              {['outerwear', 'shoes', 'accessory'].includes(item.slot) &&
              item.garment.category &&
              !['accessories', 'accessory', 'shoes'].includes(
                item.garment.category.trim().toLowerCase()
              )
                ? item.garment.category
                : SLOT_LABELS[item.slot] || item.slot}
            </Text>
            <Text style={styles.pieceName} numberOfLines={1}>
              {item.garment.name}
            </Text>
            <Text style={styles.pieceColor} numberOfLines={1}>
              {item.garment.color}
            </Text>
          </View>
        ))}
      </ScrollView>

      {/* Explanation */}
      {outfit.explanation || outfit.rejectedFallback ? (
        <View style={styles.explanationBox}>
          <Text style={styles.explanationTitle}>Why this works</Text>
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

      {/* Section 2: Suggested Missing Items */}
      {outfit.missingItems && outfit.missingItems.length > 0 ? (
        <View style={styles.missingBox}>
          <Text style={styles.subLabel}>SUGGESTED MISSING ITEMS &amp; SHOPPING</Text>
          {outfit.missingItems.map((missing, idx) => {
            const cat = missing.catalogIntegration;
            const products = cat?.products || [];
            const aboveBudget = cat?.aboveBudgetAlternatives || [];
            const searchLinks = cat?.searchLinks || [];
            const isConfigured = cat?.integrationStatus === 'configured';

            return (
              <View key={`${missing.slot}-${idx}`} style={styles.missingRow}>
                <View style={styles.missingHeader}>
                  <Text style={styles.missingTitle}>{missing.label}</Text>
                  {missing.budgetLabel ? (
                    <View style={styles.budgetBadge}>
                      <Text style={styles.budgetText}>{missing.budgetLabel}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.missingReason}>{missing.reason}</Text>
                {missing.buyingTip ? (
                  <Text style={styles.buyingTip}>Tip: {missing.buyingTip}</Text>
                ) : null}

                {/* 1. Verified Real Products */}
                {products.length > 0 ? (
                  <View style={styles.productsList}>
                    <Text style={styles.subSectionTag}>
                      RECOMMENDED PRODUCTS (WITHIN BUDGET)
                    </Text>
                    {products.map((p) => renderProductCard(p, false))}
                  </View>
                ) : null}

                {/* 2. Closest Options Above Budget */}
                {products.length === 0 && aboveBudget.length > 0 ? (
                  <View style={styles.productsList}>
                    <Text style={styles.aboveBudgetHeading}>
                      NO MATCHES WITHIN BUDGET — CLOSEST ALTERNATIVES
                    </Text>
                    {aboveBudget.map((p) => renderProductCard(p, true))}
                  </View>
                ) : null}

                {/* 3. Catalog Status Notice when unconfigured or unavailable */}
                {!isConfigured && cat?.note ? (
                  <Text style={styles.catalogStatusNote}>{cat.note}</Text>
                ) : null}

                {/* 4. Explicit Search Links (distinct from real product listings) */}
                {searchLinks.length > 0 ? (
                  <View style={styles.searchLinksBox}>
                    <Text style={styles.searchLinksLabel}>
                      RETAILER SEARCH LINKS (OPEN SEARCH PAGE)
                    </Text>
                    <View style={styles.searchLinksWrap}>
                      {searchLinks.map((link) => (
                        <Pressable
                          key={link.retailer}
                          style={styles.searchLinkPill}
                          onPress={() => void handleOpenExternalUrl(link.url)}
                        >
                          <Text style={styles.searchLinkText}>
                            {link.label}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Primary Actions */}
      <View style={styles.actionsRow}>
        {onWear ? (
          <Pressable
            style={[styles.primaryBtn, busyAction === 'wear' && styles.disabled]}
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
          >
            {busyAction === 'wear' ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>Mark as Worn</Text>
            )}
          </Pressable>
        ) : null}

        {onSave ? (
          <Pressable
            style={[styles.secondaryBtn, busyAction === 'save' && styles.disabled]}
            onPress={onSave}
            disabled={Boolean(busyAction)}
          >
            {busyAction === 'save' ? (
              <ActivityIndicator color={VybeTheme.olivePrimary} size="small" />
            ) : (
              <Text style={styles.secondaryBtnText}>Save Look</Text>
            )}
          </Pressable>
        ) : null}
      </View>

      {/* Feedback & Styling Check Row */}
      <View style={styles.feedbackRow}>
        {onFeedback ? (
          <>
            <Pressable
              style={styles.feedbackPill}
              onPress={() => onFeedback('accepted')}
              disabled={Boolean(busyAction)}
            >
              <AppIcon
                name={{ ios: 'hand.thumbsup', android: 'thumb_up', web: 'thumb_up' }}
                size={14}
                color={VybeTheme.olivePrimary}
                fallback="👍"
              />
              <Text style={styles.feedbackText}>Like</Text>
            </Pressable>

            <Pressable
              style={styles.feedbackPill}
              onPress={() => onFeedback('rejected')}
              disabled={Boolean(busyAction)}
            >
              <AppIcon
                name={{ ios: 'hand.thumbsdown', android: 'thumb_down', web: 'thumb_down' }}
                size={14}
                color={VybeTheme.muted}
                fallback="👎"
              />
              <Text style={styles.feedbackText}>Not for me</Text>
            </Pressable>
          </>
        ) : null}

        {onStyleCheck ? (
          <Pressable
            style={[styles.feedbackPill, { marginLeft: 'auto' }]}
            onPress={onStyleCheck}
            disabled={Boolean(busyAction)}
          >
            <AppIcon
              name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }}
              size={14}
              color={VybeTheme.oliveAccent}
              fallback="✦"
            />
            <Text style={styles.feedbackText}>Style Check</Text>
          </Pressable>
        ) : null}
      </View>

      {onRateSubmit ? (
        <View style={styles.ratingBox}>
          <View style={styles.starHeader}>
            <Text style={styles.starLabel}>Rate look</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => {
                const active = selectedRating !== null && star <= selectedRating;
                return (
                  <Pressable
                    key={star}
                    style={[styles.starBtn, active && styles.starBtnActive]}
                    onPress={() => {
                      setRatingStatus(null);
                      setSelectedRating(star);
                    }}
                    disabled={Boolean(busyAction)}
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
                >
                  {busyAction === 'rate' ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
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
                >
                  <Text style={styles.clearRatingText}>Clear</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {ratingStatus ? (
            <View
              style={[
                styles.ratingStatusBanner,
                ratingStatus.type === 'success'
                  ? styles.ratingStatusSuccess
                  : styles.ratingStatusError,
              ]}
            >
              <Text
                style={[
                  styles.ratingStatusText,
                  ratingStatus.type === 'success'
                    ? styles.ratingStatusTextSuccess
                    : styles.ratingStatusTextError,
                ]}
              >
                {ratingStatus.message}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: VybeTheme.oliveAccent,
    marginBottom: 3,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: VybeTheme.ink,
  },
  scoreBadge: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  scoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
  subLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: VybeTheme.muted,
    marginBottom: 8,
  },
  itemsRow: {
    gap: 10,
    paddingBottom: 4,
  },
  pieceCard: {
    width: 112,
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  pieceImage: {
    width: '100%',
    height: 100,
    borderRadius: 8,
    backgroundColor: VybeTheme.surfaceMuted,
    marginBottom: 6,
  },
  slotLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
    textTransform: 'uppercase',
  },
  pieceName: {
    fontSize: 13,
    fontWeight: '600',
    color: VybeTheme.ink,
    marginTop: 2,
  },
  pieceColor: {
    fontSize: 11,
    color: VybeTheme.muted,
    textTransform: 'capitalize',
  },
  explanationBox: {
    backgroundColor: VybeTheme.background,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  explanationTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginBottom: 4,
  },
  explanationText: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.inkSecondary,
  },
  fallbackNotice: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    color: VybeTheme.warningText,
    marginBottom: 4,
  },
  missingBox: {
    marginTop: 12,
    backgroundColor: '#FAF9F4',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: VybeTheme.sageStrong,
  },
  missingRow: {
    marginBottom: 8,
  },
  missingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  missingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
    flex: 1,
  },
  budgetBadge: {
    backgroundColor: VybeTheme.sageTint,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  budgetText: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
  },
  missingReason: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.inkSecondary,
    marginTop: 3,
  },
  buyingTip: {
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.oliveAccent,
    marginTop: 3,
  },
  catalogNote: {
    fontSize: 11,
    color: VybeTheme.muted,
    marginTop: 4,
    fontStyle: 'italic',
  },
  catalogStatusNote: {
    fontSize: 11,
    lineHeight: 16,
    color: VybeTheme.muted,
    marginTop: 6,
    fontStyle: 'italic',
  },
  productsList: {
    marginTop: 8,
    gap: 8,
  },
  subSectionTag: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: VybeTheme.olivePrimary,
  },
  aboveBudgetHeading: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: VybeTheme.warningText,
  },
  productCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: VybeTheme.border,
    gap: 8,
  },
  productTopRow: {
    flexDirection: 'row',
    gap: 10,
  },
  productThumb: {
    width: 60,
    height: 60,
    borderRadius: 8,
    backgroundColor: VybeTheme.surfaceMuted,
  },
  productMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  productRetailer: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.oliveAccent,
    textTransform: 'uppercase',
  },
  productBudgetTag: {
    backgroundColor: VybeTheme.successBg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  productAboveBudgetTag: {
    backgroundColor: VybeTheme.warningBg,
  },
  productBudgetTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: VybeTheme.successText,
  },
  productAboveBudgetTagText: {
    color: VybeTheme.warningText,
  },
  productTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginTop: 2,
  },
  productBrand: {
    fontSize: 11,
    color: VybeTheme.muted,
  },
  productPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 3,
  },
  productPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: VybeTheme.ink,
  },
  productRating: {
    fontSize: 11,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
  buyBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: 'center',
  },
  buyBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  searchLinksBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: VybeTheme.border,
  },
  searchLinksLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: VybeTheme.muted,
    marginBottom: 6,
  },
  searchLinksWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  searchLinkPill: {
    backgroundColor: VybeTheme.surface,
    borderWidth: 1,
    borderColor: VybeTheme.sageStrong,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  searchLinkText: {
    fontSize: 11,
    fontWeight: '600',
    color: VybeTheme.olivePrimary,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryBtn: {
    flex: 1,
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: VybeTheme.olivePrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: VybeTheme.border,
  },
  feedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.inkSecondary,
  },
  ratingBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: VybeTheme.border,
  },
  starHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  starLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.inkSecondary,
  },
  starsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  starBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  starBtnActive: {
    backgroundColor: VybeTheme.sageTint,
    borderColor: VybeTheme.oliveAccent,
  },
  starGlyph: {
    fontSize: 16,
    color: VybeTheme.muted,
  },
  starGlyphActive: {
    color: VybeTheme.olivePrimary,
  },
  starValue: {
    fontSize: 12,
    fontWeight: '700',
    color: VybeTheme.olivePrimary,
    minWidth: 26,
    textAlign: 'right',
  },
  reasonsPanel: {
    marginTop: 10,
    gap: 8,
  },
  reasonsHint: {
    fontSize: 11,
    color: VybeTheme.muted,
  },
  ratingActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  submitRatingBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  submitRatingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  clearRatingBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: VybeTheme.background,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  clearRatingText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.muted,
  },
  ratingStatusBanner: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  ratingStatusSuccess: {
    backgroundColor: VybeTheme.successBg,
  },
  ratingStatusError: {
    backgroundColor: VybeTheme.dangerBg,
  },
  ratingStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  ratingStatusTextSuccess: {
    color: VybeTheme.successText,
  },
  ratingStatusTextError: {
    color: VybeTheme.dangerText,
  },
});


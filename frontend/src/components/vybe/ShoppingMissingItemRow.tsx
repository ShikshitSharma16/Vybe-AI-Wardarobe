import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import type {
  CatalogProduct,
  MissingLookItem,
  OutfitItemSlot,
  ShoppingProductsRequest,
  ShoppingProductsResponse,
} from '@/types/vybe';
import {
  ShoppingItemViewState,
  buildShoppingProductsRequest,
  createInitialShoppingViewState,
  deriveProductLinkPresentation,
  formatProductRatingSummary,
  isSafeHttpsExternalUrl,
  mapShoppingErrorToViewState,
  mapShoppingResponseToViewState,
} from '@/utils/shopping';
import { AppIcon } from './AppIcon';

export type ShoppingProductLookupFn = (
  payload: ShoppingProductsRequest,
  signal?: AbortSignal
) => Promise<ShoppingProductsResponse>;

type ShoppingMissingItemRowProps = {
  missing: MissingLookItem;
  occasion?: string;
  outfitKey?: string;
  outfitItems?: readonly OutfitItemSlot[];
  showDivider?: boolean;
  onLookupProducts?: ShoppingProductLookupFn;
};

export function ShoppingMissingItemRow({
  missing,
  occasion,
  outfitKey,
  outfitItems,
  showDivider = false,
  onLookupProducts = vybeApi.searchShoppingProducts,
}: ShoppingMissingItemRowProps) {
  const [viewState, setViewState] = useState<ShoppingItemViewState>(() =>
    createInitialShoppingViewState(missing)
  );
  const [failedProductImages, setFailedProductImages] = useState<
    Record<string, boolean>
  >({});

  // Synchronous lock guarantees rapid repeated taps never fire duplicate requests
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const activeAbortRef = useRef<AbortController | null>(null);
  const missingIdentityKey = `${outfitKey || 'outfit'}::${occasion || 'Casual'}::${missing.slot}::${missing.label}::${missing.searchQuery || ''}::${
    (missing.catalogIntegration as { autoFetched?: boolean } | undefined)
      ?.autoFetched
      ? 'auto'
      : 'idle'
  }`;

  useEffect(() => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    inFlightRef.current = false;
    setFailedProductImages({});
    setViewState(createInitialShoppingViewState(missing));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingIdentityKey]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeAbortRef.current?.abort();
    };
  }, []);

  const handleOpenExternalUrl = async (url: string) => {
    if (!isSafeHttpsExternalUrl(url)) {
      Alert.alert('Invalid link', 'This shopping URL is not valid.');
      return;
    }

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        Alert.alert(
          'Unable to open link',
          'No browser handler found on this device.'
        );
      }
    } catch {
      Alert.alert('Unable to open link', 'Could not open shopping page.');
    }
  };

  const handleFindProducts = async () => {
    if (inFlightRef.current) return;

    const requestPayload = buildShoppingProductsRequest({
      missing,
      occasion,
      items: outfitItems,
    });

    const controller = new AbortController();
    activeAbortRef.current = controller;
    inFlightRef.current = true;

    setViewState((prev) => ({
      ...prev,
      status: 'loading',
      statusMessage: null,
      canRetry: false,
      lastErrorCode: null,
    }));

    try {
      const response = await onLookupProducts(requestPayload, controller.signal);
      if (!mountedRef.current || controller.signal.aborted) return;
      setFailedProductImages({});
      setViewState(mapShoppingResponseToViewState(response, missing));
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setViewState((prev) => mapShoppingErrorToViewState(error, missing, prev));
    } finally {
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      inFlightRef.current = false;
    }
  };

  const renderProductCard = (
    product: CatalogProduct,
    index: number,
    isAboveBudget: boolean
  ) => {
    const productImageUri =
      typeof product.imageUrl === 'string' ? product.imageUrl.trim() : '';
    const imageStateKey = `${isAboveBudget ? 'above' : 'in'}-${product.id}-${index}`;
    const showImageFallback =
      !isSafeHttpsExternalUrl(productImageUri) ||
      Boolean(failedProductImages[imageStateKey]);

    const linkPresentation = deriveProductLinkPresentation(product);
    const ratingSummary = formatProductRatingSummary(product);
    const validProductUrl = isSafeHttpsExternalUrl(product.productUrl);

    return (
      <View key={imageStateKey} style={styles.productCard}>
        <View style={styles.productTopRow}>
          <View style={styles.productThumbFrame}>
            {showImageFallback ? (
              <View style={styles.productThumbFallback}>
                <AppIcon
                  name="hanger"
                  size={20}
                  color={VybeColors.champagneBronze}
                />
              </View>
            ) : (
              <Image
                source={{ uri: productImageUri }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={150}
                cachePolicy="memory-disk"
                onError={() =>
                  setFailedProductImages((prev) => ({
                    ...prev,
                    [imageStateKey]: true,
                  }))
                }
              />
            )}
          </View>

          <View style={styles.productBody}>
            <View style={styles.productMetaRow}>
              <Text style={styles.productRetailer} numberOfLines={1}>
                {product.retailer}
              </Text>
              <View
                style={[
                  styles.productBudgetTag,
                  isAboveBudget && styles.productAboveBudgetTag,
                  !product.priceAvailable && styles.productNeutralTag,
                ]}
              >
                <Text
                  style={[
                    styles.productBudgetTagText,
                    isAboveBudget && styles.productAboveBudgetTagText,
                    !product.priceAvailable && styles.productNeutralTagText,
                  ]}
                >
                  {isAboveBudget && product.exceedsBudgetByInr > 0
                    ? `Above budget (+₹${product.exceedsBudgetByInr.toLocaleString('en-IN')})`
                    : !product.priceAvailable
                      ? 'Price unavailable'
                      : 'Within budget'}
                </Text>
              </View>
            </View>

            <View
              style={[
                styles.linkTypePill,
                linkPresentation.isDirectMerchantPage
                  ? styles.linkTypeDirectPill
                  : styles.linkTypeListingPill,
              ]}
            >
              <Text
                style={[
                  styles.linkTypeText,
                  linkPresentation.isDirectMerchantPage
                    ? styles.linkTypeDirectText
                    : styles.linkTypeListingText,
                ]}
                numberOfLines={1}
              >
                {linkPresentation.sourceBadgeText}
              </Text>
            </View>

            <Text style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </Text>

            {product.brand ? (
              <Text style={styles.productBrand} numberOfLines={1}>
                {product.brand}
              </Text>
            ) : null}

            <View style={styles.productPriceRow}>
              <Text style={styles.productPrice}>{product.formattedPrice}</Text>
              {ratingSummary ? (
                <Text style={styles.productRating}>{ratingSummary}</Text>
              ) : null}
            </View>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [
            linkPresentation.isDirectMerchantPage
              ? styles.buyBtn
              : styles.listingBtn,
            !validProductUrl && styles.disabledBtn,
            pressed && validProductUrl && styles.pressed,
          ]}
          disabled={!validProductUrl}
          onPress={() => void handleOpenExternalUrl(product.productUrl)}
          accessibilityRole="button"
          accessibilityLabel={`${linkPresentation.ctaLabel}: ${product.title}`}
          accessibilityHint={linkPresentation.accessibilityHint}
        >
          <Text
            style={
              linkPresentation.isDirectMerchantPage
                ? styles.buyBtnText
                : styles.listingBtnText
            }
          >
            {linkPresentation.ctaLabel}
          </Text>
          <AppIcon
            name="chevron_right"
            size={14}
            color={
              linkPresentation.isDirectMerchantPage
                ? VybeColors.white
                : VybeColors.atelierOlive
            }
          />
        </Pressable>
      </View>
    );
  };

  const isLoading = viewState.status === 'loading';
  const hasLoadedProducts =
    viewState.products.length > 0 ||
    viewState.aboveBudgetAlternatives.length > 0;
  const usePrimaryCtaStyle = !hasLoadedProducts;
  const showResultsHeaderDisclaimer =
    viewState.status === 'configured_within_budget' ||
    viewState.status === 'configured_above_budget';

  const statusToneStyle =
    viewState.status === 'auth_error' || viewState.status === 'network_error'
      ? styles.noticeError
      : viewState.status === 'unavailable'
        ? styles.noticeWarning
        : styles.noticeNeutral;

  const isEssentialMissing =
    missing.requirementType === 'essential' ||
    missing.requirementType === 'weather_required' ||
    missing.importance === 'essential' ||
    missing.priority === 'high';
  const requirementLabel =
    missing.requirementType === 'weather_required' ||
    (missing.weatherGap && isEssentialMissing)
      ? 'WEATHER NEED'
      : missing.requirementType === 'essential' ||
          (!missing.weatherGap && isEssentialMissing)
        ? 'ESSENTIAL MISSING'
        : missing.requirementType === 'optional_weather' || missing.weatherGap
          ? 'OPTIONAL WEATHER'
          : 'STYLING ADDITION';

  return (
    <View style={[styles.missingRow, showDivider && styles.missingRowDivider]}>
      <View style={styles.missingHeader}>
        <Text style={styles.missingTitle}>{missing.label}</Text>
        {viewState.budgetLabel ? (
          <View style={styles.budgetBadge}>
            <Text style={styles.budgetText}>{viewState.budgetLabel}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.requirementTagRow}>
        <View
          style={[
            styles.requirementTagPill,
            isEssentialMissing
              ? styles.requirementTagEssential
              : styles.requirementTagOptional,
          ]}
        >
          <Text
            style={[
              styles.requirementTagText,
              isEssentialMissing
                ? styles.requirementTagEssentialText
                : styles.requirementTagOptionalText,
            ]}
          >
            {requirementLabel}
          </Text>
        </View>
      </View>

      <Text style={styles.missingReason}>{missing.reason}</Text>

      {viewState.buyingTip ? (
        <Text style={styles.buyingTip}>Styling tip: {viewState.buyingTip}</Text>
      ) : null}

      {/* On-demand live catalog lookup CTA */}
      <View style={styles.lookupActionBar}>
        <Pressable
          style={({ pressed }) => [
            usePrimaryCtaStyle
              ? styles.findProductsBtn
              : styles.refreshProductsBtn,
            isLoading && styles.disabledBtn,
            pressed && !isLoading && styles.pressed,
          ]}
          onPress={() => void handleFindProducts()}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel={
            isLoading
              ? `Finding products for ${missing.label}`
              : viewState.status === 'idle'
                ? `Find products for ${missing.label}`
                : `Refresh products for ${missing.label}`
          }
        >
          {isLoading ? (
            <View style={styles.btnInlineRow}>
              <ActivityIndicator
                size="small"
                color={
                  usePrimaryCtaStyle ? VybeColors.white : VybeColors.obsidian
                }
              />
              <Text
                style={
                  usePrimaryCtaStyle
                    ? styles.findProductsBtnText
                    : styles.refreshProductsBtnText
                }
              >
                Searching catalog...
              </Text>
            </View>
          ) : (
            <View style={styles.btnInlineRow}>
              <AppIcon
                name="search"
                size={14}
                color={
                  usePrimaryCtaStyle
                    ? VybeColors.white
                    : VybeColors.atelierOlive
                }
              />
              <Text
                style={
                  usePrimaryCtaStyle
                    ? styles.findProductsBtnText
                    : styles.refreshProductsBtnText
                }
              >
                {hasLoadedProducts
                  ? 'Refresh Product Search'
                  : 'Tap to Find Products'}
              </Text>
            </View>
          )}
        </Pressable>
      </View>

      {/* Within-budget live products */}
      {viewState.status === 'configured_within_budget' &&
      viewState.products.length > 0 ? (
        <View style={styles.productsList}>
          <Text style={styles.subSectionTag}>
            MATCHING PRODUCTS ({viewState.products.length})
            {viewState.budgetLabel
              ? ` · ${viewState.budgetLabel.toUpperCase()}`
              : ''}
          </Text>
          {viewState.products.map((product, index) =>
            renderProductCard(product, index, false)
          )}
        </View>
      ) : null}

      {/* Above-budget alternatives when zero within-budget products matched */}
      {viewState.status === 'configured_above_budget' &&
      viewState.aboveBudgetAlternatives.length > 0 ? (
        <View style={styles.productsList}>
          <Text style={styles.aboveBudgetHeading}>
            NO MATCHES WITHIN BUDGET — CLOSEST ALTERNATIVES
          </Text>
          {viewState.statusMessage ? (
            <Text style={styles.aboveBudgetSubnote}>
              {viewState.statusMessage}
            </Text>
          ) : null}
          {viewState.aboveBudgetAlternatives.map((product, index) =>
            renderProductCard(product, index, true)
          )}
        </View>
      ) : null}

      {/* Empty, not configured, unavailable, auth, or network feedback */}
      {viewState.status === 'configured_empty' ||
      viewState.status === 'not_configured' ||
      viewState.status === 'unavailable' ||
      viewState.status === 'auth_error' ||
      viewState.status === 'network_error' ? (
        <View style={[styles.noticeCard, statusToneStyle]}>
          <View style={styles.noticeRow}>
            <AppIcon
              name={
                viewState.status === 'auth_error' ||
                viewState.status === 'network_error' ||
                viewState.status === 'unavailable'
                  ? 'warning'
                  : 'info'
              }
              size={16}
              color={
                viewState.status === 'auth_error' ||
                viewState.status === 'network_error'
                  ? VybeColors.error
                  : viewState.status === 'unavailable'
                    ? VybeColors.warning
                    : VybeColors.slateInk
              }
            />
            <Text style={styles.noticeText}>
              {viewState.statusMessage ||
                'Unable to display live products right now.'}
            </Text>
          </View>
          {viewState.canRetry ? (
            <Pressable
              style={({ pressed }) => [
                styles.retryBtn,
                pressed && styles.pressed,
              ]}
              onPress={() => void handleFindProducts()}
              accessibilityRole="button"
              accessibilityLabel={`Retry product search for ${missing.label}`}
            >
              <Text style={styles.retryBtnText}>Retry Search</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {showResultsHeaderDisclaimer ? (
        <Text style={styles.priceDisclaimer}>
          Prices and stock availability are checked when requested and may vary on the retailer&apos;s site.
        </Text>
      ) : null}

      {/* Preserved verified Indian retailer search links */}
      {viewState.searchLinks.length > 0 ? (
        <View style={styles.searchLinksBox}>
          <Text style={styles.searchLinksLabel}>
            RETAILER SEARCH LINKS (OPEN SEARCH PAGE)
          </Text>
          <View style={styles.searchLinksWrap}>
            {viewState.searchLinks.map((link) => (
              <Pressable
                key={`${missing.slot}-${link.retailer}`}
                style={({ pressed }) => [
                  styles.searchLinkPill,
                  pressed && styles.pressed,
                ]}
                onPress={() => void handleOpenExternalUrl(link.url)}
                accessibilityRole="button"
                accessibilityLabel={link.label}
              >
                <Text style={styles.searchLinkText}>{link.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  missingRow: {
    paddingVertical: VybeSpacing.xs,
  },
  missingRowDivider: {
    marginTop: VybeSpacing.sm,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.inputBorder,
  },
  missingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  missingTitle: {
    ...VybeTypeScale.cardTitle,
    fontSize: 14,
    color: VybeColors.ink,
    flex: 1,
  },
  budgetBadge: {
    backgroundColor: VybeColors.sageMist,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  budgetText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
  },
  missingReason: {
    ...VybeTypeScale.bodySmall,
    fontSize: 12.5,
    color: VybeColors.slateInk,
    marginTop: 4,
  },
  requirementTagRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  requirementTagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
    borderWidth: 1,
  },
  requirementTagEssential: {
    backgroundColor: VybeColors.sageMist,
    borderColor: VybeColors.sageBorder,
  },
  requirementTagOptional: {
    backgroundColor: VybeColors.linen,
    borderColor: VybeColors.hairline,
  },
  requirementTagText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 8.5,
    letterSpacing: 0.6,
  },
  requirementTagEssentialText: {
    color: VybeColors.atelierOlive,
  },
  requirementTagOptionalText: {
    color: VybeColors.slateInk,
  },
  buyingTip: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.champagneBronze,
    marginTop: 4,
  },
  lookupActionBar: {
    marginTop: VybeSpacing.sm,
    width: '100%',
  },
  findProductsBtn: {
    minHeight: 42,
    width: '100%',
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.md,
  },
  findProductsBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.white,
  },
  refreshProductsBtn: {
    minHeight: 36,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: VybeSpacing.md,
    alignSelf: 'flex-start',
  },
  refreshProductsBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.atelierOlive,
  },
  btnInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  productsList: {
    marginTop: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  subSectionTag: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
  },
  aboveBudgetHeading: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.warning,
  },
  aboveBudgetSubnote: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
  },
  productCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    gap: VybeSpacing.xs,
  },
  productTopRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  productThumbFrame: {
    width: 64,
    height: 80,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.linen,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  productThumbFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: VybeColors.linen,
  },
  productBody: {
    flex: 1,
    gap: 3,
  },
  productMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  productRetailer: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    flex: 1,
  },
  productBudgetTag: {
    backgroundColor: VybeColors.successBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
  },
  productAboveBudgetTag: {
    backgroundColor: VybeColors.warningBg,
  },
  productNeutralTag: {
    backgroundColor: VybeColors.linen,
  },
  productBudgetTagText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 10,
    color: VybeColors.success,
  },
  productAboveBudgetTagText: {
    color: VybeColors.warning,
  },
  productNeutralTagText: {
    color: VybeColors.slateInk,
  },
  linkTypePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: VybeRadii.xs,
  },
  linkTypeDirectPill: {
    backgroundColor: VybeColors.sageMist,
  },
  linkTypeListingPill: {
    backgroundColor: VybeColors.linen,
  },
  linkTypeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9,
    letterSpacing: 0.4,
  },
  linkTypeDirectText: {
    color: VybeColors.atelierOlive,
  },
  linkTypeListingText: {
    color: VybeColors.slateInk,
  },
  productTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.ink,
    marginTop: 1,
  },
  productBrand: {
    ...VybeTypeScale.caption,
    color: VybeColors.mutedStone,
  },
  productPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: VybeSpacing.sm,
    marginTop: 2,
  },
  productPrice: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 13,
    color: VybeColors.ink,
  },
  productRating: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  buyBtn: {
    minHeight: 38,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: VybeSpacing.md,
  },
  buyBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.white,
  },
  listingBtn: {
    minHeight: 38,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: VybeSpacing.md,
  },
  listingBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  noticeCard: {
    marginTop: VybeSpacing.sm,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    gap: VybeSpacing.xs,
  },
  noticeNeutral: {
    backgroundColor: VybeColors.white,
    borderColor: VybeColors.hairline,
  },
  noticeWarning: {
    backgroundColor: VybeColors.warningBg,
    borderColor: VybeColors.champagneSoft,
  },
  noticeError: {
    backgroundColor: VybeColors.errorBg,
    borderColor: VybeColors.errorBg,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.xs,
  },
  noticeText: {
    flex: 1,
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.ink,
  },
  retryBtn: {
    alignSelf: 'flex-start',
    minHeight: 32,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.white,
  },
  priceDisclaimer: {
    ...VybeTypeScale.caption,
    fontSize: 10.5,
    lineHeight: 15,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.xs,
  },
  searchLinksBox: {
    marginTop: VybeSpacing.sm,
    gap: 6,
  },
  searchLinksLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  searchLinksWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  searchLinkPill: {
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
  },
  searchLinkText: {
    ...VybeTypeScale.caption,
    color: VybeColors.atelierOlive,
  },
  disabledBtn: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.85,
  },
});

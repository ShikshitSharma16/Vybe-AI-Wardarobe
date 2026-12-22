import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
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
import { normalizeDisplayTypos } from '@/utils/assistantPresentation';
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
import { InfoPopover } from './InfoPopover';
import { ToastBanner } from './ToastBanner';
import { VybeButton } from './VybeButton';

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
  const [linkError, setLinkError] = useState<string | null>(null);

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
    setLinkError(null);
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
      setLinkError('This shopping URL is not valid.');
      return;
    }

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        setLinkError(null);
        await Linking.openURL(url);
      } else {
        setLinkError('No browser handler found on this device.');
      }
    } catch {
      setLinkError('Could not open the external shopping page.');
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
                style={styles.productThumbImage}
                contentFit="contain"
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

        <VybeButton
          variant={
            linkPresentation.isDirectMerchantPage ? 'primary' : 'secondary'
          }
          size="compact"
          label={linkPresentation.ctaLabel}
          rightIcon="chevron_right"
          disabled={!validProductUrl}
          onPress={() => void handleOpenExternalUrl(product.productUrl)}
          accessibilityLabel={`${linkPresentation.ctaLabel}: ${product.title}`}
          accessibilityHint={linkPresentation.accessibilityHint}
        />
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

  const infoBodyParts = [
    missing.pairsWithSummary
      ? normalizeDisplayTypos(missing.pairsWithSummary)
      : null,
    missing.reason ? normalizeDisplayTypos(missing.reason) : null,
  ].filter(Boolean);
  const infoBody =
    infoBodyParts.length > 0 ? infoBodyParts.join('\n\n') : null;

  return (
    <View style={[styles.missingRow, showDivider && styles.missingRowDivider]}>
      {/* Row 1: Item Title + ⓘ Info Popover + Max Budget Badge */}
      <View style={styles.missingHeader}>
        <View style={styles.missingTitleGroup}>
          <Text style={styles.missingTitle} numberOfLines={1}>
            {missing.label}
          </Text>
          <InfoPopover
            title={missing.label}
            badge={requirementLabel}
            body={infoBody}
            accessibilityLabel={`Details for ${missing.label}`}
            action={
              <VybeButton
                variant={usePrimaryCtaStyle ? 'primary' : 'secondary'}
                size="compact"
                icon="search"
                label={hasLoadedProducts ? 'Refresh Products' : 'Find Products'}
                loading={isLoading}
                loadingLabel="Searching…"
                disabled={isLoading}
                onPress={() => void handleFindProducts()}
                accessibilityLabel={`Find products for ${missing.label}`}
              />
            }
          />
        </View>
        {viewState.budgetLabel ? (
          <View style={styles.budgetBadge}>
            <Text style={styles.budgetText} numberOfLines={1}>
              {viewState.budgetLabel}
            </Text>
          </View>
        ) : null}
      </View>

      {linkError ? (
        <ToastBanner
          visible
          variant="error"
          title="Unable to Open Link"
          message={linkError}
          onDismiss={() => setLinkError(null)}
          style={styles.linkToast}
        />
      ) : null}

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
            <VybeButton
              variant="primary"
              size="compact"
              icon="refresh"
              label="Retry Search"
              onPress={() => void handleFindProducts()}
              style={styles.refreshBtnAlign}
              accessibilityLabel={`Retry product search for ${missing.label}`}
            />
          ) : null}
        </View>
      ) : null}

      {showResultsHeaderDisclaimer ? (
        <Text style={styles.priceDisclaimer}>
          Live retailer price &amp; stock may vary.
        </Text>
      ) : null}

      {/* Row 2: Compact single-line retailer pills */}
      {viewState.searchLinks.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.searchLinksWrap}
        >
          {viewState.searchLinks.map((link) => {
            const shortLabel = (link.label || link.retailer)
              .replace(/^search on\s+/i, '')
              .replace(/\s+india$/i, '')
              .trim();
            return (
              <Pressable
                key={`${missing.slot}-${link.retailer}`}
                hitSlop={4}
                style={({ pressed }) => [
                  styles.searchLinkPill,
                  pressed && styles.pressed,
                ]}
                onPress={() => void handleOpenExternalUrl(link.url)}
                accessibilityRole="button"
                accessibilityLabel={link.label}
              >
                <Text style={styles.searchLinkText} numberOfLines={1}>
                  {shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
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
  missingTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  missingTitle: {
    ...VybeTypeScale.cardTitle,
    fontSize: 14,
    color: VybeColors.ink,
    flexShrink: 1,
  },
  budgetBadge: {
    backgroundColor: VybeColors.sageMist,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: VybeRadii.pill,
  },
  budgetText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    color: VybeColors.atelierOlive,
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
    fontSize: 12,
    letterSpacing: 0.6,
  },
  requirementTagEssentialText: {
    color: VybeColors.atelierOlive,
  },
  requirementTagOptionalText: {
    color: VybeColors.slateInk,
  },
  linkToast: {
    marginTop: VybeSpacing.xs,
  },
  lookupActionBar: {
    marginTop: VybeSpacing.sm,
    width: '100%',
  },
  fullWidthBtn: {
    width: '100%',
  },
  refreshBtnAlign: {
    alignSelf: 'flex-start',
  },
  productsList: {
    marginTop: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  subSectionTag: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  aboveBudgetHeading: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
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
    gap: VybeSpacing.xs,
  },
  productTopRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
  },
  productThumbFrame: {
    width: 68,
    height: 84,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.white,
    padding: 4,
    overflow: 'hidden',
  },
  productThumbImage: {
    width: '100%',
    height: '100%',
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
    fontSize: 12,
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
    fontSize: 12,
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
    fontSize: 12,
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
  priceDisclaimer: {
    ...VybeTypeScale.caption,
    fontSize: 12,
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
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  searchLinksWrap: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: VybeSpacing.xs,
  },
  searchLinkPill: {
    minHeight: 34,
    justifyContent: 'center',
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
  pressed: {
    opacity: 0.85,
  },
  pairingMetaBox: {
    marginTop: VybeSpacing.xs,
    gap: 2,
  },
  pairingMetaText: {
    ...VybeTypeScale.caption,
    color: VybeColors.atelierOlive,
  },
  pairingReasonText: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
});

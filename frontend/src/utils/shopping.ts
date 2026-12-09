import type {
  CatalogIntegrationResult,
  CatalogProduct,
  EffectiveBudgetInfo,
  MissingLookItem,
  OutfitItemSlot,
  OutfitRecommendation,
  SavedOutfit,
  ShoppingProductsRequest,
  ShoppingProductsResponse,
  ShoppingSearchLink,
} from '../types/vybe';

export const SUPPORTED_SHOPPING_SLOTS = [
  'top',
  'bottom',
  'outerwear',
  'shoes',
  'traditional',
  'accessory',
] as const;

export type SupportedShoppingSlot = (typeof SUPPORTED_SHOPPING_SLOTS)[number];

const MAX_LABEL_LENGTH = 80;
const MAX_PAIRED_COLORS = 4;
const MAX_COLOR_LENGTH = 24;
const CLEAN_COLOR_PATTERN = /^[a-z][a-z\s-]{0,23}$/i;

export type ShoppingUiStatus =
  | 'idle'
  | 'loading'
  | 'configured_within_budget'
  | 'configured_above_budget'
  | 'configured_empty'
  | 'not_configured'
  | 'unavailable'
  | 'auth_error'
  | 'network_error';

export interface ShoppingItemViewState {
  status: ShoppingUiStatus;
  statusMessage: string | null;
  canRetry: boolean;
  budgetLabel: string | null;
  effectiveBudget: EffectiveBudgetInfo | null;
  buyingTip: string | null;
  products: CatalogProduct[];
  aboveBudgetAlternatives: CatalogProduct[];
  searchLinks: ShoppingSearchLink[];
  provider: string | null;
  lastErrorCode: string | null;
}

const CONTROLLED_ERROR_MESSAGES: Record<string, string> = {
  SHOPPING_NOT_CONFIGURED:
    'Live shopping catalog search is not enabled on the server yet. Browse verified retailer links below.',
  SHOPPING_RATE_LIMITED:
    'You have run several product searches in a short time. Please wait a moment or open a retailer search link below.',
  SHOPPING_PROVIDER_RATE_LIMITED:
    'Live shopping search quota is temporarily busy. Use the verified retailer search links below.',
  SHOPPING_PROVIDER_AUTH_ERROR:
    'Live shopping catalog is temporarily unavailable right now. Browse verified retailer links below.',
  SHOPPING_PROVIDER_ERROR:
    'Shopping provider is temporarily unavailable. Use the buying guidance or retailer search links below.',
  SHOPPING_TIMEOUT:
    'Live shopping search timed out. Retry or use the verified retailer search links below.',
  SHOPPING_INVALID_RESPONSE:
    'Received an unreadable catalog response. Try again or use a verified retailer search link below.',
  AUTHENTICATION_REQUIRED:
    'Active user session is required for live shopping search. Browse verified retailer links below.',
};

export const normalizeShoppingSlot = (rawSlot?: string | null): SupportedShoppingSlot => {
  const lower = String(rawSlot || '').trim().toLowerCase();
  const matched = SUPPORTED_SHOPPING_SLOTS.find((slot) => slot === lower);
  return matched || 'accessory';
};

export const sanitizeShoppingLabel = (rawLabel?: string | null): string | undefined => {
  if (typeof rawLabel !== 'string') {
    return undefined;
  }

  const cleaned = rawLabel
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(?:site|inurl|intitle|filetype):/gi, ' ')
    .replace(/[^a-z0-9\s,&/'-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return undefined;
  }

  return cleaned.slice(0, MAX_LABEL_LENGTH).trim() || undefined;
};

export const extractCleanPairedColors = (
  items?: readonly Pick<OutfitItemSlot, 'garment'>[] | null
): string[] => {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }

  const seenLower = new Set<string>();
  const collected: string[] = [];

  for (const slotItem of items) {
    const rawColor = slotItem?.garment?.color;
    if (typeof rawColor !== 'string' || !rawColor.trim()) continue;

    const parts = rawColor.split(/[/,&+|]+/);
    for (const part of parts) {
      const normalized = part.replace(/\s+/g, ' ').trim();
      if (
        !normalized ||
        normalized.length > MAX_COLOR_LENGTH ||
        !CLEAN_COLOR_PATTERN.test(normalized)
      ) {
        continue;
      }

      const lower = normalized.toLowerCase();
      if (seenLower.has(lower)) continue;
      seenLower.add(lower);
      collected.push(normalized);

      if (collected.length >= MAX_PAIRED_COLORS) {
        return collected;
      }
    }
  }

  return collected;
};

export const buildShoppingProductsRequest = ({
  missing,
  occasion,
  items,
}: {
  missing: Pick<MissingLookItem, 'slot' | 'label' | 'searchQuery'>;
  occasion?: string | null;
  items?: readonly Pick<OutfitItemSlot, 'garment'>[] | null;
}): ShoppingProductsRequest => {
  const slot = normalizeShoppingSlot(missing.slot);
  const label = sanitizeShoppingLabel(missing.label);
  const searchQuery = sanitizeShoppingLabel(missing.searchQuery);
  const cleanOccasion =
    typeof occasion === 'string' && occasion.trim().length > 0
      ? occasion.trim()
      : 'Casual';
  const pairedColors = extractCleanPairedColors(items);

  return {
    slot,
    ...(label ? { label } : {}),
    ...(searchQuery ? { searchQuery } : {}),
    occasion: cleanOccasion,
    ...(pairedColors.length > 0 ? { pairedColors } : {}),
  };
};

export const getShoppingItemLookupKey = ({
  outfitKey,
  slot,
  label,
  occasion,
  index,
}: {
  outfitKey?: string | null;
  slot: string;
  label: string;
  occasion?: string | null;
  index: number;
}): string => {
  const safeOutfit = String(outfitKey || 'look').trim();
  const safeOccasion = String(occasion || 'Casual').trim().toLowerCase();
  const safeSlot = normalizeShoppingSlot(slot);
  const safeLabel = String(label || '').trim().toLowerCase();
  return `${safeOutfit}::${safeOccasion}::${safeSlot}::${safeLabel}::${index}`;
};

export const getAlternativeOutfitKey = (
  outfit: Pick<OutfitRecommendation, 'combinationKey' | 'title'>,
  alternativeIndex: number,
  sessionKey?: string | null
): string => {
  const safeSession = String(sessionKey || 'session').trim();
  const baseId =
    typeof outfit?.combinationKey === 'string' && outfit.combinationKey.trim()
      ? outfit.combinationKey.trim()
      : `${String(outfit?.title || 'alt').trim().toLowerCase()}-${alternativeIndex}`;
  return `alt-${safeSession}-${baseId}-${alternativeIndex}`;
};

export const getAlternativeMissingItemLookupKey = ({
  outfit,
  alternativeIndex,
  sessionKey,
  slot,
  label,
  occasion,
  itemIndex,
}: {
  outfit: Pick<OutfitRecommendation, 'combinationKey' | 'title'>;
  alternativeIndex: number;
  sessionKey?: string | null;
  slot: string;
  label: string;
  occasion?: string | null;
  itemIndex: number;
}): string =>
  getShoppingItemLookupKey({
    outfitKey: getAlternativeOutfitKey(outfit, alternativeIndex, sessionKey),
    slot,
    label,
    occasion,
    index: itemIndex,
  });

export const getSavedOutfitKey = (savedId?: string | null): string =>
  `saved-${String(savedId || 'look').trim()}`;

export const mapSavedOutfitToRecommendation = (
  saved: SavedOutfit
): OutfitRecommendation => {
  const populatedItems = Array.isArray(saved.items)
    ? saved.items.filter((item) => item && item.garment)
    : [];
  const items =
    populatedItems.length > 0
      ? populatedItems
      : (Array.isArray(saved.garmentIds) ? saved.garmentIds : [])
          .filter(Boolean)
          .map((garment) => ({
            slot: garment.category,
            garment,
          }));

  const missingItems = Array.isArray(saved.missingItems) ? saved.missingItems : [];
  return {
    combinationKey: getSavedOutfitKey(saved._id),
    title: saved.title,
    occasion: saved.occasion,
    items,
    missingItems,
    purchaseStatus:
      saved.purchaseStatus ??
      (missingItems.length > 0
        ? {
            status: 'required_missing',
            hasRequiredMissing: true,
            hasOptionalWeather: false,
            hasStylingAdditions: false,
            weatherVerified: false,
          }
        : {
            status: 'unverified',
            hasRequiredMissing: false,
            hasOptionalWeather: false,
            hasStylingAdditions: false,
            weatherVerified: false,
          }),
    explanation: saved.explanation || '',
    score: saved.score || 80,
    source: saved.source || 'rule-engine',
  };
};

export const isSafeHttpsExternalUrl = (rawUrl?: string | null): boolean => {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }

  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const filterValidSearchLinks = (
  links?: readonly ShoppingSearchLink[] | null
): ShoppingSearchLink[] => {
  if (!Array.isArray(links)) return [];
  return links.filter(
    (link) =>
      Boolean(link) &&
      typeof link.retailer === 'string' &&
      typeof link.label === 'string' &&
      isSafeHttpsExternalUrl(link.url)
  );
};

export const deriveProductLinkPresentation = (
  product: Pick<CatalogProduct, 'isDirectProductLink' | 'urlType' | 'retailer'>
) => {
  const isDirectMerchantPage =
    product.isDirectProductLink === true && product.urlType === 'direct_product';

  if (isDirectMerchantPage) {
    return {
      isDirectMerchantPage: true,
      sourceBadgeText: 'DIRECT MERCHANT PAGE',
      ctaLabel: 'View Product Page',
      accessibilityHint: `Opens the merchant product page on ${product.retailer}.`,
    };
  }

  return {
    isDirectMerchantPage: false,
    sourceBadgeText: 'GOOGLE SHOPPING / LISTING',
    ctaLabel: 'Open Listing Page',
    accessibilityHint:
      'Opens a shopping listing or search comparison page, not a direct merchant product page.',
  };
};

export const formatProductRatingSummary = (
  product: Pick<CatalogProduct, 'rating' | 'reviews'>
): string | null => {
  const hasValidRating =
    typeof product.rating === 'number' &&
    Number.isFinite(product.rating) &&
    product.rating > 0 &&
    product.rating <= 5;
  const hasValidReviews =
    typeof product.reviews === 'number' &&
    Number.isFinite(product.reviews) &&
    product.reviews >= 0;

  if (!hasValidRating && !hasValidReviews) {
    return null;
  }

  const parts: string[] = [];
  if (hasValidRating && product.rating !== undefined && product.rating !== null) {
    parts.push(`Rating ${product.rating.toFixed(1)}/5`);
  }
  if (hasValidReviews && product.reviews !== undefined && product.reviews !== null) {
    const rounded = Math.round(product.reviews);
    parts.push(`${rounded.toLocaleString('en-IN')} review${rounded === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
};

export const createInitialShoppingViewState = (
  missing: MissingLookItem
): ShoppingItemViewState => {
  const cat = missing.catalogIntegration as
    | (CatalogIntegrationResult & { autoFetched?: boolean })
    | undefined;
  const fallbackBudget = cat?.effectiveBudget || missing.effectiveBudget || null;
  const fallbackBudgetLabel =
    fallbackBudget?.label || cat?.budgetTier || missing.budgetLabel || null;

  if (cat?.autoFetched === true && cat?.integrationStatus === 'configured') {
    return mapShoppingResponseToViewState(
      {
        success: true,
        slot: missing.slot,
        label: missing.label,
        occasion: cat.occasion || 'Casual',
        budgetLabel: fallbackBudgetLabel || '',
        effectiveBudget: fallbackBudget || {
          label: fallbackBudgetLabel || 'Flexible budget',
          tier: missing.budgetTier || 'flexible',
          source: 'tier',
          minInr: null,
          maxInr: null,
        },
        buyingTip: missing.buyingTip || '',
        catalogIntegration: cat,
      },
      missing
    );
  }

  return {
    status: 'idle',
    statusMessage: null,
    canRetry: false,
    budgetLabel: fallbackBudgetLabel,
    effectiveBudget: fallbackBudget,
    buyingTip: missing.buyingTip || null,
    products: [],
    aboveBudgetAlternatives: [],
    searchLinks: filterValidSearchLinks(cat?.searchLinks),
    provider: cat?.provider ?? null,
    lastErrorCode: null,
  };
};

export const mapShoppingResponseToViewState = (
  response: ShoppingProductsResponse,
  missingFallback: MissingLookItem
): ShoppingItemViewState => {
  const cat: Partial<CatalogIntegrationResult> = response.catalogIntegration || {};
  const fallbackCat = missingFallback.catalogIntegration;

  const effectiveBudget =
    cat.effectiveBudget ||
    response.effectiveBudget ||
    fallbackCat?.effectiveBudget ||
    missingFallback.effectiveBudget ||
    null;

  const budgetLabel =
    effectiveBudget?.label ||
    cat.budgetTier ||
    response.budgetLabel ||
    missingFallback.budgetLabel ||
    null;

  const buyingTip = response.buyingTip || missingFallback.buyingTip || null;

  const responseLinks = filterValidSearchLinks(cat.searchLinks);
  const searchLinks =
    responseLinks.length > 0
      ? responseLinks
      : filterValidSearchLinks(fallbackCat?.searchLinks);

  const withinBudgetProducts = Array.isArray(cat.products) ? cat.products : [];
  const aboveBudgetAlternatives = Array.isArray(cat.aboveBudgetAlternatives)
    ? cat.aboveBudgetAlternatives
    : [];

  if (cat.integrationStatus === 'not_configured') {
    return {
      status: 'not_configured',
      statusMessage: CONTROLLED_ERROR_MESSAGES.SHOPPING_NOT_CONFIGURED,
      canRetry: false,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: null,
      lastErrorCode: cat.errorCode || 'SHOPPING_NOT_CONFIGURED',
    };
  }

  if (cat.integrationStatus === 'unavailable') {
    const safeCode =
      typeof cat.errorCode === 'string' && CONTROLLED_ERROR_MESSAGES[cat.errorCode]
        ? cat.errorCode
        : 'SHOPPING_PROVIDER_ERROR';

    return {
      status: 'unavailable',
      statusMessage: CONTROLLED_ERROR_MESSAGES[safeCode],
      canRetry: safeCode !== 'SHOPPING_PROVIDER_AUTH_ERROR',
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: null,
      lastErrorCode: safeCode,
    };
  }

  if (withinBudgetProducts.length > 0) {
    return {
      status: 'configured_within_budget',
      statusMessage:
        typeof cat.note === 'string' && cat.note.trim()
          ? cat.note.trim()
          : budgetLabel
            ? `Showing verified products within ${budgetLabel}.`
            : 'Showing verified matching products.',
      canRetry: false,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: withinBudgetProducts,
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: cat.provider ?? null,
      lastErrorCode: null,
    };
  }

  if (aboveBudgetAlternatives.length > 0) {
    return {
      status: 'configured_above_budget',
      statusMessage:
        typeof cat.note === 'string' && cat.note.trim()
          ? cat.note.trim()
          : budgetLabel
            ? `No verified products matched within ${budgetLabel}. Showing closest above-budget options.`
            : 'No within-budget matches found. Showing closest alternatives with actual prices.',
      canRetry: false,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives,
      searchLinks,
      provider: cat.provider ?? null,
      lastErrorCode: null,
    };
  }

  return {
    status: 'configured_empty',
    statusMessage:
      typeof cat.note === 'string' && cat.note.trim()
        ? cat.note.trim()
        : 'No verified matching products were returned right now. Try a verified retailer search link below.',
    canRetry: true,
    budgetLabel,
    effectiveBudget,
    buyingTip,
    products: [],
    aboveBudgetAlternatives: [],
    searchLinks,
    provider: cat.provider ?? null,
    lastErrorCode: null,
  };
};

type ErrorLikePayload = {
  status?: number;
  code?: string;
  data?: unknown;
  message?: string;
};

const isShoppingResponsePayload = (
  value: unknown
): value is Partial<ShoppingProductsResponse> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const mapShoppingErrorToViewState = (
  error: unknown,
  missingFallback: MissingLookItem,
  previousState?: ShoppingItemViewState | null
): ShoppingItemViewState => {
  const base = previousState || createInitialShoppingViewState(missingFallback);
  const errObj =
    error && typeof error === 'object' ? (error as ErrorLikePayload) : {};
  const payload = isShoppingResponsePayload(errObj.data) ? errObj.data : null;

  const payloadLinks = filterValidSearchLinks(
    payload?.catalogIntegration?.searchLinks
  );
  const searchLinks =
    payloadLinks.length > 0
      ? payloadLinks
      : base.searchLinks.length > 0
        ? base.searchLinks
        : filterValidSearchLinks(missingFallback.catalogIntegration?.searchLinks);

  const effectiveBudget =
    payload?.catalogIntegration?.effectiveBudget ||
    payload?.effectiveBudget ||
    base.effectiveBudget ||
    null;
  const budgetLabel =
    effectiveBudget?.label ||
    payload?.budgetLabel ||
    base.budgetLabel ||
    null;
  const buyingTip = payload?.buyingTip || base.buyingTip || null;

  const status = typeof errObj.status === 'number' ? errObj.status : 0;
  const code =
    typeof errObj.code === 'string'
      ? errObj.code
      : typeof payload?.code === 'string'
        ? payload.code
        : undefined;

  if (status === 401 || code === 'AUTHENTICATION_REQUIRED') {
    return {
      ...base,
      status: 'auth_error',
      statusMessage: CONTROLLED_ERROR_MESSAGES.AUTHENTICATION_REQUIRED,
      canRetry: false,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: null,
      lastErrorCode: 'AUTHENTICATION_REQUIRED',
    };
  }

  if (status === 429 || code === 'SHOPPING_RATE_LIMITED') {
    const retrySeconds =
      typeof payload?.retryAfterSeconds === 'number' &&
      Number.isFinite(payload.retryAfterSeconds) &&
      payload.retryAfterSeconds > 0
        ? Math.ceil(payload.retryAfterSeconds)
        : null;

    return {
      ...base,
      status: 'unavailable',
      statusMessage: retrySeconds
        ? `Too many shopping searches right now. Try again in about ${retrySeconds}s, or use the retailer search links below.`
        : CONTROLLED_ERROR_MESSAGES.SHOPPING_RATE_LIMITED,
      canRetry: true,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: null,
      lastErrorCode: 'SHOPPING_RATE_LIMITED',
    };
  }

  if (status === 400 || code === 'INVALID_SHOPPING_REQUEST') {
    return {
      ...base,
      status: 'network_error',
      statusMessage:
        'This missing item could not be queried automatically. Open one of the verified retailer search links below.',
      canRetry: false,
      budgetLabel,
      effectiveBudget,
      buyingTip,
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      provider: null,
      lastErrorCode: 'INVALID_SHOPPING_REQUEST',
    };
  }

  return {
    ...base,
    status: 'network_error',
    statusMessage:
      'Could not reach the shopping service right now. Check your connection and retry, or open a verified retailer link below.',
    canRetry: true,
    budgetLabel,
    effectiveBudget,
    buyingTip,
    products: [],
    aboveBudgetAlternatives: [],
    searchLinks,
    provider: null,
    lastErrorCode: status >= 500 ? 'SHOPPING_SERVER_ERROR' : 'SHOPPING_NETWORK_ERROR',
  };
};

export interface OutfitShoppingPresentation {
  displayMissingItems: MissingLookItem[];
  requiredItems: MissingLookItem[];
  optionalWeatherItems: MissingLookItem[];
  stylingItems: MissingLookItem[];
  effectiveStatus:
    | 'covered'
    | 'required_missing'
    | 'optional_available'
    | 'styling_optional'
    | 'unverified';
  shouldRenderCta: boolean;
  suppressionReason: string | null;
  emptyHeadline: string;
  emptyMessage: string;
  normalizedMissingCount: number;
  weatherMissingCount: number;
}

const resolveItemRequirementType = (
  item: Pick<MissingLookItem, 'requirementType' | 'weatherGap' | 'importance' | 'priority'>
): 'essential' | 'weather_required' | 'optional_weather' | 'styling_improvement' => {
  if (
    item.requirementType === 'essential' ||
    item.requirementType === 'weather_required' ||
    item.requirementType === 'optional_weather' ||
    item.requirementType === 'styling_improvement'
  ) {
    return item.requirementType;
  }
  const isWeatherGap = Boolean(item.weatherGap);
  const isEssential = item.importance === 'essential' || item.priority === 'high';
  if (isWeatherGap) {
    return isEssential ? 'weather_required' : 'optional_weather';
  }
  return isEssential ? 'essential' : 'styling_improvement';
};

export const resolveOutfitShoppingPresentation = (
  outfit?: Pick<
    OutfitRecommendation,
    'missingItems' | 'weatherGuidance' | 'purchaseStatus'
  > | null
): OutfitShoppingPresentation => {
  const rawMissing = Array.isArray(outfit?.missingItems) ? outfit!.missingItems : [];
  const wgEssentials = Array.isArray(outfit?.weatherGuidance?.missingEssentials)
    ? outfit!.weatherGuidance!.missingEssentials
    : [];
  const wgOptional = Array.isArray(outfit?.weatherGuidance?.missingOptional)
    ? outfit!.weatherGuidance!.missingOptional
    : [];

  const displayMissingItems: MissingLookItem[] = [];
  const indexByLabel = new Map<string, number>();

  const rank: Record<string, number> = {
    essential: 4,
    weather_required: 3,
    optional_weather: 2,
    styling_improvement: 1,
  };

  const registerItem = (
    rawItem: MissingLookItem,
    fallbackMeta?: { weatherGap: boolean; importance: 'essential' | 'optional' }
  ) => {
    if (!rawItem || !rawItem.label) return;
    const normLabel = String(rawItem.label).trim().toLowerCase();
    if (!normLabel) return;

    const weatherGap = Boolean(rawItem.weatherGap ?? fallbackMeta?.weatherGap);
    const importance: 'essential' | 'optional' =
      rawItem.importance ||
      fallbackMeta?.importance ||
      (rawItem.priority === 'high' ? 'essential' : 'optional');
    const requirementType = resolveItemRequirementType({
      ...rawItem,
      weatherGap,
      importance,
    });

    const normalizedItem: MissingLookItem = {
      ...rawItem,
      weatherGap,
      importance,
      requirementType,
    };

    const existingIdx = indexByLabel.get(normLabel);
    if (existingIdx !== undefined) {
      const existing = displayMissingItems[existingIdx];
      const existingRank = rank[resolveItemRequirementType(existing)] || 0;
      const nextRank = rank[requirementType] || 0;
      if (nextRank > existingRank) {
        displayMissingItems[existingIdx] = {
          ...existing,
          ...normalizedItem,
          requirementType,
        };
      }
      return;
    }

    indexByLabel.set(normLabel, displayMissingItems.length);
    displayMissingItems.push(normalizedItem);
  };

  for (const item of rawMissing) {
    registerItem(item);
  }
  for (const ess of wgEssentials) {
    registerItem(ess, { weatherGap: true, importance: 'essential' });
  }
  for (const opt of wgOptional) {
    registerItem(opt, { weatherGap: true, importance: 'optional' });
  }

  const requiredItems = displayMissingItems.filter((item) => {
    const req = resolveItemRequirementType(item);
    return req === 'essential' || req === 'weather_required';
  });
  const optionalWeatherItems = displayMissingItems.filter(
    (item) => resolveItemRequirementType(item) === 'optional_weather'
  );
  const stylingItems = displayMissingItems.filter(
    (item) => resolveItemRequirementType(item) === 'styling_improvement'
  );

  const isWeatherVerified = Boolean(
    outfit?.weatherGuidance || outfit?.purchaseStatus?.weatherVerified
  );

  let effectiveStatus: OutfitShoppingPresentation['effectiveStatus'] = 'covered';
  let shouldRenderCta = false;
  let suppressionReason: string | null = 'all_required_and_weather_covered';
  let emptyHeadline = 'NO ADDITIONAL PURCHASE NEEDED';
  let emptyMessage =
    'Your wardrobe already covers the pieces needed for this outfit and current conditions.';

  if (requiredItems.length > 0) {
    effectiveStatus = 'required_missing';
    shouldRenderCta = true;
    suppressionReason = null;
    emptyHeadline = 'REQUIRED ITEMS UNAVAILABLE';
    emptyMessage =
      'One or more required outfit or weather items are missing from your wardrobe.';
  } else if (optionalWeatherItems.length > 0) {
    effectiveStatus = 'optional_available';
    shouldRenderCta = true;
    suppressionReason = null;
    emptyHeadline = 'OPTIONAL WEATHER SUGGESTIONS AVAILABLE';
    emptyMessage =
      'Optional weather-suited additions are unavailable in your wardrobe.';
  } else if (stylingItems.length > 0) {
    effectiveStatus = 'styling_optional';
    shouldRenderCta = true;
    suppressionReason = null;
    emptyHeadline = 'OPTIONAL STYLING ADDITIONS AVAILABLE';
    emptyMessage =
      'Optional styling additions are suggested to elevate this outfit.';
  } else if (!isWeatherVerified) {
    effectiveStatus = 'unverified';
    shouldRenderCta = false;
    suppressionReason = 'core_owned_weather_unverified';
    emptyHeadline = outfit?.purchaseStatus?.headline || 'CORE OUTFIT COVERED';
    emptyMessage =
      outfit?.purchaseStatus?.message ||
      'Your wardrobe covers the core outfit garments. Weather-specific layers and accessories could not be verified without active weather conditions.';
  }

  return {
    displayMissingItems,
    requiredItems,
    optionalWeatherItems,
    stylingItems,
    effectiveStatus,
    shouldRenderCta,
    suppressionReason,
    emptyHeadline,
    emptyMessage,
    normalizedMissingCount: rawMissing.length,
    weatherMissingCount: wgEssentials.length + wgOptional.length,
  };
};

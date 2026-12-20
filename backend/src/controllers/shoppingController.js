import { getOrCreateUserProfile } from '../services/personalizationService.js';
import { SUPPORTED_OCCASIONS } from '../services/recommendationEngine.js';
import {
  SUPPORTED_BUDGET_CATEGORIES,
  buildRetailerSearchLinks,
  fetchApprovedCatalogProducts,
  getBuyingGuidanceForSlot,
  resolveEffectiveBudget,
} from '../services/shoppingService.js';
import {
  checkShoppingUserRateLimit,
  searchSerpApiShoppingProducts,
} from '../services/catalogProviderService.js';

const MAX_LABEL_LENGTH = 80;
const MAX_PAIRED_COLORS = 4;
const MAX_COLOR_LENGTH = 24;
const ALLOWED_LABEL_PATTERN = /^[a-z0-9\s,&/'-]+$/i;
const ALLOWED_COLOR_PATTERN = /^[a-z\s-]+$/i;
const QUERY_INJECTION_PATTERN =
  /(?:https?:\/\/|\bsite:|\binurl:|\bintitle:|\bfiletype:|[{}<>\\$;`|])/i;

const DEFAULT_LABEL_BY_SLOT = {
  top: 'Shirt or Top',
  bottom: 'Trousers or Bottom',
  outerwear: 'Blazer or Jacket',
  shoes: 'Versatile Footwear',
  traditional: 'Traditional Outfit',
  accessory: 'Tie or Watch',
  belt: 'Leather Belt',
  bracelet: 'Minimalist Bracelet',
  'pocket-square': 'Silk Pocket Square',
  fragrance: 'Eau de Parfum',
};

const OCCASION_BY_LOWER = new Map(
  SUPPORTED_OCCASIONS.map((occ) => [occ.toLowerCase(), occ])
);

const validateAndSanitizeShoppingInput = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      message: 'Request body must be a JSON object specifying a shopping slot.',
    };
  }

  const rawSlot = typeof body.slot === 'string' ? body.slot.trim().toLowerCase() : '';
  if (!rawSlot || !SUPPORTED_BUDGET_CATEGORIES.includes(rawSlot)) {
    return {
      ok: false,
      message: `slot must be one of: ${SUPPORTED_BUDGET_CATEGORIES.join(', ')}.`,
    };
  }

  let occasion = 'Casual';
  if (body.occasion !== undefined && body.occasion !== null) {
    if (typeof body.occasion !== 'string' || !body.occasion.trim()) {
      return {
        ok: false,
        message: 'occasion must be a valid supported occasion name.',
      };
    }
    const matchedOccasion = OCCASION_BY_LOWER.get(body.occasion.trim().toLowerCase());
    if (!matchedOccasion) {
      return {
        ok: false,
        message: `Unsupported occasion. Supported values: ${SUPPORTED_OCCASIONS.join(', ')}.`,
      };
    }
    occasion = matchedOccasion;
  }

  let label = DEFAULT_LABEL_BY_SLOT[rawSlot] || rawSlot;
  if (body.label !== undefined && body.label !== null) {
    if (typeof body.label !== 'string') {
      return {
        ok: false,
        message: 'label must be a plain-text clothing item description.',
      };
    }
    const trimmedLabel = body.label.replace(/\s+/g, ' ').trim();
    if (trimmedLabel.length > MAX_LABEL_LENGTH) {
      return {
        ok: false,
        message: `label must be ${MAX_LABEL_LENGTH} characters or fewer.`,
      };
    }
    if (trimmedLabel.length > 0) {
      if (
        QUERY_INJECTION_PATTERN.test(trimmedLabel) ||
        !ALLOWED_LABEL_PATTERN.test(trimmedLabel)
      ) {
        return {
          ok: false,
          message: 'label contains unsupported characters or search operators.',
        };
      }
      label = trimmedLabel;
    }
  }

  let searchQuery = null;
  if (body.searchQuery !== undefined && body.searchQuery !== null) {
    if (typeof body.searchQuery !== 'string') {
      return {
        ok: false,
        message: 'searchQuery must be a plain-text search query.',
      };
    }
    const trimmedSearchQuery = body.searchQuery.replace(/\s+/g, ' ').trim();
    if (trimmedSearchQuery.length > MAX_LABEL_LENGTH) {
      return {
        ok: false,
        message: `searchQuery must be ${MAX_LABEL_LENGTH} characters or fewer.`,
      };
    }
    if (trimmedSearchQuery.length > 0) {
      if (
        QUERY_INJECTION_PATTERN.test(trimmedSearchQuery) ||
        !ALLOWED_LABEL_PATTERN.test(trimmedSearchQuery)
      ) {
        return {
          ok: false,
          message: 'searchQuery contains unsupported characters or search operators.',
        };
      }
      searchQuery = trimmedSearchQuery;
    }
  }

  let pairedColors = [];
  if (body.pairedColors !== undefined && body.pairedColors !== null) {
    if (!Array.isArray(body.pairedColors)) {
      return {
        ok: false,
        message: 'pairedColors must be an array of color names.',
      };
    }
    if (body.pairedColors.length > MAX_PAIRED_COLORS) {
      return {
        ok: false,
        message: `pairedColors may include at most ${MAX_PAIRED_COLORS} colors.`,
      };
    }
    const normalizedColors = [];
    for (const rawColor of body.pairedColors) {
      if (typeof rawColor !== 'string') {
        return {
          ok: false,
          message: 'Each pairedColors entry must be a color string.',
        };
      }
      const cleanColor = rawColor.replace(/\s+/g, ' ').trim();
      if (!cleanColor) continue;
      if (
        cleanColor.length > MAX_COLOR_LENGTH ||
        !ALLOWED_COLOR_PATTERN.test(cleanColor)
      ) {
        return {
          ok: false,
          message: 'pairedColors contains an invalid color value.',
        };
      }
      normalizedColors.push(cleanColor);
    }
    pairedColors = normalizedColors;
  }

  return {
    ok: true,
    value: {
      slot: rawSlot,
      label,
      searchQuery,
      occasion,
      pairedColors,
    },
  };
};

let loadProfileOverride = null;
export const setShoppingProfileLoaderForTests = (fn) => {
  loadProfileOverride = typeof fn === 'function' ? fn : null;
};
export const resetShoppingProfileLoaderForTests = () => {
  loadProfileOverride = null;
};

/**
 * POST /api/shopping/products
 *
 * On-demand live product lookup for a single missing wardrobe slot.
 * Strictly binds to req.userId, resolves budget solely from UserProfile,
 * enforces per-user rate limiting, and always preserves retailer search-link fallbacks.
 */
export const searchMissingItemProducts = async (req, res) => {
  try {
    const authenticatedUserId =
      typeof req.userId === 'string' ? req.userId.trim() : '';
    if (!authenticatedUserId) {
      return res.status(401).json({
        success: false,
        code: 'AUTHENTICATION_REQUIRED',
        message: 'Authenticated user context is required for live shopping lookups.',
      });
    }

    const validation = validateAndSanitizeShoppingInput(req.body);
    if (!validation.ok) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_SHOPPING_REQUEST',
        message: validation.message,
      });
    }

    const { slot, label, searchQuery, occasion, pairedColors } = validation.value;

    // Never trust client-supplied userId or client budget overrides
    const loadProfileFn = loadProfileOverride || getOrCreateUserProfile;
    const profile = await loadProfileFn(authenticatedUserId);

    const budgetPreference = profile?.budgetPreference || '2000-5000';
    const overallBudgetInr = profile?.overallBudgetInr ?? null;
    const categoryBudgetsInr = profile?.categoryBudgetsInr ?? null;

    const rateCheck = checkShoppingUserRateLimit(authenticatedUserId);
    if (!rateCheck.allowed) {
      const effectiveBudget = resolveEffectiveBudget({
        budgetPreference,
        overallBudgetInr,
        categoryBudgetsInr,
        slot,
      });
      const fallbackSearchLinks = buildRetailerSearchLinks({
        slot,
        label,
        occasion,
        pairedColors,
        effectiveBudget,
      });
      return res.status(429).json({
        success: false,
        code: 'SHOPPING_RATE_LIMITED',
        message:
          'Too many shopping product lookups in a short time. Use the retailer search links below or wait a moment.',
        retryAfterSeconds: Math.ceil(rateCheck.retryAfterMs / 1000),
        slot,
        label,
        occasion,
        budgetLabel: effectiveBudget.label,
        effectiveBudget,
        buyingTip: getBuyingGuidanceForSlot(slot, occasion, label),
        catalogIntegration: {
          integrationStatus: 'unavailable',
          provider: null,
          errorCode: 'SHOPPING_RATE_LIMITED',
          slot,
          occasion,
          budgetTier: effectiveBudget.label,
          effectiveBudget,
          budgetStatus: 'provider_unavailable',
          products: [],
          aboveBudgetAlternatives: [],
          searchLinks: fallbackSearchLinks,
          note: 'Too many shopping product lookups in a short time. Use the buying guidance or retailer search links below.',
        },
      });
    }

    const catalogIntegration = await fetchApprovedCatalogProducts({
      slot,
      label,
      searchQuery,
      occasion,
      pairedColors,
      budgetPreference,
      overallBudgetInr,
      categoryBudgetsInr,
      excludeTitles:
        slot === 'fragrance'
          ? profile?.fragrancePreferences?.ownedFragrances || []
          : [],
      avoidTerms:
        slot === 'fragrance'
          ? profile?.fragrancePreferences?.avoidNotes || []
          : [],
      catalogFetcher: ({
        slot: fSlot,
        label: fLabel,
        occasion: fOccasion,
        query,
        fallbackQuery,
        effectiveBudget,
      }) =>
        searchSerpApiShoppingProducts({
          slot: fSlot,
          label: fLabel,
          occasion: fOccasion,
          query,
          fallbackQuery,
          effectiveBudget,
        }),
    });

    return res.status(200).json({
      success: true,
      slot,
      label,
      occasion,
      budgetLabel: catalogIntegration.budgetTier,
      effectiveBudget: catalogIntegration.effectiveBudget,
      buyingTip: getBuyingGuidanceForSlot(slot, occasion, label),
      catalogIntegration,
    });
  } catch (error) {
    console.error('[vybe:shopping]', {
      operation: 'searchMissingItemProducts',
      code: 'SHOPPING_ENDPOINT_ERROR',
      name: error?.name || 'Error',
    });
    return res.status(500).json({
      success: false,
      code: 'SHOPPING_ENDPOINT_ERROR',
      message: 'Unable to retrieve shopping recommendations right now.',
    });
  }
};


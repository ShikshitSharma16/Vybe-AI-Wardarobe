/**
 * Budget-Aware Shopping Suggestions Service
 *
 * Identifies missing wardrobe items, builds INR budget constraints (tier,
 * overall custom cap, or per-category cap), validates external retailer product
 * URLs & prices strictly when an approved catalog provider is connected,
 * and falls back cleanly to transparent search links + static guidance without
 * ever fabricating demo products, prices, ratings, or fake direct URLs.
 */

export const BUDGET_TIER_LABELS = {
  'under-2000': 'Under ₹2,000',
  '2000-5000': '₹2,000–₹5,000',
  '5000-plus': '₹5,000+',
  flexible: 'Flexible budget',
};

export const SUPPORTED_BUDGET_CATEGORIES = [
  'top',
  'bottom',
  'outerwear',
  'shoes',
  'traditional',
  'accessory',
];

export const INDIAN_SHOPPING_RETAILERS = [
  { key: 'amazon-in', name: 'Amazon India', host: 'www.amazon.in' },
  { key: 'flipkart', name: 'Flipkart', host: 'www.flipkart.com' },
  { key: 'myntra', name: 'Myntra', host: 'www.myntra.com' },
  { key: 'ajio', name: 'Ajio', host: 'www.ajio.com' },
];

const RETAILER_PRIORITY_MAP = new Map([
  ['amazon india', 4],
  ['amazon.in', 4],
  ['flipkart', 3],
  ['myntra', 3],
  ['ajio', 2],
]);

const SLOT_KEYWORDS_FOR_RELEVANCE = {
  shoes: ['shoe', 'shoes', 'oxford', 'derby', 'derbies', 'loafer', 'loafers', 'sneaker', 'sneakers', 'trainer', 'running', 'boot', 'boots', 'jutti', 'mojari', 'footwear'],
  outerwear: ['blazer', 'coat', 'jacket', 'bandhgala', 'nehru jacket', 'overshirt', 'waistcoat', 'bomber'],
  accessory: ['tie', 'necktie', 'watch', 'belt', 'pocket square', 'cufflink', 'cufflinks'],
  top: ['shirt', 't-shirt', 'tshirt', 'tee', 'polo', 'oxford', 'kurta', 'blouse', 'top'],
  bottom: ['trouser', 'trousers', 'pant', 'pants', 'chino', 'chinos', 'jean', 'jeans', 'trackpant', 'trackpants', 'jogger', 'joggers', 'short', 'shorts'],
  traditional: ['kurta', 'sherwani', 'ethnic', 'bandhgala', 'saree', 'traditional'],
};

const BUYING_GUIDANCE_BY_SLOT = {
  shoes: {
    Formal:
      'Look for classic black or dark-brown Oxford or Derby shoes in matte leather or clean faux leather.',
    Interview:
      'Closed-toe black or dark-brown Derby or Oxford shoes keep the look crisp and professional.',
    Office:
      'Loafers or clean Derby shoes in brown, tan, or black pair well with both trousers and chinos.',
    Wedding:
      'Polished loafers, brogues, or embroidered juttis/mojaris (for traditional looks) elevate festive outfits.',
    Party:
      'Chelsea boots, sleek loafers, or minimalist clean sneakers complement evening looks.',
    Gym:
      'Look for cushioned athletic training or running shoes with breathable mesh and stable grip.',
    default:
      'Versatile white minimalist sneakers or neutral loafers work across most everyday outfits.',
  },
  outerwear: {
    Formal:
      'A structured single-breasted blazer in navy, charcoal, or black immediately sharpens formalwear.',
    Interview:
      'A tailored navy or charcoal blazer creates a confident, polished first impression.',
    Office:
      'A lightweight navy, olive, or grey blazer or overshirt adds structure without feeling stiff.',
    Wedding:
      'A tailored blazer, Nehru jacket, or structured bandhgala layers cleanly over festive wear.',
    Party:
      'A textured blazer, bomber, or clean denim/leather jacket adds evening depth.',
    default:
      'An olive, navy, or charcoal lightweight jacket layers easily across seasons.',
  },
  accessory: {
    Formal:
      'A dark silk tie, matching leather belt, and a subtle pocket square complete a formal suit or blazer.',
    Interview:
      'A solid or subtly textured navy/burgundy tie and matching leather belt keep focus on your presentation.',
    Wedding:
      'A pocket square, classic watch, or subtle lapel pin ties festive colors together.',
    default:
      'A classic leather belt and minimalist watch anchor the outfit cleanly.',
  },
  bottom: {
    Formal:
      'Choose tailored wool or cotton-blend dress trousers in charcoal, navy, or black.',
    Interview:
      'Cleanly pressed charcoal or navy tailored trousers project confidence and professionalism.',
    Office:
      'Tailored chinos or pleated/flat-front trousers in navy, charcoal, beige, or olive pair effortlessly with shirts.',
    Wedding:
      'Pair tailored formal trousers or matching ethnic bottoms depending on the ceremony dress code.',
    Gym:
      'Look for breathable trackpants, joggers, or athletic shorts with stretch for unrestricted movement.',
    default:
      'Tailored neutral trousers (navy, charcoal, or beige) or dark clean-wash jeans form a versatile base.',
  },
  top: {
    Formal:
      'A crisp long-sleeve Oxford, poplin, or twill dress shirt in white or pale blue is a formal staple.',
    Interview:
      'A well-fitted plain white or light-blue button-down dress shirt keeps the focus professional.',
    Office:
      'A crisp button-down shirt or structured polo in solid or subtle checks works across office settings.',
    Gym:
      'Look for a moisture-wicking athletic t-shirt or breathable cotton training tee.',
    default:
      'A crisp white or light-blue Oxford/poplin shirt pairs effortlessly across casual and formal settings.',
  },
  traditional: {
    Wedding:
      'A tailored kurta-pyjama set, bandhgala, or festive ethnic ensemble suits wedding celebrations.',
    default:
      'Consider adding a classic kurta or festive ethnic outfit for traditional celebrations.',
  },
};

export const formatInrPrice = (amount) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
};

const readCategoryBudgetValue = (categoryBudgetsInr, slot) => {
  if (!categoryBudgetsInr || !slot) return null;
  const key = String(slot).trim().toLowerCase();
  const raw =
    typeof categoryBudgetsInr.get === 'function'
      ? categoryBudgetsInr.get(key)
      : categoryBudgetsInr[key];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
    ? Math.round(raw)
    : null;
};

export const resolveEffectiveBudget = ({
  budgetPreference = '2000-5000',
  overallBudgetInr = null,
  categoryBudgetsInr = null,
  slot = null,
} = {}) => {
  const categoryMax = readCategoryBudgetValue(categoryBudgetsInr, slot);
  if (categoryMax !== null) {
    return {
      source: 'category',
      tier: budgetPreference,
      minInr: null,
      maxInr: categoryMax,
      label: `Max ${formatInrPrice(categoryMax)} (${slot})`,
    };
  }

  if (
    typeof overallBudgetInr === 'number' &&
    Number.isFinite(overallBudgetInr) &&
    overallBudgetInr > 0
  ) {
    const rounded = Math.round(overallBudgetInr);
    return {
      source: 'overall',
      tier: budgetPreference,
      minInr: null,
      maxInr: rounded,
      label: `Max ${formatInrPrice(rounded)}`,
    };
  }

  if (budgetPreference === 'under-2000') {
    return {
      source: 'tier',
      tier: 'under-2000',
      minInr: null,
      maxInr: 2000,
      label: BUDGET_TIER_LABELS['under-2000'],
    };
  }
  if (budgetPreference === '2000-5000') {
    return {
      source: 'tier',
      tier: '2000-5000',
      minInr: null,
      maxInr: 5000,
      label: BUDGET_TIER_LABELS['2000-5000'],
    };
  }
  if (budgetPreference === '5000-plus') {
    return {
      source: 'tier',
      tier: '5000-plus',
      minInr: 5000,
      maxInr: null,
      label: BUDGET_TIER_LABELS['5000-plus'],
    };
  }

  return {
    source: 'tier',
    tier: 'flexible',
    minInr: null,
    maxInr: null,
    label: BUDGET_TIER_LABELS.flexible,
  };
};

/**
 * Strictly validates an external product/search URL and classifies it:
 * - 'direct_product': valid HTTPS deep product-detail page
 * - 'search_link': valid HTTPS search-results URL
 * - 'invalid': missing, non-HTTPS, malformed, or generic retailer homepage
 */
export const validateAndClassifyShoppingUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const full = parsed.toString();

  // Reject generic homepages (e.g. https://www.amazon.in/ or https://www.myntra.com)
  if ((path === '' || path === '/') && !parsed.search) {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  // Known search-result URL patterns
  if (
    (host.includes('amazon.') && (path === '/s' || path.startsWith('/s/'))) ||
    (host.includes('flipkart.') && path.startsWith('/search')) ||
    (host.includes('ajio.') && path.startsWith('/search')) ||
    (host.includes('google.') && path.startsWith('/search')) ||
    parsed.searchParams.has('k') ||
    parsed.searchParams.has('q') ||
    parsed.searchParams.has('rawQuery')
  ) {
    return { valid: true, urlType: 'search_link', normalizedUrl: full };
  }

  // Verified direct retailer PDP patterns
  if (host.includes('amazon.') && (/\/dp\/[a-z0-9]{8,}/i.test(path) || /\/gp\/product\/[a-z0-9]{8,}/i.test(path))) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }
  if (host.includes('flipkart.') && (path.includes('/p/') || parsed.searchParams.has('pid'))) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }
  if (host.includes('myntra.') && /\/\d+\/buy/i.test(path)) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }
  if (host.includes('ajio.') && path.includes('/p/')) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }

  // Non-homepage deep product path on other HTTPS retailers
  const segments = path.split('/').filter(Boolean);
  if (segments.length >= 2) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }

  return { valid: false, urlType: 'invalid', normalizedUrl: null };
};

export const buildRetailerSearchQuery = ({
  slot,
  label,
  occasion,
}) => {
  const baseLabel = (label || slot || 'clothing').trim();
  const occasionHint =
    occasion &&
    !baseLabel.toLowerCase().includes(occasion.toLowerCase()) &&
    !['Other', 'Casual'].includes(occasion)
      ? `${occasion} `
      : '';
  return `${occasionHint}${baseLabel}`.replace(/\s+/g, ' ').trim();
};

/**
 * Generates transparent shopping SEARCH links (explicitly labeled as search links,
 * NEVER disguised as direct product pages or carrying fake prices/ratings).
 */
export const buildRetailerSearchLinks = ({
  slot,
  label,
  occasion,
  pairedColors = [],
  effectiveBudget = null,
}) => {
  const queryText = buildRetailerSearchQuery({
    slot,
    label,
    occasion,
    pairedColors,
  });
  const encodedQuery = encodeURIComponent(queryText);

  const priceMaxParam =
    effectiveBudget?.maxInr && effectiveBudget.maxInr > 0
      ? Math.round(effectiveBudget.maxInr)
      : null;

  return [
    {
      retailer: 'Amazon India',
      label: `Search on Amazon India`,
      query: queryText,
      url: `https://www.amazon.in/s?k=${encodedQuery}${priceMaxParam ? `&high-price=${priceMaxParam}` : ''}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Flipkart',
      label: `Search on Flipkart`,
      query: queryText,
      url: `https://www.flipkart.com/search?q=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Myntra',
      label: `Search on Myntra`,
      query: queryText,
      url: `https://www.myntra.com/${encodeURIComponent(queryText.toLowerCase().replace(/\s+/g, '-'))}?rawQuery=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Ajio',
      label: `Search on Ajio`,
      query: queryText,
      url: `https://www.ajio.com/search/?text=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
  ];
};

export const computeProductCategoryRelevance = (
  product,
  { slot = null, label = '' } = {}
) => {
  const haystack = `${product?.title || product?.name || ''} ${product?.category || ''}`.toLowerCase();
  if (!haystack.trim()) return 0;

  const targetTerms = new Set(SLOT_KEYWORDS_FOR_RELEVANCE[slot] || []);
  for (const token of String(label || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)) {
    if (token.length >= 3 && token !== 'for' && token !== 'and') {
      targetTerms.add(token);
    }
  }

  let hits = 0;
  for (const term of targetTerms) {
    if (haystack.includes(term)) hits += 1;
  }
  return hits;
};

const normalizeCatalogProductRecord = (
  raw,
  { slot, label, effectiveBudget }
) => {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || raw.name || '').trim();
  if (!title) return null;

  const urlCheck = validateAndClassifyShoppingUrl(raw.productUrl || raw.url);
  if (!urlCheck.valid) {
    return null;
  }

  const relevance = computeProductCategoryRelevance(raw, { slot, label });
  if (relevance === 0 && slot && SLOT_KEYWORDS_FOR_RELEVANCE[slot]) {
    return null;
  }

  const rawPrice =
    typeof raw.priceInr === 'number'
      ? raw.priceInr
      : typeof raw.price === 'number'
        ? raw.price
        : null;
  const validPrice =
    typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0
      ? Math.round(rawPrice)
      : null;

  const formattedPrice = formatInrPrice(validPrice);
  const priceAvailable = validPrice !== null;

  const maxInr = effectiveBudget?.maxInr ?? null;
  const minInr = effectiveBudget?.minInr ?? null;

  let budgetMatch = 'within_budget';
  let exceedsBudgetByInr = 0;
  if (!priceAvailable) {
    budgetMatch = 'price_unavailable';
  } else if (maxInr !== null && validPrice > maxInr) {
    budgetMatch = 'above_budget';
    exceedsBudgetByInr = validPrice - maxInr;
  } else if (minInr !== null && validPrice < minInr) {
    budgetMatch = 'below_preferred_tier';
  }

  const retailerName = String(raw.retailer || raw.platform || 'Verified Store').trim();
  const validRating =
    typeof raw.rating === 'number' &&
    Number.isFinite(raw.rating) &&
    raw.rating > 0 &&
    raw.rating <= 5
      ? Number(raw.rating.toFixed(1))
      : null;

  const validImage =
    typeof raw.imageUrl === 'string' && raw.imageUrl.trim().startsWith('https://')
      ? raw.imageUrl.trim()
      : null;

  return {
    id: raw.id ? String(raw.id) : urlCheck.normalizedUrl,
    title,
    brand: raw.brand ? String(raw.brand).trim() : null,
    category: raw.category ? String(raw.category).trim() : label || slot,
    priceInr: validPrice,
    formattedPrice: formattedPrice || 'Price unavailable',
    priceAvailable,
    currency: 'INR',
    rating: validRating,
    imageUrl: validImage,
    retailer: retailerName,
    productUrl: urlCheck.normalizedUrl,
    urlType: urlCheck.urlType,
    isDirectProductLink: urlCheck.urlType === 'direct_product',
    budgetMatch,
    exceedsBudgetByInr,
    relevanceScore: relevance,
    retailerPriority: RETAILER_PRIORITY_MAP.get(retailerName.toLowerCase()) || 1,
  };
};

const sortCatalogProducts = (items) =>
  [...items].sort((a, b) => {
    if (a.isDirectProductLink !== b.isDirectProductLink) {
      return a.isDirectProductLink ? -1 : 1;
    }
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    if (b.retailerPriority !== a.retailerPriority) {
      return b.retailerPriority - a.retailerPriority;
    }
    return (a.priceInr ?? Number.MAX_SAFE_INTEGER) - (b.priceInr ?? Number.MAX_SAFE_INTEGER);
  });

/**
 * Fetches verified catalog products when an approved provider adapter/config exists.
 * Never fabricates demo products, URLs, prices, or ratings.
 */
export const fetchApprovedCatalogProducts = async ({
  slot,
  label = '',
  occasion,
  pairedColors = [],
  budgetPreference = '2000-5000',
  overallBudgetInr = null,
  categoryBudgetsInr = null,
  catalogFetcher = null,
}) => {
  const effectiveBudget = resolveEffectiveBudget({
    budgetPreference,
    overallBudgetInr,
    categoryBudgetsInr,
    slot,
  });

  const searchLinks = buildRetailerSearchLinks({
    slot,
    label,
    occasion,
    pairedColors,
    effectiveBudget,
  });

  if (typeof catalogFetcher !== 'function') {
    return {
      integrationStatus: 'not_configured',
      provider: null,
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus: 'provider_not_configured',
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      note: 'Live shopping catalog integration is not connected yet. Review the buying guidance or open a verified retailer search link below.',
    };
  }

  try {
    const providerResponse = await catalogFetcher({
      slot,
      label,
      occasion,
      query: buildRetailerSearchQuery({ slot, label, occasion, pairedColors }),
      effectiveBudget,
    });

    const rawList = Array.isArray(providerResponse?.products)
      ? providerResponse.products
      : [];
    const normalized = rawList
      .map((raw) =>
        normalizeCatalogProductRecord(raw, { slot, label, effectiveBudget })
      )
      .filter(Boolean);

    const withinBudget = sortCatalogProducts(
      normalized.filter(
        (p) => p.priceAvailable && p.budgetMatch === 'within_budget'
      )
    );
    const aboveBudget = sortCatalogProducts(
      normalized.filter(
        (p) =>
          p.priceAvailable &&
          (p.budgetMatch === 'above_budget' || p.budgetMatch === 'below_preferred_tier')
      )
    ).slice(0, 3);
    const unpricedProducts = sortCatalogProducts(
      normalized.filter((p) => !p.priceAvailable)
    ).slice(0, 2);

    if (withinBudget.length > 0) {
      return {
        integrationStatus: 'configured',
        provider: providerResponse?.provider || 'approved-catalog',
        slot,
        occasion,
        budgetTier: effectiveBudget.label,
        effectiveBudget,
        budgetStatus: 'within_budget_available',
        products: withinBudget.slice(0, 4),
        aboveBudgetAlternatives: [],
        unavailableProducts: unpricedProducts,
        searchLinks,
        note: `Showing verified products within ${effectiveBudget.label}.`,
      };
    }

    return {
      integrationStatus: 'configured',
      provider: providerResponse?.provider || 'approved-catalog',
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus:
        aboveBudget.length > 0
          ? 'no_within_budget_matches'
          : 'no_matching_products',
      products: [],
      aboveBudgetAlternatives: aboveBudget,
      unavailableProducts: unpricedProducts,
      searchLinks,
      note:
        aboveBudget.length > 0
          ? `No verified products found within ${effectiveBudget.label}. Showing closest options above budget with actual prices.`
          : 'No verified matching products were returned for this item right now. Try a retailer search link below.',
    };
  } catch {
    return {
      integrationStatus: 'unavailable',
      provider: null,
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus: 'provider_unavailable',
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      note: 'Shopping catalog provider is temporarily unavailable. Use the buying guidance or retailer search links below.',
    };
  }
};

export const enrichMissingItemsWithShoppingGuidance = async (
  missingItems = [],
  {
    occasion = 'Casual',
    budgetPreference = '2000-5000',
    overallBudgetInr = null,
    categoryBudgetsInr = null,
    pairedColors = [],
    catalogFetcher = null,
  } = {}
) => {
  return Promise.all(
    missingItems.map(async (item) => {
      const slotGuidance = BUYING_GUIDANCE_BY_SLOT[item.slot] || {};
      const buyingTip =
        slotGuidance[occasion] ||
        slotGuidance.default ||
        `Consider adding a versatile ${item.label.toLowerCase()} suited for ${occasion.toLowerCase()} wear.`;

      const catalogResult = await fetchApprovedCatalogProducts({
        slot: item.slot,
        label: item.label,
        occasion,
        pairedColors,
        budgetPreference,
        overallBudgetInr,
        categoryBudgetsInr,
        catalogFetcher,
      });

      return {
        ...item,
        budgetTier: budgetPreference,
        budgetLabel: catalogResult.budgetTier,
        effectiveBudget: catalogResult.effectiveBudget,
        buyingTip,
        catalogIntegration: catalogResult,
      };
    })
  );
};


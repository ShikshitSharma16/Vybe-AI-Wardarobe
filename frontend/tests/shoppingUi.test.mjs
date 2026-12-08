import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildShoppingProductsRequest,
  createInitialShoppingViewState,
  deriveProductLinkPresentation,
  extractCleanPairedColors,
  formatProductRatingSummary,
  getAlternativeMissingItemLookupKey,
  getAlternativeOutfitKey,
  getSavedOutfitKey,
  getShoppingItemLookupKey,
  isSafeHttpsExternalUrl,
  mapSavedOutfitToRecommendation,
  mapShoppingErrorToViewState,
  mapShoppingResponseToViewState,
} from '../src/utils/shopping.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');

const SAMPLE_SEARCH_LINKS = [
  {
    retailer: 'Amazon India',
    label: 'Search on Amazon India',
    query: 'Formal Formal Dress Shoes',
    url: 'https://www.amazon.in/s?k=Formal+Formal+Dress+Shoes&high-price=3000',
    linkType: 'search_link',
    isDirectProductLink: false,
  },
  {
    retailer: 'Flipkart',
    label: 'Search on Flipkart',
    query: 'Formal Formal Dress Shoes',
    url: 'https://www.flipkart.com/search?q=Formal+Formal+Dress+Shoes',
    linkType: 'search_link',
    isDirectProductLink: false,
  },
  {
    retailer: 'Myntra',
    label: 'Search on Myntra',
    query: 'Formal Formal Dress Shoes',
    url: 'https://www.myntra.com/formal-dress-shoes?rawQuery=Formal+Formal+Dress+Shoes',
    linkType: 'search_link',
    isDirectProductLink: false,
  },
  {
    retailer: 'Ajio',
    label: 'Search on Ajio',
    query: 'Formal Formal Dress Shoes',
    url: 'https://www.ajio.com/search/?text=Formal+Formal+Dress+Shoes',
    linkType: 'search_link',
    isDirectProductLink: false,
  },
];

const SAMPLE_MISSING_ITEM = {
  slot: 'shoes',
  label: 'Formal Dress Shoes',
  reason: 'Formal occasions look sharpest with structured leather or faux-leather dress shoes.',
  priority: 'high',
  budgetTier: '2000-5000',
  budgetLabel: 'Max ₹3,000 (shoes)',
  effectiveBudget: {
    source: 'category',
    tier: '2000-5000',
    minInr: null,
    maxInr: 3000,
    label: 'Max ₹3,000 (shoes)',
  },
  buyingTip: 'Look for classic black or dark-brown Oxford or Derby shoes.',
  catalogIntegration: {
    integrationStatus: 'not_configured',
    provider: null,
    slot: 'shoes',
    occasion: 'Formal',
    budgetTier: 'Max ₹3,000 (shoes)',
    effectiveBudget: {
      source: 'category',
      tier: '2000-5000',
      minInr: null,
      maxInr: 3000,
      label: 'Max ₹3,000 (shoes)',
    },
    budgetStatus: 'provider_not_configured',
    products: [],
    aboveBudgetAlternatives: [],
    searchLinks: SAMPLE_SEARCH_LINKS,
    note: 'Live shopping catalog integration is not connected yet.',
  },
};

test('1 & 2. Request builder submits supported fields only, cleans pairedColors, and never includes credentials or budget overrides', () => {
  const payload = buildShoppingProductsRequest({
    missing: {
      slot: 'Shoes',
      label: 'Formal Dress Shoes site:evil.com {ok}',
    },
    occasion: 'Formal',
    items: [
      { slot: 'top', garment: { color: 'White / Ivory' } },
      { slot: 'bottom', garment: { color: 'Charcoal' } },
      { slot: 'outerwear', garment: { color: 'Navy Blue' } },
      { slot: 'accessory', garment: { color: 'white' } }, // duplicate after normalization
      { slot: 'top', garment: { color: 'Invalid@123!' } },
      { slot: 'bottom', garment: { color: 'Black' } },
      { slot: 'top', garment: { color: 'Olive' } }, // capped at 4
    ],
  });

  assert.equal(payload.slot, 'shoes');
  assert.equal(payload.occasion, 'Formal');
  assert.ok(!payload.label.includes('site:'));
  assert.ok(!payload.label.includes('{'));
  assert.deepEqual(payload.pairedColors, ['White', 'Ivory', 'Charcoal', 'Navy Blue']);

  const allowedKeys = new Set(['slot', 'label', 'occasion', 'pairedColors']);
  for (const key of Object.keys(payload)) {
    assert.ok(allowedKeys.has(key), `Unexpected field ${key}`);
  }
  assert.equal(extractCleanPairedColors(null).length, 0);
});

test('3 & 4. Lookup keys stay unique per look/slot and configured results distinguish merchant PDPs vs Google listings & optional ratings', () => {
  const keyA = getShoppingItemLookupKey({
    outfitKey: 'look-1',
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    index: 0,
  });
  const keyB = getShoppingItemLookupKey({
    outfitKey: 'look-2',
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    index: 0,
  });
  assert.notEqual(keyA, keyB);

  const response = {
    success: true,
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    budgetLabel: 'Max ₹3,000 (shoes)',
    effectiveBudget: {
      source: 'category',
      tier: '2000-5000',
      minInr: null,
      maxInr: 3000,
      label: 'Max ₹3,000 (shoes)',
    },
    buyingTip: SAMPLE_MISSING_ITEM.buyingTip,
    catalogIntegration: {
      integrationStatus: 'configured',
      provider: 'serpapi',
      cacheHit: false,
      slot: 'shoes',
      occasion: 'Formal',
      budgetTier: 'Max ₹3,000 (shoes)',
      effectiveBudget: {
        source: 'category',
        tier: '2000-5000',
        minInr: null,
        maxInr: 3000,
        label: 'Max ₹3,000 (shoes)',
      },
      budgetStatus: 'within_budget_available',
      products: [
        {
          id: 'p1',
          title: 'Bata Men Black Derby Formal Shoes',
          brand: null,
          priceInr: 2499,
          formattedPrice: '₹2,499',
          priceAvailable: true,
          currency: 'INR',
          rating: 4.3,
          reviews: 412,
          imageUrl: 'https://serpapi.com/images/derby.jpg',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B09DERBY12',
          urlType: 'direct_product',
          isDirectProductLink: true,
          budgetMatch: 'within_budget',
          exceedsBudgetByInr: 0,
        },
        {
          id: 'p2',
          title: 'Classic Black Oxford Google Comparison',
          brand: null,
          priceInr: 2199,
          formattedPrice: '₹2,199',
          priceAvailable: true,
          currency: 'INR',
          rating: null,
          reviews: null,
          imageUrl: null,
          retailer: 'Shopper Stop',
          productUrl: 'https://www.google.com/shopping/product/222333444?gl=in',
          urlType: 'search_link',
          isDirectProductLink: false,
          budgetMatch: 'within_budget',
          exceedsBudgetByInr: 0,
        },
      ],
      aboveBudgetAlternatives: [],
      searchLinks: SAMPLE_SEARCH_LINKS,
      note: 'Showing verified products within Max ₹3,000 (shoes).',
    },
  };

  const viewState = mapShoppingResponseToViewState(response, SAMPLE_MISSING_ITEM);
  assert.equal(viewState.status, 'configured_within_budget');
  assert.equal(viewState.budgetLabel, 'Max ₹3,000 (shoes)');
  assert.equal(viewState.effectiveBudget?.source, 'category');
  assert.equal(viewState.products.length, 2);
  assert.equal(viewState.searchLinks.length, 4);

  const directPresentation = deriveProductLinkPresentation(viewState.products[0]);
  assert.equal(directPresentation.isDirectMerchantPage, true);
  assert.equal(directPresentation.sourceBadgeText, 'DIRECT MERCHANT PAGE');
  assert.equal(directPresentation.ctaLabel, 'View Product Page');

  const listingPresentation = deriveProductLinkPresentation(viewState.products[1]);
  assert.equal(listingPresentation.isDirectMerchantPage, false);
  assert.equal(listingPresentation.sourceBadgeText, 'GOOGLE SHOPPING / LISTING');
  assert.equal(listingPresentation.ctaLabel, 'Open Listing Page');

  assert.equal(
    formatProductRatingSummary(viewState.products[0]),
    'Rating 4.3/5 · 412 reviews'
  );
  assert.equal(formatProductRatingSummary(viewState.products[1]), null);
  assert.equal(formatProductRatingSummary({ rating: 4.5 }), 'Rating 4.5/5');
});

test('5, 6, 7 & 9. Initial, above-budget, empty, not-configured, and unavailable states preserve backend budget and verified retailer links', () => {
  const initialState = createInitialShoppingViewState(SAMPLE_MISSING_ITEM);
  assert.equal(initialState.status, 'idle');
  assert.equal(initialState.budgetLabel, 'Max ₹3,000 (shoes)');
  assert.equal(initialState.searchLinks.length, 4);
  assert.equal(initialState.products.length, 0);

  // Above budget state
  const aboveBudgetState = mapShoppingResponseToViewState(
    {
      success: true,
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      occasion: 'Formal',
      budgetLabel: 'Max ₹1,800 (shoes)',
      effectiveBudget: {
        source: 'category',
        tier: '2000-5000',
        minInr: null,
        maxInr: 1800,
        label: 'Max ₹1,800 (shoes)',
      },
      buyingTip: SAMPLE_MISSING_ITEM.buyingTip,
      catalogIntegration: {
        integrationStatus: 'configured',
        provider: 'serpapi',
        slot: 'shoes',
        occasion: 'Formal',
        budgetTier: 'Max ₹1,800 (shoes)',
        products: [],
        aboveBudgetAlternatives: [
          {
            id: 'alt-1',
            title: 'Bata Men Black Leather Derby Formal Shoes',
            priceInr: 2499,
            formattedPrice: '₹2,499',
            priceAvailable: true,
            currency: 'INR',
            retailer: 'Amazon India',
            productUrl: 'https://www.amazon.in/dp/B09DERBY12',
            urlType: 'direct_product',
            isDirectProductLink: true,
            budgetMatch: 'above_budget',
            exceedsBudgetByInr: 699,
          },
        ],
        searchLinks: SAMPLE_SEARCH_LINKS,
        note: 'No verified products found within Max ₹1,800 (shoes).',
      },
    },
    SAMPLE_MISSING_ITEM
  );
  assert.equal(aboveBudgetState.status, 'configured_above_budget');
  assert.equal(aboveBudgetState.products.length, 0);
  assert.equal(aboveBudgetState.aboveBudgetAlternatives.length, 1);
  assert.equal(aboveBudgetState.budgetLabel, 'Max ₹1,800 (shoes)');

  // Empty configured state
  const emptyState = mapShoppingResponseToViewState(
    {
      success: true,
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      occasion: 'Formal',
      budgetLabel: '₹2,000–₹5,000',
      effectiveBudget: {
        source: 'tier',
        tier: '2000-5000',
        minInr: null,
        maxInr: 5000,
        label: '₹2,000–₹5,000',
      },
      buyingTip: SAMPLE_MISSING_ITEM.buyingTip,
      catalogIntegration: {
        integrationStatus: 'configured',
        provider: 'serpapi',
        slot: 'shoes',
        occasion: 'Formal',
        budgetTier: '₹2,000–₹5,000',
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks: SAMPLE_SEARCH_LINKS,
        note: 'No verified matching products were returned right now.',
      },
    },
    SAMPLE_MISSING_ITEM
  );
  assert.equal(emptyState.status, 'configured_empty');
  assert.equal(emptyState.searchLinks.length, 4);

  // Not configured state
  const notConfiguredState = mapShoppingResponseToViewState(
    {
      success: true,
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      occasion: 'Formal',
      budgetLabel: 'Max ₹3,000 (shoes)',
      effectiveBudget: SAMPLE_MISSING_ITEM.effectiveBudget,
      buyingTip: SAMPLE_MISSING_ITEM.buyingTip,
      catalogIntegration: {
        integrationStatus: 'not_configured',
        provider: null,
        errorCode: 'SHOPPING_NOT_CONFIGURED',
        slot: 'shoes',
        occasion: 'Formal',
        budgetTier: 'Max ₹3,000 (shoes)',
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks: SAMPLE_SEARCH_LINKS,
        note: 'Provider disabled.',
      },
    },
    SAMPLE_MISSING_ITEM
  );
  assert.equal(notConfiguredState.status, 'not_configured');
  assert.equal(notConfiguredState.canRetry, false);
  assert.equal(notConfiguredState.searchLinks.length, 4);

  // Provider timeout/unavailable hides any raw provider internals
  const unavailableState = mapShoppingResponseToViewState(
    {
      success: true,
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      occasion: 'Formal',
      budgetLabel: 'Max ₹3,000 (shoes)',
      effectiveBudget: SAMPLE_MISSING_ITEM.effectiveBudget,
      buyingTip: SAMPLE_MISSING_ITEM.buyingTip,
      catalogIntegration: {
        integrationStatus: 'unavailable',
        provider: null,
        errorCode: 'SHOPPING_TIMEOUT',
        slot: 'shoes',
        occasion: 'Formal',
        budgetTier: 'Max ₹3,000 (shoes)',
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks: SAMPLE_SEARCH_LINKS,
        note: 'Raw internal timeout message should be ignored in favor of controlled copy',
      },
    },
    SAMPLE_MISSING_ITEM
  );
  assert.equal(unavailableState.status, 'unavailable');
  assert.equal(unavailableState.canRetry, true);
  assert.equal(unavailableState.searchLinks.length, 4);
  assert.ok(!unavailableState.statusMessage?.includes('Raw internal'));
});

test('8. Rate limit (429), auth error (401), and network errors hide raw errors, allow safe retry, and preserve search links', () => {
  const initial = createInitialShoppingViewState(SAMPLE_MISSING_ITEM);

  // 429 rate-limit response from backend controller
  const rateLimited = mapShoppingErrorToViewState(
    {
      status: 429,
      code: 'SHOPPING_RATE_LIMITED',
      message: 'Raw backend error',
      data: {
        code: 'SHOPPING_RATE_LIMITED',
        retryAfterSeconds: 42,
        catalogIntegration: {
          searchLinks: SAMPLE_SEARCH_LINKS,
        },
      },
    },
    SAMPLE_MISSING_ITEM,
    initial
  );
  assert.equal(rateLimited.status, 'unavailable');
  assert.equal(rateLimited.canRetry, true);
  assert.match(rateLimited.statusMessage || '', /42s/);
  assert.equal(rateLimited.searchLinks.length, 4);

  // 401 authentication failure
  const authError = mapShoppingErrorToViewState(
    {
      status: 401,
      code: 'AUTHENTICATION_REQUIRED',
      message: 'Authenticated user context is required',
    },
    SAMPLE_MISSING_ITEM,
    initial
  );
  assert.equal(authError.status, 'auth_error');
  assert.equal(authError.canRetry, false);
  assert.equal(authError.searchLinks.length, 4);

  // Network / 500 error never surfaces raw stack/HTML messages
  const networkErr = mapShoppingErrorToViewState(
    new Error('SyntaxError: Unexpected token < in JSON at position 0\n    at Object.<anonymous>'),
    SAMPLE_MISSING_ITEM,
    initial
  );
  assert.equal(networkErr.status, 'network_error');
  assert.equal(networkErr.canRetry, true);
  assert.ok(!networkErr.statusMessage?.includes('SyntaxError'));
  assert.equal(networkErr.searchLinks.length, 4);

  // Safe HTTPS external URL validation rejects unsafe schemes & embedded creds
  assert.equal(isSafeHttpsExternalUrl('https://www.amazon.in/dp/B09DERBY12'), true);
  assert.equal(isSafeHttpsExternalUrl('http://www.amazon.in/dp/B09DERBY12'), false);
  assert.equal(isSafeHttpsExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsExternalUrl('https://user:pass@www.amazon.in/dp/123'), false);
});

test('10. Frontend wiring enforces on-demand calls only, image fallback, duplicate-tap lock, and zero credential exposure', () => {
  const outfitsSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/outfits.tsx'),
    'utf8'
  );
  const homeSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/index.tsx'),
    'utf8'
  );
  const apiSource = fs.readFileSync(
    resolve(frontendRoot, 'src/services/vybeApi.ts'),
    'utf8'
  );
  const cardSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  const rowSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/ShoppingMissingItemRow.tsx'),
    'utf8'
  );
  const helperSource = fs.readFileSync(
    resolve(frontendRoot, 'src/utils/shopping.ts'),
    'utf8'
  );

  // Zero SerpApi credential exposure in frontend source
  for (const src of [outfitsSource, homeSource, apiSource, cardSource, rowSource, helperSource]) {
    assert.ok(!/SERPAPI_API_KEY/i.test(src), 'Frontend must never reference SERPAPI_API_KEY');
  }

  // No automatic product search in outfits screen or home screen
  assert.ok(!outfitsSource.includes('searchShoppingProducts'));
  assert.ok(!homeSource.includes('searchShoppingProducts'));

  // API service targets /api/shopping/products via authenticated requestJson
  assert.match(apiSource, /searchShoppingProducts:/);
  assert.match(apiSource, /\/api\/shopping\/products/);
  assert.match(apiSource, /class VybeApiError extends Error/);

  // Row component enforces synchronous in-flight guard, AbortController cleanup, hanger image fallback, and linking
  assert.match(rowSource, /inFlightRef\.current/);
  assert.match(rowSource, /disabled=\{isLoading\}/);
  assert.match(rowSource, /AbortController/);
  assert.match(rowSource, /name="hanger"/);
  assert.match(rowSource, /Linking\.canOpenURL/);
  assert.match(rowSource, /Linking\.openURL/);
  assert.match(rowSource, /Find Products/);
  assert.match(rowSource, /Retry Search/);
});

test('11. AI Stylist alternatives expose independent missing-item shopping rows without nested pressables', () => {
  const alt0 = { combinationKey: 'combo-a', title: 'Office Option A' };
  const alt1 = { combinationKey: 'combo-b', title: 'Office Option B' };

  const keyA = getAlternativeMissingItemLookupKey({
    outfit: alt0,
    alternativeIndex: 0,
    sessionKey: 'conv-1',
    slot: 'outerwear',
    label: 'Blazer',
    occasion: 'Office',
    itemIndex: 0,
  });
  const keyB = getAlternativeMissingItemLookupKey({
    outfit: alt1,
    alternativeIndex: 1,
    sessionKey: 'conv-1',
    slot: 'outerwear',
    label: 'Blazer',
    occasion: 'Office',
    itemIndex: 0,
  });

  assert.notEqual(keyA, keyB, 'Identical missing items in different alternatives must use distinct React keys');
  assert.notEqual(
    getAlternativeOutfitKey(alt0, 0, 'conv-1'),
    getAlternativeOutfitKey(alt1, 1, 'conv-1')
  );

  const outfitsSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/outfits.tsx'),
    'utf8'
  );
  assert.match(outfitsSource, /altMissingSection/);
  assert.match(outfitsSource, /SUGGESTED MISSING ITEMS/);
  assert.match(outfitsSource, /getAlternativeMissingItemLookupKey/);
  // Ensure ShoppingMissingItemRow appears in outfits.tsx for alternative cards and outer altOptionCard is a View
  assert.match(outfitsSource, /<View[\s\S]{0,160}styles\.altOptionCard/);
  assert.match(outfitsSource, /<ShoppingMissingItemRow[\s\S]{0,420}getAlternativeMissingItemLookupKey/);
});

test('12. Saved Looks keep unique identities across duplicate titles/garments, restore Find Products guidance, and omit missing UI when complete', () => {
  const sharedItems = [
    {
      slot: 'top',
      garment: {
        _id: 'g1',
        name: 'White Formal Shirt',
        category: 'Shirt',
        color: 'White',
        style: 'Formal',
        season: 'All-Season',
        wearCount: 0,
      },
    },
    {
      slot: 'bottom',
      garment: {
        _id: 'g2',
        name: 'Navy Trousers',
        category: 'Trousers',
        color: 'Navy',
        style: 'Formal',
        season: 'All-Season',
        wearCount: 0,
      },
    },
  ];
  const restoredMissing = [
    {
      ...SAMPLE_MISSING_ITEM,
      catalogIntegration: {
        integrationStatus: 'not_configured',
        provider: null,
        slot: 'shoes',
        occasion: 'Formal',
        budgetTier: 'Max ₹3,000 (shoes)',
        effectiveBudget: SAMPLE_MISSING_ITEM.effectiveBudget,
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks: SAMPLE_SEARCH_LINKS,
        note: 'Use buying guidance or retailer search links below.',
      },
    },
  ];

  const savedA = {
    _id: 'saved-id-alpha',
    userId: 'u1',
    title: 'Identical Office Look',
    occasion: 'Office',
    items: sharedItems,
    garmentIds: sharedItems.map((i) => i.garment),
    missingItems: restoredMissing,
    explanation: 'Tailored office pair.',
    score: 86,
    source: 'rule-engine',
    wearCount: 0,
    lastWornAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  const savedB = {
    ...savedA,
    _id: 'saved-id-beta',
  };
  const completeSaved = {
    ...savedA,
    _id: 'saved-id-complete',
    missingItems: [],
  };

  const recA = mapSavedOutfitToRecommendation(savedA);
  const recB = mapSavedOutfitToRecommendation(savedB);
  const recComplete = mapSavedOutfitToRecommendation(completeSaved);

  assert.equal(recA.combinationKey, getSavedOutfitKey('saved-id-alpha'));
  assert.equal(recB.combinationKey, getSavedOutfitKey('saved-id-beta'));
  assert.notEqual(recA.combinationKey, recB.combinationKey);

  const keyA = getShoppingItemLookupKey({
    outfitKey: recA.combinationKey,
    slot: recA.missingItems[0].slot,
    label: recA.missingItems[0].label,
    occasion: recA.occasion,
    index: 0,
  });
  const keyB = getShoppingItemLookupKey({
    outfitKey: recB.combinationKey,
    slot: recB.missingItems[0].slot,
    label: recB.missingItems[0].label,
    occasion: recB.occasion,
    index: 0,
  });
  assert.notEqual(keyA, keyB);

  // Restored missing item preserves initial Find Products idle viewState with budget, tip, and searchLinks (zero fabricated products)
  const restoredState = createInitialShoppingViewState(recA.missingItems[0]);
  assert.equal(restoredState.status, 'idle');
  assert.equal(restoredState.budgetLabel, 'Max ₹3,000 (shoes)');
  assert.equal(restoredState.buyingTip, SAMPLE_MISSING_ITEM.buyingTip);
  assert.equal(restoredState.searchLinks.length, 4);
  assert.deepEqual(restoredState.products, []);

  // Complete outfit retains empty missingItems so OutfitRecommendationCard hides missing section
  assert.deepEqual(recComplete.missingItems, []);

  // Source wiring confirms outfits.tsx uses mapSavedOutfitToRecommendation & card renders Find Products when missingItems > 0
  const outfitsSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/outfits.tsx'),
    'utf8'
  );
  const cardSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  assert.match(outfitsSource, /mapSavedOutfitToRecommendation\(saved\)/);
  assert.match(cardSource, /outfit\.missingItems && outfit\.missingItems\.length > 0/);
  assert.match(cardSource, /outfit\.combinationKey \|\| outfit\.title/);
});

test('16. Weather missing accessories preserve exact item labels, honor autoFetched preloaded results, and reset ShoppingMissingItemRow state on identity changes', () => {
  const weatherMissingItems = [
    { slot: 'accessory', label: 'Warm Wool Socks', occasion: 'Casual' },
    { slot: 'accessory', label: 'Windproof Umbrella', occasion: 'Casual' },
    { slot: 'accessory', label: 'Winter Gloves', occasion: 'Casual' },
    { slot: 'accessory', label: 'Wool Muffler', occasion: 'Casual' },
  ];

  for (const item of weatherMissingItems) {
    const req = buildShoppingProductsRequest({
      missing: {
        slot: item.slot,
        label: item.label,
      },
      occasion: item.occasion,
      items: [{ slot: 'top', garment: { color: 'Navy' } }],
    });
    assert.equal(req.slot, 'accessory');
    assert.equal(req.label, item.label);
  }

  const autoFetchedMissing = {
    ...SAMPLE_MISSING_ITEM,
    label: 'Warm Wool Socks',
    slot: 'accessory',
    catalogIntegration: {
      integrationStatus: 'configured',
      provider: 'serpapi',
      slot: 'accessory',
      occasion: 'Casual',
      autoFetched: true,
      products: [
        {
          id: 'socks-auto-1',
          title: 'Jockey Men Warm Wool Socks',
          priceInr: 499,
          formattedPrice: '₹499',
          priceAvailable: true,
          currency: 'INR',
          rating: 4.4,
          reviews: 120,
          imageUrl: null,
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0SOCKS01',
          urlType: 'direct_product',
          isDirectProductLink: true,
          budgetMatch: 'within_budget',
          exceedsBudgetByInr: 0,
        },
      ],
      aboveBudgetAlternatives: [],
      searchLinks: SAMPLE_SEARCH_LINKS,
      note: 'Showing verified socks within budget.',
    },
  };

  const preloadedState = createInitialShoppingViewState(autoFetchedMissing);
  assert.equal(preloadedState.status, 'configured_within_budget');
  assert.equal(preloadedState.products.length, 1);
  assert.match(preloadedState.products[0].title, /Socks/);

  const rowSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/ShoppingMissingItemRow.tsx'),
    'utf8'
  );
  assert.match(rowSource, /missingIdentityKey/);
  assert.match(
    rowSource,
    /useEffect\(\(\)\s*=>\s*\{[\s\S]*?activeAbortRef\.current\?\.abort\(\)[\s\S]*?setViewState\(/
  );
});


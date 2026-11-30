import test from 'node:test';
import assert from 'node:assert/strict';

import {
  UPSTREAM_MAX_PRICE_RELAXATION_FACTOR,
  buildShoppingCacheKey,
  getShoppingCacheStatsForTests,
  isShoppingProviderConfigured,
  mapSerpApiShoppingItem,
  resetShoppingCacheForTests,
  resetShoppingClientForTests,
  resetShoppingLoggerForTests,
  resetShoppingRateLimitsForTests,
  searchSerpApiShoppingProducts,
  setShoppingClientForTests,
  setShoppingLoggerForTests,
  SHOPPING_RATE_LIMIT,
} from '../src/services/catalogProviderService.js';
import {
  resetShoppingProfileLoaderForTests,
  searchMissingItemProducts,
  setShoppingProfileLoaderForTests,
} from '../src/controllers/shoppingController.js';
import {
  buildBroaderFallbackSearchQuery,
  buildNormalizedCatalogSearchQuery,
  buildRetailerSearchQuery,
  enrichMissingItemsWithShoppingGuidance,
} from '../src/services/shoppingService.js';

const createMockRes = () => ({
  statusCode: 200,
  payload: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.payload = body;
    return this;
  },
});

const resetAllTestState = () => {
  resetShoppingClientForTests();
  resetShoppingLoggerForTests();
  resetShoppingCacheForTests();
  resetShoppingRateLimitsForTests();
  resetShoppingProfileLoaderForTests();
};

const VALID_SERPAPI_PAYLOAD = {
  search_metadata: { status: 'Success' },
  shopping_results: [
    {
      position: 1,
      title: 'Bata Men Black Leather Derby Formal Shoes',
      price: '₹2,499',
      extracted_price: 2499,
      source: 'Amazon India',
      rating: 4.3,
      reviews: 412,
      thumbnail: 'https://serpapi.com/images/derby.jpg',
      link: 'https://www.amazon.in/dp/B09DERBY12',
      product_link: 'https://www.google.com/shopping/product/111?gl=in',
    },
    {
      position: 2,
      title: 'Louis Philippe Men Oxford Formal Shoes',
      price: '₹4,999',
      extracted_price: 4999,
      source: 'Flipkart',
      rating: 4.6,
      reviews: 88,
      thumbnail: 'https://serpapi.com/images/oxford.jpg',
      link: 'https://www.flipkart.com/louis-philippe-oxford/p/itm9988',
    },
    {
      position: 3,
      title: 'Classic Black Derby Shoes Google Comparison',
      price: '₹2,199',
      extracted_price: 2199,
      source: 'Shopper Stop',
      thumbnail: 'https://serpapi.com/images/comp.jpg',
      product_link: 'https://www.google.com/shopping/product/222333444?gl=in',
    },
    {
      // Foreign currency must never become INR
      position: 4,
      title: 'US Imported Oxford Dress Shoes',
      price: '$59.99',
      extracted_price: 59.99,
      source: 'Global Store',
      thumbnail: 'https://serpapi.com/images/usd.jpg',
      link: 'https://globalstore.com/products/oxford-us',
    },
    {
      // Missing price must stay unavailable
      position: 5,
      title: 'Van Heusen Men Tan Loafers Formal Shoes',
      price: null,
      source: 'Ajio',
      thumbnail: 'https://serpapi.com/images/tan.jpg',
      link: 'https://www.ajio.com/van-heusen-loafers/p/469001',
    },
    {
      // Off-category socks mentioning Formal Shoes must be rejected by relevance filter
      position: 6,
      title: 'Cotton Cushion Socks for Formal Shoes Pack of 3',
      price: '₹399',
      extracted_price: 399,
      source: 'Myntra',
      thumbnail: 'https://serpapi.com/images/socks.jpg',
      link: 'https://www.myntra.com/socks/brand/555666/buy',
    },
  ],
};

test('1 & 10. Missing API key or unsupported provider stays safely unconfigured and makes ZERO network calls', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const prevProvider = process.env.SHOPPING_PROVIDER;
  const originalFetch = globalThis.fetch;

  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls += 1;
    throw new Error('Network should never be called when key is missing');
  };

  try {
    delete process.env.SERPAPI_API_KEY;
    delete process.env.SHOPPING_PROVIDER;

    assert.equal(isShoppingProviderConfigured(), false);

    const adapterRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Dress Shoes',
    });
    assert.equal(adapterRes.integrationStatus, 'not_configured');
    assert.equal(adapterRes.provider, null);
    assert.deepEqual(adapterRes.products, []);
    assert.equal(networkCalls, 0);

    // Unsupported provider name also degrades cleanly without network access
    process.env.SERPAPI_API_KEY = 'dummy-key-ignored';
    process.env.SHOPPING_PROVIDER = 'unsupported-vendor';
    assert.equal(isShoppingProviderConfigured(), false);

    const unsupportedRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Dress Shoes',
    });
    assert.equal(unsupportedRes.integrationStatus, 'not_configured');
    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    if (prevProvider === undefined) delete process.env.SHOPPING_PROVIDER;
    else process.env.SHOPPING_PROVIDER = prevProvider;
    resetAllTestState();
  }
});

test('2, 11, 16-21. SerpApi adapter passes India localization/budget params, never leaks keys in logs or output, and maps strictly verified data', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const secretSentinel = 'SERPAPI_TOP_SECRET_987654';
  process.env.SERPAPI_API_KEY = secretSentinel;

  const capturedUrls = [];
  const capturedLogs = [];

  setShoppingLoggerForTests((level, entry) => {
    capturedLogs.push({ level, entry });
  });

  setShoppingClientForTests(async (url) => {
    capturedUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => VALID_SERPAPI_PAYLOAD,
    };
  });

  try {
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'buyer-india-1',
      budgetPreference: '2000-5000',
      overallBudgetInr: 4000,
      categoryBudgetsInr: new Map([['shoes', 3000]]),
    }));

    const req = {
      userId: 'buyer-india-1',
      body: {
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        occasion: 'Formal',
        pairedColors: ['Navy', 'White'],
      },
    };
    const res = createMockRes();
    await searchMissingItemProducts(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.success, true);

    // Outbound SerpApi query parameters check
    assert.equal(capturedUrls.length, 1);
    const parsedOutbound = new URL(capturedUrls[0]);
    assert.equal(parsedOutbound.origin + parsedOutbound.pathname, 'https://serpapi.com/search');
    assert.equal(parsedOutbound.searchParams.get('engine'), 'google_shopping');
    assert.equal(parsedOutbound.searchParams.get('gl'), 'in');
    assert.equal(parsedOutbound.searchParams.get('google_domain'), 'google.co.in');
    assert.equal(parsedOutbound.searchParams.get('hl'), 'en');
    assert.equal(parsedOutbound.searchParams.get('direct_link'), 'true');
    assert.equal(
      parsedOutbound.searchParams.get('max_price'),
      String(Math.round(3000 * UPSTREAM_MAX_PRICE_RELAXATION_FACTOR))
    );
    assert.equal(parsedOutbound.searchParams.get('api_key'), secretSentinel);

    // API key never appears in JSON response or logs
    assert.equal(JSON.stringify(res.payload).includes(secretSentinel), false);
    assert.equal(JSON.stringify(capturedLogs).includes(secretSentinel), false);

    const cat = res.payload.catalogIntegration;
    assert.equal(cat.integrationStatus, 'configured');
    assert.equal(cat.provider, 'serpapi');
    assert.equal(cat.effectiveBudget.maxInr, 3000);

    // Within-budget: Amazon direct merchant (₹2,499) + Google listing (₹2,199); direct merchant sorts first!
    assert.equal(cat.products.length, 2);
    assert.equal(cat.products[0].isDirectProductLink, true);
    assert.equal(cat.products[0].urlType, 'direct_product');
    assert.equal(cat.products[0].priceInr, 2499);
    assert.equal(cat.products[0].formattedPrice, '₹2,499');
    assert.equal(cat.products[0].reviews, 412);
    assert.equal(cat.products[0].brand, null); // SerpApi does not provide brand -> never fabricated

    // Google Shopping URL classified honestly as non-direct
    assert.equal(cat.products[1].isDirectProductLink, false);
    assert.equal(cat.products[1].urlType, 'search_link');

    // Note: aboveBudgetAlternatives is [] in payload when within-budget matches exist per existing contract;
    // unpriced & foreign-currency items stay quarantined in unavailableProducts with priceAvailable: false
    assert.equal(cat.unavailableProducts.length, 2);
    assert.equal(
      cat.unavailableProducts.every(
        (u) => u.priceAvailable === false && u.formattedPrice === 'Price unavailable'
      ),
      true
    );

    // Socks item was filtered out completely by relevance filter
    const allReturnedTitles = [
      ...cat.products,
      ...cat.unavailableProducts,
    ].map((p) => p.title);
    assert.equal(
      allReturnedTitles.some((t) => t.includes('Socks')),
      false
    );
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('3, 4, 5, 6, 7, 8, 9 & 26. Missing shopping_results, empty results, 401/429/500, timeout, invalid JSON, and fallback search links behave safely', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const sentinelKey = 'SERPAPI_SECRET_FAILURE_TEST';
  process.env.SERPAPI_API_KEY = sentinelKey;

  const loggedEntries = [];
  setShoppingLoggerForTests((level, entry) => {
    loggedEntries.push({ level, entry });
  });

  try {
    // 3. Missing shopping_results
    resetShoppingCacheForTests();
    let res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Shoes Missing Array',
      clientOverride: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ search_metadata: { status: 'Success' } }),
      }),
    });
    assert.equal(res.integrationStatus, 'configured');
    assert.deepEqual(res.products, []);

    // 4. Empty shopping_results
    resetShoppingCacheForTests();
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Shoes Empty',
      clientOverride: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ shopping_results: [] }),
      }),
    });
    assert.equal(res.integrationStatus, 'configured');
    assert.deepEqual(res.products, []);

    // 5. Provider HTTP 401
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes 401',
      clientOverride: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: `Invalid API key ${sentinelKey}` }),
      }),
    });
    assert.equal(res.integrationStatus, 'unavailable');
    assert.equal(res.errorCode, 'SHOPPING_PROVIDER_AUTH_ERROR');

    // 6. Provider HTTP 429
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes 429',
      clientOverride: async () => ({
        ok: false,
        status: 429,
        json: async () => ({ error: 'Rate limit reached' }),
      }),
    });
    assert.equal(res.integrationStatus, 'unavailable');
    assert.equal(res.errorCode, 'SHOPPING_PROVIDER_RATE_LIMITED');

    // 7. Provider HTTP 500
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes 500',
      clientOverride: async () => ({
        ok: false,
        status: 500,
        json: async () => ({}),
      }),
    });
    assert.equal(res.integrationStatus, 'unavailable');
    assert.equal(res.errorCode, 'SHOPPING_PROVIDER_ERROR');

    // 8. Timeout (AbortController aborts slow fetch)
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes Timeout',
      timeoutMs: 25,
      clientOverride: (_url, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => {
            const abortErr = new Error(`Aborted request with key ${sentinelKey}`);
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    });
    assert.equal(res.integrationStatus, 'unavailable');
    assert.equal(res.errorCode, 'SHOPPING_TIMEOUT');

    // 9. Invalid JSON
    res = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes Bad JSON',
      clientOverride: async () => ({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      }),
    });
    assert.equal(res.integrationStatus, 'unavailable');
    assert.equal(res.errorCode, 'SHOPPING_INVALID_RESPONSE');

    // Logs emitted only safe controlled codes, never API keys
    assert.ok(loggedEntries.length >= 5);
    assert.equal(JSON.stringify(loggedEntries).includes(sentinelKey), false);

    // 26. Controller falls back cleanly with retailer searchLinks intact on provider outage
    setShoppingClientForTests(async () => ({
      ok: false,
      status: 500,
      json: async () => ({}),
    }));
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'fallback-user',
      budgetPreference: '2000-5000',
    }));
    const controllerRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'fallback-user',
        body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' },
      },
      controllerRes
    );
    assert.equal(controllerRes.statusCode, 200);
    assert.equal(controllerRes.payload.catalogIntegration.integrationStatus, 'unavailable');
    assert.deepEqual(controllerRes.payload.catalogIntegration.products, []);
    assert.ok(controllerRes.payload.catalogIntegration.searchLinks.length >= 4);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('12, 13, 14 & 15. Bounded TTL cache supports hits, expiration, LRU eviction, and concurrent request deduplication', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  process.env.SERPAPI_API_KEY = 'cache-test-key';

  let clock = 1_000_000;
  let providerCalls = 0;

  const clientMock = async () => {
    providerCalls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        shopping_results: [
          {
            title: 'Bata Black Derby Shoes',
            price: '₹2,499',
            extracted_price: 2499,
            source: 'Amazon India',
            link: 'https://www.amazon.in/dp/B09CACHE01',
          },
        ],
      }),
    };
  };

  try {
    // 15. Simultaneous duplicate requests share single upstream fetch
    const [concA, concB] = await Promise.all([
      searchSerpApiShoppingProducts({
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        query: 'Formal Dress Shoes',
        effectiveBudget: { minInr: null, maxInr: 3000 },
        nowFn: () => clock,
        clientOverride: clientMock,
      }),
      searchSerpApiShoppingProducts({
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        query: 'Formal Dress Shoes',
        effectiveBudget: { minInr: null, maxInr: 3000 },
        nowFn: () => clock,
        clientOverride: clientMock,
      }),
    ]);
    assert.equal(providerCalls, 1);
    assert.equal(concA.products.length, 1);
    assert.equal(concB.products.length, 1);

    // 12. Sequential cache hit returns cached payload with zero extra fetches
    clock += 1000;
    const hitRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Dress Shoes',
      effectiveBudget: { minInr: null, maxInr: 3000 },
      nowFn: () => clock,
      clientOverride: clientMock,
    });
    assert.equal(providerCalls, 1);
    assert.equal(hitRes.cacheHit, true);

    // 13. Expiration triggers a fresh upstream fetch
    clock += 6 * 60 * 60 * 1000 + 1;
    const expiredRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Formal Dress Shoes',
      effectiveBudget: { minInr: null, maxInr: 3000 },
      nowFn: () => clock,
      clientOverride: clientMock,
    });
    assert.equal(providerCalls, 2);
    assert.equal(expiredRes.cacheHit, false);

    // 14. Bounded LRU cache evicts oldest entry when cacheMaxEntries is reached
    resetShoppingCacheForTests();
    providerCalls = 0;
    await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query One',
      nowFn: () => clock,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query Two',
      nowFn: () => clock + 1,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    // Touch Query One so Query Two becomes oldest LRU
    await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query One',
      nowFn: () => clock + 2,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    // Insert Query Three -> must evict Query Two and keep max size 2
    await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query Three',
      nowFn: () => clock + 3,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    assert.equal(getShoppingCacheStatsForTests().size, 2);
    assert.equal(providerCalls, 3);

    // Query One is still cached; Query Two must re-fetch
    const q1Again = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query One',
      nowFn: () => clock + 4,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    assert.equal(q1Again.cacheHit, true);
    assert.equal(providerCalls, 3);

    const q2Again = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      query: 'Query Two',
      nowFn: () => clock + 5,
      cacheMaxEntries: 2,
      clientOverride: clientMock,
    });
    assert.equal(q2Again.cacheHit, false);
    assert.equal(providerCalls, 4);

    // Verify key distinguishes budget bounds cleanly
    const keyBudget3k = buildShoppingCacheKey({
      query: 'Formal Dress Shoes',
      effectiveBudget: { minInr: null, maxInr: 3000 },
    });
    const keyBudget5k = buildShoppingCacheKey({
      query: 'Formal Dress Shoes',
      effectiveBudget: { minInr: null, maxInr: 5000 },
    });
    assert.notEqual(keyBudget3k, keyBudget5k);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('22, 23, 24 & 25. Endpoint enforces auth context, strict input validation, server-side UserProfile budget, and per-user rate limit', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  process.env.SERPAPI_API_KEY = 'controller-test-key';

  try {
    // 23. Unauthenticated request (missing req.userId) returns 401
    const unauthRes = createMockRes();
    await searchMissingItemProducts(
      { body: { slot: 'shoes', label: 'Formal Shoes', occasion: 'Formal' } },
      unauthRes
    );
    assert.equal(unauthRes.statusCode, 401);
    assert.equal(unauthRes.payload.code, 'AUTHENTICATION_REQUIRED');

    // 24. Validation failures: invalid slot, long label, injection attempt, invalid occasion, invalid pairedColors
    const invalidBodies = [
      null,
      { slot: 'electronics', label: 'Shoes' },
      { slot: 'shoes', label: 'x'.repeat(85) },
      { slot: 'shoes', label: 'Formal Shoes site:evil.com' },
      { slot: 'shoes', label: 'Formal Shoes', occasion: 'Moonwalk' },
      { slot: 'shoes', label: 'Formal Shoes', pairedColors: ['Navy', 'a'.repeat(30)] },
    ];
    for (const badBody of invalidBodies) {
      const badRes = createMockRes();
      await searchMissingItemProducts({ userId: 'val-user', body: badBody }, badRes);
      assert.equal(badRes.statusCode, 400);
      assert.equal(badRes.payload.code, 'INVALID_SHOPPING_REQUEST');
    }

    // 22. Client-supplied userId and budget overrides are ignored; strict UserProfile budget is enforced
    let loadedForUser = null;
    setShoppingProfileLoaderForTests(async (userId) => {
      loadedForUser = userId;
      return {
        userId,
        budgetPreference: 'under-2000',
        overallBudgetInr: 1800,
      };
    });
    setShoppingClientForTests(async () => ({
      ok: true,
      status: 200,
      json: async () => VALID_SERPAPI_PAYLOAD, // cheapest shoes are ₹2,199 and ₹2,499 (> ₹1,800)
    }));

    const budgetRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'real-auth-user',
        body: {
          userId: 'spoofed-other-user',
          overallBudgetInr: 50000,
          budgetPreference: '5000-plus',
          slot: 'shoes',
          label: 'Formal Dress Shoes',
          occasion: 'Formal',
        },
      },
      budgetRes
    );
    assert.equal(loadedForUser, 'real-auth-user');
    assert.equal(budgetRes.statusCode, 200);
    assert.equal(budgetRes.payload.catalogIntegration.effectiveBudget.maxInr, 1800);
    assert.equal(budgetRes.payload.catalogIntegration.budgetStatus, 'no_within_budget_matches');
    assert.deepEqual(budgetRes.payload.catalogIntegration.products, []);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives.length, 3);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[0].priceInr, 2499);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[0].exceedsBudgetByInr, 699);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[0].isDirectProductLink, true);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[1].priceInr, 4999);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[1].exceedsBudgetByInr, 3199);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[1].isDirectProductLink, true);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[2].priceInr, 2199);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[2].exceedsBudgetByInr, 399);
    assert.equal(budgetRes.payload.catalogIntegration.aboveBudgetAlternatives[2].isDirectProductLink, false);

    // 25. Rate-limit enforcement per userId returns 429 with fallback searchLinks intact
    resetShoppingRateLimitsForTests();
    for (let i = 0; i < SHOPPING_RATE_LIMIT.maxRequests; i += 1) {
      const okRes = createMockRes();
      await searchMissingItemProducts(
        {
          userId: 'burst-user',
          body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' },
        },
        okRes
      );
      assert.equal(okRes.statusCode, 200);
    }

    const throttledRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'burst-user',
        body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' },
      },
      throttledRes
    );
    assert.equal(throttledRes.statusCode, 429);
    assert.equal(throttledRes.payload.code, 'SHOPPING_RATE_LIMITED');
    assert.equal(throttledRes.payload.catalogIntegration.integrationStatus, 'unavailable');
    assert.ok(throttledRes.payload.catalogIntegration.searchLinks.length >= 4);

    // Another user remains unaffected
    const otherUserRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'other-user',
        body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' },
      },
      otherUserRes
    );
    assert.equal(otherUserRes.statusCode, 200);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('Recommendation-time enrichment never automatically triggers SerpApi even when SERPAPI_API_KEY is set', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const originalFetch = globalThis.fetch;
  let fetchCalled = 0;

  process.env.SERPAPI_API_KEY = 'set-but-unused-automatically';
  globalThis.fetch = async () => {
    fetchCalled += 1;
    throw new Error('Automatic recommendation enrichment must never call SerpApi');
  };

  try {
    const missing = await enrichMissingItemsWithShoppingGuidance(
      [{ slot: 'shoes', label: 'Formal Dress Shoes', reason: 'Missing shoes' }],
      { occasion: 'Formal', budgetPreference: '2000-5000' }
    );
    assert.equal(fetchCalled, 0);
    assert.equal(missing[0].catalogIntegration.integrationStatus, 'not_configured');
    assert.deepEqual(missing[0].catalogIntegration.products, []);
    assert.ok(missing[0].catalogIntegration.searchLinks.length >= 4);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('mapSerpApiShoppingItem handles missing optional fields cleanly without fabrication', () => {
  const minimal = mapSerpApiShoppingItem(
    {
      title: 'Minimal Derby Shoes',
      product_link: 'https://www.google.com/shopping/product/555?gl=in',
    },
    'Shoes'
  );
  assert.equal(minimal.title, 'Minimal Derby Shoes');
  assert.equal(minimal.brand, null);
  assert.equal(minimal.price, null);
  assert.equal(minimal.extracted_price, null);
  assert.equal(minimal.rating, null);
  assert.equal(minimal.reviews, null);
  assert.equal(minimal.imageUrl, null);
  assert.equal(minimal.retailer, 'Google Shopping');
});

test('Task 3A (1 & 2): HTTP 200 recognized zero-results returns configured empty state while unknown/auth/quota/param 200 errors remain unavailable', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const secretSentinel = 'SERPAPI_TASK3A_SECRET_KEY';
  process.env.SERPAPI_API_KEY = secretSentinel;

  const logs = [];
  setShoppingLoggerForTests((level, entry) => {
    logs.push({ level, entry });
  });

  try {
    // 1. Recognized SerpApi HTTP 200 zero-results message through controller
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'task3a-empty-user',
      budgetPreference: '2000-5000',
    }));
    setShoppingClientForTests(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        search_metadata: { status: 'Success' },
        error: "Google hasn't returned any results for this query.",
      }),
    }));

    const emptyControllerRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'task3a-empty-user',
        body: {
          slot: 'shoes',
          label: 'Formal Dress Shoes',
          occasion: 'Formal',
        },
      },
      emptyControllerRes
    );

    assert.equal(emptyControllerRes.statusCode, 200);
    const cat = emptyControllerRes.payload.catalogIntegration;
    assert.equal(cat.integrationStatus, 'configured');
    assert.equal(cat.provider, 'serpapi');
    assert.deepEqual(cat.products, []);
    assert.equal(cat.cacheHit, false);
    assert.equal(cat.budgetStatus, 'no_matching_products');
    assert.ok(cat.searchLinks.length >= 4);
    assert.equal(
      logs.some(
        (l) =>
          l.entry.code === 'SHOPPING_EMPTY_RESULTS' &&
          l.entry.errorCategory === 'empty_provider_results' &&
          l.entry.statusCode === 200
      ),
      true
    );

    // 2. Unknown HTTP 200 error payload, invalid param, auth, and quota must stay unavailable (never classified as empty)
    const nonEmptyPayloads = [
      {
        query: 'Unknown 200 Failure',
        error: `Upstream parser failed near https://serpapi.com/search?api_key=${secretSentinel}`,
        expectedCode: 'SHOPPING_PROVIDER_ERROR',
      },
      {
        query: 'Missing Param 200 Failure',
        error: 'Unsupported country or missing query parameter',
        expectedCode: 'SHOPPING_PROVIDER_ERROR',
      },
      {
        query: 'Auth 200 Failure',
        error: `Invalid API key ${secretSentinel}`,
        expectedCode: 'SHOPPING_PROVIDER_AUTH_ERROR',
      },
      {
        query: 'Quota 200 Failure',
        error: 'Your account has run out of searches.',
        expectedCode: 'SHOPPING_PROVIDER_RATE_LIMITED',
      },
    ];

    for (const tc of nonEmptyPayloads) {
      resetShoppingCacheForTests();
      const adapterRes = await searchSerpApiShoppingProducts({
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        query: tc.query,
        clientOverride: async () => ({
          ok: true,
          status: 200,
          json: async () => ({ error: tc.error }),
        }),
      });
      assert.equal(adapterRes.integrationStatus, 'unavailable');
      assert.equal(adapterRes.provider, null);
      assert.equal(adapterRes.errorCode, tc.expectedCode);
      assert.equal(adapterRes.note.includes(secretSentinel), false);
      assert.equal(adapterRes.note.includes('Unsupported country'), false);
    }

    assert.equal(
      logs.some(
        (l) =>
          l.entry.code === 'SHOPPING_PROVIDER_ERROR' &&
          l.entry.errorCategory === 'provider_error_payload' &&
          l.entry.statusCode === 200
      ),
      true
    );
    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes(secretSentinel), false);
    assert.equal(serializedLogs.includes('api_key='), false);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('Task 3A (3, 4 & 5): Network exceptions with and without error.cause.code log safe diagnostics without keys or URLs', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const secretSentinel = 'SERPAPI_NET_SECRET_456';
  process.env.SERPAPI_API_KEY = secretSentinel;

  const logs = [];
  setShoppingLoggerForTests((level, entry) => {
    logs.push({ level, entry });
  });

  try {
    // 3. Network exception with error.cause.code (DNS ENOTFOUND + URL/secret in thrown message)
    const dnsErr = new TypeError(
      `fetch failed requesting https://serpapi.com/search?engine=google_shopping&api_key=${secretSentinel}`
    );
    dnsErr.cause = Object.assign(new Error('getaddrinfo ENOTFOUND serpapi.com'), {
      code: 'ENOTFOUND',
    });

    const dnsRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes DNS Error',
      clientOverride: async () => {
        throw dnsErr;
      },
    });
    assert.equal(dnsRes.integrationStatus, 'unavailable');
    assert.equal(dnsRes.errorCode, 'SHOPPING_PROVIDER_ERROR');

    const dnsLog = logs.at(-1)?.entry;
    assert.equal(dnsLog.code, 'SHOPPING_PROVIDER_ERROR');
    assert.equal(dnsLog.errorName, 'TypeError');
    assert.equal(dnsLog.errorCode, 'ENOTFOUND');
    assert.equal(dnsLog.errorCategory, 'dns_error');

    // Network exception with TLS cause code
    const tlsErr = new TypeError('fetch failed');
    tlsErr.cause = Object.assign(new Error('certificate check failed'), {
      code: 'ERR_TLS_CERT_ALTNAME_INVALID',
    });
    await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes TLS Error',
      clientOverride: async () => {
        throw tlsErr;
      },
    });
    const tlsLog = logs.at(-1)?.entry;
    assert.equal(tlsLog.errorCategory, 'tls_error');
    assert.equal(tlsLog.errorCode, 'ERR_TLS_CERT_ALTNAME_INVALID');

    // 4. Network exception without error.cause.code is handled safely
    const bareErr = new TypeError(
      `fetch failed unexpectedly with https://serpapi.com/search?api_key=${secretSentinel}`
    );
    const bareRes = await searchSerpApiShoppingProducts({
      slot: 'shoes',
      label: 'Formal Dress Shoes',
      query: 'Shoes Bare Fetch Error',
      clientOverride: async () => {
        throw bareErr;
      },
    });
    assert.equal(bareRes.integrationStatus, 'unavailable');
    assert.equal(bareRes.errorCode, 'SHOPPING_PROVIDER_ERROR');

    const bareLog = logs.at(-1)?.entry;
    assert.equal(bareLog.errorName, 'TypeError');
    assert.equal(bareLog.errorCode, undefined);
    assert.equal(bareLog.errorCategory, 'network_error');

    // 5. Verify API key and complete request URLs never appear anywhere in logs
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes(secretSentinel), false);
    assert.equal(serialized.includes('https://serpapi.com'), false);
    assert.equal(serialized.includes('api_key='), false);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('Reliability Fix (1 & 2): Normalized queries simplify compound/qualifier labels while leaving UI labels intact', () => {
  const cases = [
    {
      slot: 'top',
      label: 'Interview Suitable Professional Shirt',
      occasion: 'Interview',
      expectedPrimary: 'professional shirt',
      expectedFallback: 'shirt',
    },
    {
      slot: 'bottom',
      label: 'Trackpants, Joggers, or Gym Shorts',
      occasion: 'Gym',
      expectedPrimary: 'gym trackpants',
      expectedFallback: 'trackpants',
    },
    {
      slot: 'accessory',
      label: 'Formal Tie & Classic Belt / Watch',
      occasion: 'Formal',
      expectedPrimary: 'formal tie',
      expectedFallback: 'tie',
    },
    {
      slot: 'shoes',
      label: 'Festive / Dress Footwear',
      occasion: 'Wedding',
      expectedPrimary: 'festive shoes',
      expectedFallback: 'shoes',
    },
    {
      slot: 'outerwear',
      label: 'Appropriate Festive Outerwear',
      occasion: 'Wedding',
      expectedPrimary: 'festive blazer',
      expectedFallback: 'jacket',
    },
    {
      slot: 'traditional',
      label: 'Traditional / Festive Outfit',
      occasion: 'Wedding',
      expectedPrimary: 'traditional festive ethnic wear',
      expectedFallback: 'ethnic wear',
    },
  ];

  for (const tc of cases) {
    const primary = buildNormalizedCatalogSearchQuery({
      slot: tc.slot,
      label: tc.label,
      occasion: tc.occasion,
    });
    const fallback = buildBroaderFallbackSearchQuery({
      slot: tc.slot,
      label: tc.label,
      occasion: tc.occasion,
    });
    assert.equal(primary, tc.expectedPrimary);
    assert.equal(fallback, tc.expectedFallback);
    // Must never hardcode gender, brand, or unsupported attributes
    assert.equal(/\b(?:men|mens|women|womens|male|female)\b/i.test(primary), false);
    // UI/retailer human-readable label path stays unchanged
    assert.equal(
      buildRetailerSearchQuery({ slot: tc.slot, label: tc.label, occasion: tc.occasion }).includes(
        tc.label
      ),
      true
    );
  }
});

test('Reliability Fix (3, 4, 5, 7 & 10): Recognized empty triggers single broader fallback, caches cleanly, and logs sanitized diagnostics', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  const sentinelKey = 'SERPAPI_FALLBACK_TEST_KEY';
  process.env.SERPAPI_API_KEY = sentinelKey;

  const logs = [];
  setShoppingLoggerForTests((level, entry) => {
    logs.push({ level, entry });
  });

  try {
    // A. Primary empty -> exactly 1 broader fallback returns products; second identical call hits cache with 0 extra fetches
    const outboundA = [];
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'rel-user-a',
      budgetPreference: '2000-5000',
      overallBudgetInr: 2500,
    }));
    setShoppingClientForTests(async (url) => {
      const parsedUrl = new URL(url);
      outboundA.push(parsedUrl);
      if (outboundA.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            error: "Google hasn't returned any results for this query.",
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Louis Philippe Men Solid Formal Shirt',
              price: '₹1,899',
              extracted_price: 1899,
              source: 'Amazon India',
              link: 'https://www.amazon.in/dp/B09SHIRT01',
            },
          ],
        }),
      };
    });

    const firstRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'rel-user-a',
        body: {
          slot: 'top',
          label: 'Interview Suitable Professional Shirt',
          occasion: 'Interview',
        },
      },
      firstRes
    );

    assert.equal(firstRes.statusCode, 200);
    // Original human-readable UI label preserved in response
    assert.equal(firstRes.payload.label, 'Interview Suitable Professional Shirt');
    assert.equal(outboundA.length, 2);
    assert.equal(outboundA[0].searchParams.get('q'), 'professional shirt');
    assert.equal(outboundA[0].searchParams.get('max_price'), '3750'); // 2500 * 1.5 headroom
    assert.equal(outboundA[1].searchParams.get('q'), 'shirt');
    assert.equal(outboundA[1].searchParams.get('max_price'), null); // max_price dropped on fallback
    assert.equal(firstRes.payload.catalogIntegration.integrationStatus, 'configured');
    assert.equal(firstRes.payload.catalogIntegration.products.length, 1);
    assert.equal(firstRes.payload.catalogIntegration.products[0].priceInr, 1899);

    // Log emitted for primary empty contains safe diagnostics & zero secrets
    const primaryEmptyLog = logs.find(
      (l) => l.entry.code === 'SHOPPING_EMPTY_RESULTS' && l.entry.queryStage === 'primary'
    )?.entry;
    assert.ok(primaryEmptyLog);
    assert.equal(primaryEmptyLog.slot, 'top');
    assert.equal(primaryEmptyLog.occasion, 'Interview');
    assert.equal(primaryEmptyLog.sanitizedQuery, 'professional shirt');
    assert.equal(primaryEmptyLog.effectiveMinInr, null);
    assert.equal(primaryEmptyLog.effectiveMaxInr, 2500);
    assert.equal(primaryEmptyLog.statusCode, 200);
    assert.equal(primaryEmptyLog.cacheOutcome, 'miss');

    // Second identical tap hits cache with ZERO additional HTTP requests or empty warnings
    const prevLogCount = logs.length;
    const secondRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'rel-user-a',
        body: {
          slot: 'top',
          label: 'Interview Suitable Professional Shirt',
          occasion: 'Interview',
        },
      },
      secondRes
    );
    assert.equal(outboundA.length, 2);
    assert.equal(logs.length, prevLogCount);
    assert.equal(secondRes.payload.catalogIntegration.cacheHit, true);
    assert.equal(secondRes.payload.catalogIntegration.products.length, 1);

    // Distinct cache keys between primary and fallback
    assert.notEqual(
      buildShoppingCacheKey({ query: 'shirt', queryStage: 'primary' }),
      buildShoppingCacheKey({ query: 'shirt', queryStage: 'fallback' })
    );

    // B. Both primary and fallback return empty -> stops after 2 calls, logs both stages safely
    resetShoppingCacheForTests();
    logs.length = 0;
    const outboundB = [];
    setShoppingClientForTests(async (url) => {
      outboundB.push(new URL(url));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          error: "Google hasn't returned any results for this query.",
        }),
      };
    });

    const bothEmptyRes = createMockRes();
    await searchMissingItemProducts(
      {
        userId: 'rel-user-a',
        body: {
          slot: 'accessory',
          label: 'Formal Tie & Classic Belt / Watch',
          occasion: 'Formal',
        },
      },
      bothEmptyRes
    );
    assert.equal(outboundB.length, 2);
    assert.equal(outboundB[0].searchParams.get('q'), 'formal tie');
    assert.equal(outboundB[1].searchParams.get('q'), 'tie');
    assert.equal(bothEmptyRes.payload.catalogIntegration.integrationStatus, 'configured');
    assert.deepEqual(bothEmptyRes.payload.catalogIntegration.products, []);
    assert.ok(bothEmptyRes.payload.catalogIntegration.searchLinks.length >= 4);
    assert.deepEqual(
      logs.filter((l) => l.entry.code === 'SHOPPING_EMPTY_RESULTS').map((l) => l.entry.queryStage),
      ['primary', 'fallback']
    );
    assert.equal(JSON.stringify(logs).includes(sentinelKey), false);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

test('Reliability Fix (6, 8 & 10): Auth/quota/rate-limit never retry, min_price is preserved, and headroom feeds aboveBudgetAlternatives', async () => {
  resetAllTestState();
  const prevKey = process.env.SERPAPI_API_KEY;
  process.env.SERPAPI_API_KEY = 'SERPAPI_AUTH_GUARD_TEST';

  try {
    // 6. Auth/quota/HTTP 429 failures trigger 0 fallback retries (1 outbound attempt only)
    const noRetryPayloads = [
      { ok: false, status: 401, json: async () => ({ error: 'Unauthorized' }) },
      { ok: false, status: 429, json: async () => ({ error: 'Too many requests' }) },
      { ok: true, status: 200, json: async () => ({ error: 'Invalid API key BAD_KEY' }) },
      { ok: true, status: 200, json: async () => ({ error: 'Your account has run out of searches.' }) },
    ];

    for (let i = 0; i < noRetryPayloads.length; i += 1) {
      resetShoppingCacheForTests();
      let calls = 0;
      const res = await searchSerpApiShoppingProducts({
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        occasion: 'Formal',
        query: `No Retry Case ${i}`,
        clientOverride: async () => {
          calls += 1;
          return noRetryPayloads[i];
        },
      });
      assert.equal(calls, 1);
      assert.equal(res.integrationStatus, 'unavailable');
    }

    // 8a. 5000-plus tier keeps min_price=5000 on BOTH primary and fallback
    resetShoppingCacheForTests();
    const minUrls = [];
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'min-budget-user',
      budgetPreference: '5000-plus',
    }));
    setShoppingClientForTests(async (url) => {
      minUrls.push(new URL(url));
      if (minUrls.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ error: "Google hasn't returned any results for this query." }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Premium Formal Leather Derby Shoes',
              price: '₹6,499',
              extracted_price: 6499,
              source: 'Amazon India',
              link: 'https://www.amazon.in/dp/B09PREM01',
            },
          ],
        }),
      };
    });
    const minRes = createMockRes();
    await searchMissingItemProducts(
      { userId: 'min-budget-user', body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' } },
      minRes
    );
    assert.equal(minUrls.length, 2);
    assert.equal(minUrls[0].searchParams.get('min_price'), '5000');
    assert.equal(minUrls[0].searchParams.get('max_price'), null);
    assert.equal(minUrls[1].searchParams.get('min_price'), '5000');
    assert.equal(minRes.payload.catalogIntegration.products.length, 1);

    // 8b. Relaxed max_price (2000 -> 3000) allows ₹2,499 item into aboveBudgetAlternatives while preserving ₹2,000 limit
    resetShoppingCacheForTests();
    const headroomUrls = [];
    setShoppingProfileLoaderForTests(async () => ({
      userId: 'headroom-user',
      budgetPreference: 'under-2000',
      overallBudgetInr: 2000,
    }));
    setShoppingClientForTests(async (url) => {
      headroomUrls.push(new URL(url));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Clarkes Black Formal Shoes',
              price: '₹2,499',
              extracted_price: 2499,
              source: 'Amazon India',
              link: 'https://www.amazon.in/dp/B09HEAD01',
            },
          ],
        }),
      };
    });
    const headroomRes = createMockRes();
    await searchMissingItemProducts(
      { userId: 'headroom-user', body: { slot: 'shoes', label: 'Formal Dress Shoes', occasion: 'Formal' } },
      headroomRes
    );
    assert.equal(headroomUrls.length, 1);
    assert.equal(headroomUrls[0].searchParams.get('max_price'), '3000');
    const hCat = headroomRes.payload.catalogIntegration;
    assert.equal(hCat.effectiveBudget.maxInr, 2000);
    assert.equal(hCat.budgetStatus, 'no_within_budget_matches');
    assert.deepEqual(hCat.products, []);
    assert.equal(hCat.aboveBudgetAlternatives.length, 1);
    assert.equal(hCat.aboveBudgetAlternatives[0].priceInr, 2499);
    assert.equal(hCat.aboveBudgetAlternatives[0].exceedsBudgetByInr, 499);

    // 10. Concurrent identical searches deduplicate cleanly without duplicate upstream fetches
    resetShoppingCacheForTests();
    let concCalls = 0;
    const concClient = async () => {
      concCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Concurrent Dedup Trousers',
              price: '₹1,799',
              extracted_price: 1799,
              source: 'Amazon India',
              link: 'https://www.amazon.in/dp/B09CONC01',
            },
          ],
        }),
      };
    };
    await Promise.all([
      searchSerpApiShoppingProducts({
        slot: 'bottom',
        label: 'Trackpants, Joggers, or Gym Shorts',
        occasion: 'Gym',
        effectiveBudget: { minInr: null, maxInr: 2000 },
        clientOverride: concClient,
      }),
      searchSerpApiShoppingProducts({
        slot: 'bottom',
        label: 'Trackpants, Joggers, or Gym Shorts',
        occasion: 'Gym',
        effectiveBudget: { minInr: null, maxInr: 2000 },
        clientOverride: concClient,
      }),
    ]);
    assert.equal(concCalls, 1);
  } finally {
    if (prevKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevKey;
    resetAllTestState();
  }
});

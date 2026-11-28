import test from 'node:test';
import assert from 'node:assert/strict';

import UserProfile from '../src/models/UserProfile.js';
import { updateProfile } from '../src/controllers/profileController.js';
import { generateRuleBasedCandidates } from '../src/services/recommendationEngine.js';
import {
  computeProductCategoryRelevance,
  enrichMissingItemsWithShoppingGuidance,
  fetchApprovedCatalogProducts,
  formatInrPrice,
  resolveEffectiveBudget,
  validateAndClassifyShoppingUrl,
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

test('1. Missing-item detection accurately identifies missing wardrobe pieces for Formal outfit', async () => {
  const minimalWardrobe = [
    { _id: 's1', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Formal', wearCount: 0 },
    { _id: 't1', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', wearCount: 0 },
  ];
  const rule = generateRuleBasedCandidates(minimalWardrobe, {
    occasion: 'Formal',
    limit: 4,
  });
  assert.ok(rule.outfits.length > 0);
  const missingSlots = rule.outfits[0].missingItems.map((m) => m.slot);
  assert.ok(missingSlots.includes('shoes'));
  assert.ok(missingSlots.includes('outerwear'));
  assert.ok(missingSlots.includes('accessory'));
});

test('2. Overall and per-category INR budget persistence and validation work cleanly', async () => {
  const originalFindOne = UserProfile.findOne;

  try {
    const profileDoc = new UserProfile({
      userId: 'budget-test-user',
      name: 'Budget User',
      favoriteColors: ['Navy'],
      dislikedColors: ['Pink'],
      preferredSeason: 'Winter',
      budgetPreference: '2000-5000',
    });
    profileDoc.save = async function mockSave() {
      await this.validate();
      return this;
    };
    UserProfile.findOne = async () => profileDoc;

    // Save overall budget + category budgets without clobbering existing fields
    const okRes = createMockRes();
    await updateProfile(
      {
        userId: 'budget-test-user',
        body: {
          overallBudgetInr: 4500,
          categoryBudgetsInr: {
            shoes: 3000,
            outerwear: 6000,
            accessory: 1200,
          },
        },
      },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(profileDoc.overallBudgetInr, 4500);
    assert.equal(profileDoc.categoryBudgetsInr.get('shoes'), 3000);
    assert.equal(profileDoc.categoryBudgetsInr.get('outerwear'), 6000);
    assert.equal(profileDoc.categoryBudgetsInr.get('accessory'), 1200);
    assert.deepEqual(profileDoc.dislikedColors, ['Pink']);
    assert.equal(profileDoc.preferredSeason, 'Winter');

    // Category cap takes precedence over overall cap, which takes precedence over tier
    const shoeBudget = resolveEffectiveBudget({
      budgetPreference: profileDoc.budgetPreference,
      overallBudgetInr: profileDoc.overallBudgetInr,
      categoryBudgetsInr: profileDoc.categoryBudgetsInr,
      slot: 'shoes',
    });
    assert.equal(shoeBudget.source, 'category');
    assert.equal(shoeBudget.maxInr, 3000);

    const topBudget = resolveEffectiveBudget({
      budgetPreference: profileDoc.budgetPreference,
      overallBudgetInr: profileDoc.overallBudgetInr,
      categoryBudgetsInr: profileDoc.categoryBudgetsInr,
      slot: 'top',
    });
    assert.equal(topBudget.source, 'overall');
    assert.equal(topBudget.maxInr, 4500);

    // Invalid negative or unsupported category budgets fail cleanly with HTTP 400
    const badOverall = createMockRes();
    await updateProfile(
      { userId: 'budget-test-user', body: { overallBudgetInr: -500 } },
      badOverall
    );
    assert.equal(badOverall.statusCode, 400);

    const badCategory = createMockRes();
    await updateProfile(
      { userId: 'budget-test-user', body: { categoryBudgetsInr: { shoes: -1 } } },
      badCategory
    );
    assert.equal(badCategory.statusCode, 400);

    const unknownCategory = createMockRes();
    await updateProfile(
      { userId: 'budget-test-user', body: { categoryBudgetsInr: { gadgets: 1000 } } },
      unknownCategory
    );
    assert.equal(unknownCategory.statusCode, 400);
  } finally {
    UserProfile.findOne = originalFindOne;
  }
});

test('3 & 4. Budget-filtered product recommendations prioritize Indian direct links and flag above-budget items honestly', async () => {
  const mockFetcher = async () => ({
    provider: 'mock-approved-feed',
    products: [
      {
        title: 'Black Leather Formal Derby Shoes',
        brand: 'Hush Puppies',
        category: 'Formal Shoes',
        priceInr: 2999,
        rating: 4.4,
        retailer: 'Amazon India',
        productUrl: 'https://www.amazon.in/dp/B09EXAMPLE1',
        imageUrl: 'https://example.com/shoe1.jpg',
      },
      {
        title: 'Oxford Formal Leather Shoes',
        brand: 'Louis Philippe',
        category: 'Formal Shoes',
        priceInr: 5499,
        rating: 4.6,
        retailer: 'Flipkart',
        productUrl: 'https://www.flipkart.com/louis-philippe-oxford/p/itm123456',
      },
      {
        // Unrelated category must be filtered out
        title: 'Cotton Casual Socks Pack',
        category: 'Socks',
        priceInr: 399,
        retailer: 'Myntra',
        productUrl: 'https://www.myntra.com/socks/brand/12345/buy',
      },
    ],
  });

  const withinRes = await fetchApprovedCatalogProducts({
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    budgetPreference: '2000-5000',
    overallBudgetInr: 3500,
    catalogFetcher: mockFetcher,
  });

  assert.equal(withinRes.integrationStatus, 'configured');
  assert.equal(withinRes.budgetStatus, 'within_budget_available');
  assert.equal(withinRes.products.length, 1);
  assert.equal(withinRes.products[0].priceInr, 2999);
  assert.equal(withinRes.products[0].formattedPrice, '₹2,999');
  assert.equal(withinRes.products[0].isDirectProductLink, true);
  assert.equal(withinRes.aboveBudgetAlternatives.length, 0);

  // Strict lower budget (₹2,000) puts ₹2,999 and ₹5,499 into aboveBudgetAlternatives instead of silently exceeding
  const strictRes = await fetchApprovedCatalogProducts({
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    budgetPreference: 'under-2000',
    categoryBudgetsInr: { shoes: 2000 },
    catalogFetcher: mockFetcher,
  });

  assert.equal(strictRes.budgetStatus, 'no_within_budget_matches');
  assert.equal(strictRes.products.length, 0);
  assert.equal(strictRes.aboveBudgetAlternatives.length, 2);
  assert.equal(strictRes.aboveBudgetAlternatives[0].priceInr, 2999);
  assert.equal(strictRes.aboveBudgetAlternatives[0].exceedsBudgetByInr, 999);
  assert.equal(strictRes.aboveBudgetAlternatives[0].budgetMatch, 'above_budget');
  assert.match(strictRes.note, /No verified products found within Max ₹2,000/i);
});

test('5, 6 & 7. Direct URL validation, search-link distinction, and unavailable prices/data behave safely', async () => {
  // Valid direct PDP URLs
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.amazon.in/dp/B09EXAMPLE1').urlType,
    'direct_product'
  );
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.flipkart.com/shirt/p/itm9999').urlType,
    'direct_product'
  );
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.myntra.com/ties/park-avenue/123456/buy').urlType,
    'direct_product'
  );
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.ajio.com/louis-philippe-blazer/p/46012345').urlType,
    'direct_product'
  );

  // Search-result URLs classified cleanly as search_link (never direct_product)
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.amazon.in/s?k=black+formal+shoes').urlType,
    'search_link'
  );
  assert.equal(
    validateAndClassifyShoppingUrl('https://www.flipkart.com/search?q=formal+shoes').urlType,
    'search_link'
  );

  // Homepages, empty, non-HTTPS, and malformed URLs rejected
  assert.equal(validateAndClassifyShoppingUrl('https://www.amazon.in/').valid, false);
  assert.equal(validateAndClassifyShoppingUrl('http://www.amazon.in/dp/B09EXAMPLE1').valid, false);
  assert.equal(validateAndClassifyShoppingUrl('not-a-url').valid, false);
  assert.equal(validateAndClassifyShoppingUrl('').valid, false);

  // Unavailable prices & homepage URLs handled safely by catalog fetcher
  const edgeRes = await fetchApprovedCatalogProducts({
    slot: 'outerwear',
    label: 'Formal Blazer or Coat',
    occasion: 'Formal',
    budgetPreference: 'flexible',
    catalogFetcher: async () => ({
      provider: 'mixed-feed',
      products: [
        // Homepage URL -> rejected
        { title: 'Invalid Homepage Blazer', priceInr: 3000, retailer: 'Amazon India', productUrl: 'https://www.amazon.in/' },
        // Valid PDP with missing price -> marked unavailable, not added to within-budget priced products
        { title: 'Navy Tailored Blazer', priceInr: null, retailer: 'Ajio', productUrl: 'https://www.ajio.com/navy-blazer/p/123' },
        // Search-result URL with valid price -> preserved only with isDirectProductLink: false
        { title: 'Charcoal Blazer Search', priceInr: 4200, retailer: 'Flipkart', productUrl: 'https://www.flipkart.com/search?q=charcoal+blazer' },
      ],
    }),
  });

  assert.equal(edgeRes.products.length, 1);
  assert.equal(edgeRes.products[0].isDirectProductLink, false);
  assert.equal(edgeRes.products[0].urlType, 'search_link');
  assert.equal(edgeRes.unavailableProducts.length, 1);
  assert.equal(edgeRes.unavailableProducts[0].formattedPrice, 'Price unavailable');
  assert.equal(edgeRes.unavailableProducts[0].priceAvailable, false);
});

test('8, 9 & 10. INR formatting, category relevance, unconfigured fallback, and provider-error handling work cleanly', async () => {
  assert.equal(formatInrPrice(1999), '₹1,999');
  assert.equal(formatInrPrice(125000), '₹1,25,000');
  assert.equal(formatInrPrice(0), null);
  assert.equal(formatInrPrice(null), null);

  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Classic Navy Silk Tie', category: 'Tie' },
      { slot: 'accessory', label: 'Tie & Classic Belt / Watch' }
    ) > 0
  );
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Wireless Bluetooth Earbuds', category: 'Electronics' },
      { slot: 'shoes', label: 'Formal Dress Shoes' }
    ),
    0
  );

  // Default unconfigured state never fabricates demo products and keeps products=[]
  const enriched = await enrichMissingItemsWithShoppingGuidance(
    [
      {
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        reason: 'Missing formal shoes',
        priority: 'high',
      },
    ],
    {
      occasion: 'Formal',
      budgetPreference: '2000-5000',
      categoryBudgetsInr: { shoes: 2800 },
    }
  );
  assert.equal(enriched.length, 1);
  assert.equal(enriched[0].budgetLabel, 'Max ₹2,800 (shoes)');
  assert.equal(enriched[0].catalogIntegration.integrationStatus, 'not_configured');
  assert.deepEqual(enriched[0].catalogIntegration.products, []);
  assert.ok(enriched[0].catalogIntegration.searchLinks.length >= 4);
  assert.equal(
    enriched[0].catalogIntegration.searchLinks.every(
      (l) => l.linkType === 'search_link' && l.isDirectProductLink === false
    ),
    true
  );

  // Failing catalog provider degrades gracefully to 'unavailable' with zero fake products
  const errRes = await fetchApprovedCatalogProducts({
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    catalogFetcher: async () => {
      throw new Error('Upstream catalog timeout');
    },
  });
  assert.equal(errRes.integrationStatus, 'unavailable');
  assert.deepEqual(errRes.products, []);
  assert.ok(errRes.searchLinks.length > 0);
});


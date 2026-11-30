import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import Outfit from '../src/models/Outfit.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import UserProfile from '../src/models/UserProfile.js';
import { getSavedOutfits, saveOutfit } from '../src/controllers/outfitController.js';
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

test('11. URL classifier handles merchant PDPs, retailer search URLs, Google Shopping links, homepages, and unsafe schemes safely', () => {
  // Legitimate HTTPS merchant product URLs
  const d2cProduct = validateAndClassifyShoppingUrl(
    'https://www.hushpuppies.in/products/black-leather-formal-derby'
  );
  assert.equal(d2cProduct.valid, true);
  assert.equal(d2cProduct.urlType, 'direct_product');

  const skuProduct = validateAndClassifyShoppingUrl(
    'https://www.bata.com/in/men-formal-oxford-shoes-8246109.html'
  );
  assert.equal(skuProduct.valid, true);
  assert.equal(skuProduct.urlType, 'direct_product');

  // Retailer search URLs remain search_link
  const amazonSearch = validateAndClassifyShoppingUrl(
    'https://www.amazon.in/s?k=Formal+Dress+Shoes&high-price=3000'
  );
  assert.equal(amazonSearch.valid, true);
  assert.equal(amazonSearch.urlType, 'search_link');

  const flipkartSearch = validateAndClassifyShoppingUrl(
    'https://www.flipkart.com/search?q=Formal+Dress+Shoes'
  );
  assert.equal(flipkartSearch.valid, true);
  assert.equal(flipkartSearch.urlType, 'search_link');

  const myntraSearch = validateAndClassifyShoppingUrl(
    'https://www.myntra.com/formal-dress-shoes?rawQuery=Formal%20Dress%20Shoes'
  );
  assert.equal(myntraSearch.valid, true);
  assert.equal(myntraSearch.urlType, 'search_link');

  const myntraCategory = validateAndClassifyShoppingUrl(
    'https://www.myntra.com/men/formal-shoes'
  );
  assert.equal(myntraCategory.valid, true);
  assert.equal(myntraCategory.urlType, 'search_link');

  const ajioSearch = validateAndClassifyShoppingUrl(
    'https://www.ajio.com/search/?text=Formal+Dress+Shoes'
  );
  assert.equal(ajioSearch.valid, true);
  assert.equal(ajioSearch.urlType, 'search_link');

  // Generic two-segment category browsing path must NOT be misclassified as direct_product
  const categoryBrowse = validateAndClassifyShoppingUrl(
    'https://fashionstore.in/men/shoes'
  );
  assert.equal(categoryBrowse.valid, true);
  assert.equal(categoryBrowse.urlType, 'search_link');

  // Google Shopping listing/product and search URLs must NEVER classify as direct_product
  const googleProduct = validateAndClassifyShoppingUrl(
    'https://www.google.com/shopping/product/16914877625280977865?gl=in'
  );
  assert.equal(googleProduct.valid, true);
  assert.equal(googleProduct.urlType, 'search_link');

  const googleIndiaSearch = validateAndClassifyShoppingUrl(
    'https://www.google.co.in/search?q=black+oxford+shoes&udm=28'
  );
  assert.equal(googleIndiaSearch.valid, true);
  assert.equal(googleIndiaSearch.urlType, 'search_link');

  // Merchant homepages, HTTP URLs, malformed URLs, embedded credentials, and unsafe schemes rejected
  for (const rejected of [
    'https://www.amazon.in/',
    'https://www.myntra.com/?src=nav',
    'https://www.google.com/',
    'http://www.amazon.in/dp/B09EXAMPLE1',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.example.com/catalog/item',
    'https://user:pass@www.amazon.in/dp/B09EXAMPLE1',
    'not a valid url',
  ]) {
    const check = validateAndClassifyShoppingUrl(rejected);
    assert.equal(check.valid, false, `Expected rejected URL: ${rejected}`);
    assert.equal(check.urlType, 'invalid', `Expected invalid urlType: ${rejected}`);
  }
});

test('12. INR price normalization accepts valid Indian currency values and rejects foreign, zero, negative, or malformed prices', async () => {
  const mixedCurrencyRes = await fetchApprovedCatalogProducts({
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    budgetPreference: '2000-5000',
    overallBudgetInr: 4000,
    catalogFetcher: async () => ({
      provider: 'mixed-currency-check',
      products: [
        {
          // Valid formatted INR string
          title: 'Black Derby Dress Shoes',
          price: '₹2,499',
          currency: 'INR',
          retailer: 'Myntra',
          productUrl: 'https://www.myntra.com/shoes/bata/123456/buy',
        },
        {
          // Valid Rs. formatted string
          title: 'Tan Oxford Leather Shoes',
          price: 'Rs. 3,499.00',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B09OXFORD1',
        },
        {
          // Foreign currency USD with numeric extracted_price MUST NOT become ₹49
          title: 'Imported Oxford Shoes USD',
          price: '$49.99',
          extracted_price: 49.99,
          currency: 'USD',
          retailer: 'Global Store',
          productUrl: 'https://globalstore.com/products/oxford-shoes',
        },
        {
          // EUR string without currency field MUST NOT become INR
          title: 'European Loafers EUR',
          price: '€65.00',
          retailer: 'Euro Store',
          productUrl: 'https://eurostore.com/products/loafers-100',
        },
        {
          // GBP string MUST NOT become INR
          title: 'London Brogue Shoes GBP',
          price: '£80',
          retailer: 'UK Store',
          productUrl: 'https://ukstore.com/products/brogue-shoes',
        },
        {
          // Negative / zero / NaN / ambiguous range MUST fall into price_unavailable
          title: 'Invalid Zero Price Loafers',
          priceInr: 0,
          retailer: 'Ajio',
          productUrl: 'https://www.ajio.com/loafers/p/111222',
        },
        {
          title: 'Invalid Negative Price Loafers',
          priceInr: -1500,
          retailer: 'Ajio',
          productUrl: 'https://www.ajio.com/loafers/p/333444',
        },
        {
          title: 'Ambiguous Range Price Loafers',
          price: '₹1,000 - ₹2,500',
          retailer: 'Flipkart',
          productUrl: 'https://www.flipkart.com/loafers/p/itm555',
        },
      ],
    }),
  });

  // Only the two genuinely INR-priced products enter within-budget results
  assert.equal(mixedCurrencyRes.products.length, 2);
  assert.deepEqual(
    mixedCurrencyRes.products.map((p) => p.priceInr),
    [2499, 3499]
  );

  // None of the foreign/invalid prices are falsely treated as within-budget INR or above-budget INR
  assert.equal(mixedCurrencyRes.aboveBudgetAlternatives.length, 0);
  // unpriced/foreign items are quarantined to unavailableProducts with Price unavailable (capped at 2)
  assert.equal(mixedCurrencyRes.unavailableProducts.length, 2);
  assert.equal(
    mixedCurrencyRes.unavailableProducts.every(
      (p) => p.priceAvailable === false && p.formattedPrice === 'Price unavailable'
    ),
    true
  );
});

test('13. Product relevance filters off-category accessories, socks, and shoe care while keeping valid matches', () => {
  // Socks & shoe care mentioning "Formal Shoes" must still score 0 for shoes slot
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Black Cotton Socks for Formal Shoes Pack of 3', category: 'Socks' },
      { slot: 'shoes', label: 'Formal Dress Shoes' }
    ),
    0
  );
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Leather Shoe Polish & Brush Kit', category: 'Shoe Care' },
      { slot: 'shoes', label: 'Formal Dress Shoes' }
    ),
    0
  );

  // Hangers & belts mentioning Trousers/Shirts must score 0 for clothing slots
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Wooden Formal Coat & Blazer Hangers Set', category: 'Home' },
      { slot: 'outerwear', label: 'Formal Blazer or Coat' }
    ),
    0
  );
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Men Leather Formal Belt for Trousers', category: 'Belts' },
      { slot: 'bottom', label: 'Tailored Formal Trousers' }
    ),
    0
  );

  // Legitimate matches remain accepted across slots
  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Men Black Leather Oxford Dress Shoes', category: 'Formal Shoes' },
      { slot: 'shoes', label: 'Formal Dress Shoes' }
    ) > 0
  );
  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Men High Waist Pleated Wool Trousers', category: 'Trousers' },
      { slot: 'bottom', label: 'Tailored Formal Trousers' }
    ) > 0
  );
  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Single Breasted Navy Wool Blazer', category: 'Blazer' },
      { slot: 'outerwear', label: 'Formal Blazer or Coat' }
    ) > 0
  );

  // Google Shopping listing normalized into product records preserves isDirectProductLink: false
  // and ranks direct merchant PDPs ahead of Google comparison links
});

test('14. Google Shopping URLs normalized via catalog pipeline remain non-direct and sort below merchant PDPs', async () => {
  const res = await fetchApprovedCatalogProducts({
    slot: 'shoes',
    label: 'Formal Dress Shoes',
    occasion: 'Formal',
    budgetPreference: '2000-5000',
    catalogFetcher: async () => ({
      provider: 'serp-shape-check',
      products: [
        {
          title: 'Black Derby Formal Shoes (Google Listing)',
          price: '₹2,199',
          retailer: 'Bata',
          productUrl: 'https://www.google.com/shopping/product/99887766?gl=in',
        },
        {
          title: 'Black Oxford Formal Shoes (Merchant PDP)',
          price: '₹2,999',
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B09MERCHANT',
        },
      ],
    }),
  });

  assert.equal(res.products.length, 2);
  assert.equal(res.products[0].isDirectProductLink, true);
  assert.equal(res.products[0].retailer, 'Amazon India');
  assert.equal(res.products[1].isDirectProductLink, false);
  assert.equal(res.products[1].urlType, 'search_link');
});

const createSavedChainQuery = (result) => ({
  sort() {
    return this;
  },
  limit(n) {
    if (Array.isArray(result) && typeof n === 'number') {
      return createSavedChainQuery(result.slice(0, n));
    }
    return this;
  },
  populate() {
    return this;
  },
  lean() {
    return Promise.resolve(result);
  },
  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

test('15. Saved Looks preserve missingItems on save, restore budget-aware guidance and search links on reload without live fetches, and handle legacy/complete outfits safely', async () => {
  const originals = {
    outfitCreate: Outfit.create,
    outfitFindById: Outfit.findById,
    outfitFind: Outfit.find,
    garmentFind: Garment.find,
    feedbackFind: PreferenceFeedback.find,
    feedbackCreate: PreferenceFeedback.create,
    profileFindOne: UserProfile.findOne,
    profileCreate: UserProfile.create,
    globalFetch: globalThis.fetch,
    serpKey: process.env.SERPAPI_API_KEY,
  };

  const savedDocs = [];
  let fetchCalls = 0;
  let profileCreateCalls = 0;
  let profileDoc = {
    userId: 'saved-user-1',
    budgetPreference: 'under-2000',
    overallBudgetInr: 1800,
    categoryBudgetsInr: { shoes: 1500 },
    learnedSignals: {
      acceptedColors: new Map(),
      rejectedColors: new Map(),
      acceptedStyles: new Map(),
      rejectedStyles: new Map(),
      acceptedOccasions: new Map(),
    },
    async save() {
      return this;
    },
  };

  const gShirt = {
    _id: '6b0a81111111111111111001',
    name: 'White Formal Shirt',
    category: 'Shirt',
    color: 'White',
    style: 'Formal',
  };
  const gTrousers = {
    _id: '6b0a81111111111111111002',
    name: 'Navy Trousers',
    category: 'Trousers',
    color: 'Navy',
    style: 'Formal',
  };

  try {
    process.env.SERPAPI_API_KEY = 'dummy-key-must-not-trigger-live-search';
    globalThis.fetch = async () => {
      fetchCalls += 1;
      throw new Error('Live fetch must never execute during getSavedOutfits');
    };

    Garment.find = () => createSavedChainQuery([gShirt, gTrousers]);
    PreferenceFeedback.find = () => createSavedChainQuery([]);
    PreferenceFeedback.create = async (payload) => payload;
    UserProfile.findOne = async ({ userId }) =>
      userId === 'saved-user-1' ? profileDoc : null;
    UserProfile.create = async () => {
      profileCreateCalls += 1;
      return {};
    };

    Outfit.create = async (doc) => {
      const created = {
        _id: `6b0a8222222222222222200${savedDocs.length + 1}`,
        ...doc,
        items: [
          { slot: 'top', garment: gShirt },
          { slot: 'bottom', garment: gTrousers },
        ],
        garmentIds: [gShirt, gTrousers],
        createdAt: new Date().toISOString(),
        toObject() {
          return { ...this };
        },
      };
      savedDocs.push(created);
      return created;
    };
    Outfit.findById = (id) =>
      createSavedChainQuery(savedDocs.find((d) => String(d._id) === String(id)) || null);
    Outfit.find = ({ userId }) =>
      createSavedChainQuery(savedDocs.filter((d) => String(d.userId) === String(userId)));

    // 1. Save an incomplete outfit -> stored document retains core missing-item fields
    const saveRes = createMockRes();
    await saveOutfit(
      {
        userId: 'saved-user-1',
        body: {
          title: 'Incomplete Office Look',
          occasion: 'Office',
          items: [
            { slot: 'top', garment: gShirt._id },
            { slot: 'bottom', garment: gTrousers._id },
          ],
          missingItems: [
            {
              slot: 'shoes',
              label: 'Formal Dress Shoes',
              reason: 'Essential footwear to anchor the office look.',
              priority: 'essential',
              // Simulate frontend sending enriched guidance; DB stores compact schema
              buyingTip: 'Should not be relied on in DB',
            },
          ],
          explanation: 'Shirt + Trousers pairing.',
          score: 88,
        },
      },
      saveRes
    );
    assert.equal(saveRes.statusCode, 201);
    assert.deepEqual(savedDocs[0].missingItems, [
      {
        slot: 'shoes',
        label: 'Formal Dress Shoes',
        reason: 'Essential footwear to anchor the office look.',
        priority: 'essential',
      },
    ]);

    // Also store a legacy incomplete record (null missingItems) & a complete outfit
    savedDocs.push({
      _id: '6b0a82222222222222222002',
      userId: 'saved-user-1',
      title: 'Legacy Null Missing Outfit',
      occasion: 'Casual',
      items: [{ slot: 'top', garment: gShirt }],
      garmentIds: [gShirt],
      missingItems: null,
      explanation: 'Legacy document',
      score: 79,
    });
    savedDocs.push({
      _id: '6b0a82222222222222222003',
      userId: 'saved-user-1',
      title: 'Complete Formal Outfit',
      occasion: 'Office',
      items: [
        { slot: 'top', garment: gShirt },
        { slot: 'bottom', garment: gTrousers },
      ],
      garmentIds: [gShirt, gTrousers],
      missingItems: [],
      explanation: 'Ready to wear',
      score: 94,
    });

    // 2, 3, 4, 5, 6 & 9. Reload saved outfits for authenticated user
    const getRes = createMockRes();
    await getSavedOutfits({ userId: 'saved-user-1' }, getRes);
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.payload.success, true);
    assert.equal(getRes.payload.outfits.length, 3);
    assert.equal(fetchCalls, 0, 'Must NOT trigger live SerpApi/catalog network requests on load');
    assert.equal(profileCreateCalls, 0, 'Must NOT write UserProfile documents while reading saved looks');

    const incompleteOut = getRes.payload.outfits.find(
      (o) => o._id === '6b0a82222222222222222001'
    );
    assert.equal(incompleteOut.missingItems.length, 1);
    const restoredShoes = incompleteOut.missingItems[0];
    assert.equal(restoredShoes.slot, 'shoes');
    assert.equal(restoredShoes.label, 'Formal Dress Shoes');
    assert.equal(
      restoredShoes.reason,
      'Essential footwear to anchor the office look.'
    );
    assert.equal(restoredShoes.priority, 'essential');
    assert.equal(restoredShoes.budgetLabel, 'Max ₹1,500 (shoes)');
    assert.ok(restoredShoes.buyingTip && restoredShoes.buyingTip.length > 0);
    assert.equal(restoredShoes.catalogIntegration.integrationStatus, 'not_configured');
    assert.equal(restoredShoes.catalogIntegration.provider, null);
    assert.deepEqual(restoredShoes.catalogIntegration.products, []);
    assert.deepEqual(restoredShoes.catalogIntegration.aboveBudgetAlternatives, []);
    assert.ok(
      Array.isArray(restoredShoes.catalogIntegration.searchLinks) &&
        restoredShoes.catalogIntegration.searchLinks.length > 0
    );

    // Persisted document was NOT mutated
    assert.equal(savedDocs[0].missingItems[0].catalogIntegration, undefined);
    assert.equal(savedDocs[0].missingItems[0].buyingTip, undefined);

    const legacyNullOut = getRes.payload.outfits.find(
      (o) => o._id === '6b0a82222222222222222002'
    );
    assert.deepEqual(legacyNullOut.missingItems, []);

    const completeOut = getRes.payload.outfits.find(
      (o) => o._id === '6b0a82222222222222222003'
    );
    assert.deepEqual(completeOut.missingItems, []);

    // Fallback budget behavior when user has no saved UserProfile
    savedDocs.push({
      _id: '6b0a82222222222222222004',
      userId: 'saved-user-no-profile',
      title: 'No Profile Incomplete Look',
      occasion: 'Formal',
      items: [{ slot: 'top', garment: gShirt }],
      garmentIds: [gShirt],
      missingItems: [
        {
          slot: 'outerwear',
          label: 'Blazer',
          reason: 'Completes formal tailoring.',
          priority: 'recommended',
        },
      ],
    });
    const noProfileRes = createMockRes();
    await getSavedOutfits({ userId: 'saved-user-no-profile' }, noProfileRes);
    assert.equal(noProfileRes.statusCode, 200);
    const noProfMissing = noProfileRes.payload.outfits[0].missingItems[0];
    assert.equal(noProfMissing.budgetTier, '2000-5000');
    assert.equal(noProfMissing.budgetLabel, '₹2,000–₹5,000');
    assert.ok(noProfMissing.buyingTip);
    assert.ok(noProfMissing.catalogIntegration.searchLinks.length > 0);
    assert.equal(fetchCalls, 0);
    assert.equal(profileCreateCalls, 0);
  } finally {
    Outfit.create = originals.outfitCreate;
    Outfit.findById = originals.outfitFindById;
    Outfit.find = originals.outfitFind;
    Garment.find = originals.garmentFind;
    PreferenceFeedback.find = originals.feedbackFind;
    PreferenceFeedback.create = originals.feedbackCreate;
    UserProfile.findOne = originals.profileFindOne;
    UserProfile.create = originals.profileCreate;
    globalThis.fetch = originals.globalFetch;
    if (originals.serpKey === undefined) {
      delete process.env.SERPAPI_API_KEY;
    } else {
      process.env.SERPAPI_API_KEY = originals.serpKey;
    }
  }
});


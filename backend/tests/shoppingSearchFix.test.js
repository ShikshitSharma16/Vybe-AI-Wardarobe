import test from 'node:test';
import assert from 'node:assert/strict';

import {
  findWardrobeAwareDeals,
  mapDealCategoryToShoppingSlot,
  normalizeShoppingSearchQuery,
} from '../src/services/budgetIntelligenceService.js';
import {
  resetShoppingCacheForTests,
  searchSerpApiShoppingProducts,
} from '../src/services/catalogProviderService.js';

test('1. mapDealCategoryToShoppingSlot maps clothing, footwear, fragrances, and accessories accurately without defaulting accessories to top', () => {
  assert.equal(mapDealCategoryToShoppingSlot('Shirt', 'White shirt'), 'top');
  assert.equal(mapDealCategoryToShoppingSlot('Jacket', 'Brown jacket'), 'outerwear');
  assert.equal(mapDealCategoryToShoppingSlot('Apparel', 'Brown jacket'), 'outerwear');
  assert.equal(mapDealCategoryToShoppingSlot('Watch', 'Watch'), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('Tie', 'Black Tie'), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('All', 'Silk Tie'), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('Pocket Square', ''), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('Belt', 'Leather belt'), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('Bag', 'Tote bag'), 'accessory');
  assert.equal(mapDealCategoryToShoppingSlot('Shoes', 'White sneakers'), 'shoes');
  assert.equal(mapDealCategoryToShoppingSlot('Fragrance', 'Woody perfume'), 'fragrance');
  assert.equal(mapDealCategoryToShoppingSlot('UnknownCategory', 'Misc item'), null);
});

test('2. normalizeShoppingSearchQuery fixes observed typos cleanly', () => {
  assert.equal(normalizeShoppingSearchQuery('Bkack   Tie'), 'black Tie');
  assert.equal(normalizeShoppingSearchQuery('  Brown   jacket '), 'Brown jacket');
});

test('3. findWardrobeAwareDeals does not inject slot:top or occasion:Casual for Watch/Tie searches and keeps discovery results when maxBudgetInr is omitted', async () => {
  let capturedCall = null;
  const FakePurchase = {
    find: () => ({ sort: () => ({ lean: async () => [] }) }),
  };
  const FakeProfile = {
    findOne: () => ({ lean: async () => ({ budgetPreference: '2000-5000', overallBudgetInr: 3800 }) }),
  };
  const FakeGarment = {
    find: () => ({ lean: async () => [] }),
  };

  const res = await findWardrobeAwareDeals(
    'user-1',
    { query: 'Watch', category: 'All' },
    {
      PurchaseModel: FakePurchase,
      UserProfileModel: FakeProfile,
      GarmentModel: FakeGarment,
      catalogFetcherOverride: async (args) => {
        capturedCall = args;
        return {
          integrationStatus: 'configured',
          provider: 'serpapi',
          products: [
            {
              title: 'Analog Leather Strap Watch',
              priceInr: 4999,
              priceText: '₹4,999',
              retailer: 'Myntra',
              url: 'https://www.myntra.com/watch-1',
              imageUrl: 'https://cdn.example.com/watch.jpg',
            },
          ],
        };
      },
    }
  );

  assert.equal(capturedCall.slot, 'accessory');
  assert.equal(capturedCall.occasion, null);
  assert.equal(res.deals.length, 1);
  assert.equal(res.deals[0].withinBudget, false);
});

test('4. SerpApi search uses India params, retries without max_price on empty shopping_results, and does not cache empty responses', async () => {
  resetShoppingCacheForTests();
  const seenUrls = [];

  const mockFetch = async (url) => {
    seenUrls.push(String(url));
    if (seenUrls.length === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ shopping_results: [] }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        inline_shopping_results: [
          {
            title: 'Classic Black Silk Tie',
            price: '₹799',
            source: 'Amazon India',
            link: 'https://www.amazon.in/dp/tie',
            thumbnail: 'https://cdn.example.com/tie.jpg',
          },
        ],
      }),
    };
  };

  const res = await searchSerpApiShoppingProducts({
    slot: 'accessory',
    label: 'Black Tie',
    query: 'Black Tie',
    effectiveBudget: { maxInr: 500 },
    clientOverride: mockFetch,
  });

  assert.equal(seenUrls.length, 2);
  assert.match(seenUrls[0], /gl=in/);
  assert.match(seenUrls[0], /google_domain=google\.co\.in/);
  assert.match(seenUrls[0], /max_price=/);
  assert.equal(/max_price=/.test(seenUrls[1]), false);
  assert.equal(res.products.length, 1);
  assert.equal(res.products[0].title, 'Classic Black Silk Tie');
});

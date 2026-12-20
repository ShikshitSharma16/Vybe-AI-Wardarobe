import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assessPurchaseItemForWardrobe,
  importPurchaseAndSyncWardrobe,
  resolvePendingWardrobeImport,
} from '../src/services/purchaseHistoryService.js';
import {
  evaluateGarmentQuality,
  evaluateWardrobeScores,
} from '../src/services/stylistIntelligenceService.js';
import { computePersonalizationDelta } from '../src/services/personalizationService.js';
import {
  computeGarmentRoiMetrics,
  computeWardrobeRoiSummary,
  scorePurchaseCandidateRoi,
} from '../src/services/budgetIntelligenceService.js';
import { runWardrobeAgent } from '../src/services/agents/wardrobeAgent.js';
import { runShoppingAgent } from '../src/services/agents/shoppingAgent.js';

const createInMemoryModels = () => {
  const purchases = [];
  const garments = [];
  let pSeq = 1;
  let gSeq = 1;

  const PurchaseModel = {
    findOne: async (filter) =>
      purchases.find(
        (p) =>
          (!filter.userId || p.userId === filter.userId) &&
          (!filter.dedupKey || p.dedupKey === filter.dedupKey) &&
          (!filter._id || String(p._id) === String(filter._id))
      ) || null,
    create: async (doc) => {
      const rec = {
        _id: `p-${pSeq++}`,
        ...doc,
        items: doc.items.map((it) => ({ ...it })),
        save: async function () {
          return this;
        },
      };
      purchases.push(rec);
      return rec;
    },
  };

  const GarmentModel = {
    find: (filter = {}) => ({
      lean: async () =>
        garments.filter((g) => !filter.userId || g.userId === filter.userId),
    }),
    create: async (doc) => {
      const g = { _id: `g-${gSeq++}`, wearCount: 0, ...doc };
      garments.push(g);
      return g;
    },
  };

  return { PurchaseModel, GarmentModel, purchases, garments };
};

test('1. Purchase import auto-creates complete garment, routes incomplete item to pending_review, and blocks duplicate order', async () => {
  const { PurchaseModel, GarmentModel, garments } = createInMemoryModels();

  const res = await importPurchaseAndSyncWardrobe(
    'user-1',
    {
      retailer: 'Myntra',
      orderId: 'ORD-1001',
      orderDate: '2026-12-01',
      source: 'retailer_export',
      extractionConfidence: 'high',
      items: [
        {
          name: 'White Cotton Oxford Shirt',
          category: 'Shirt',
          color: 'White',
          brand: 'Uniqlo',
          fabric: 'Cotton',
          unitPrice: 1990,
          imageUrl: 'https://cdn.example.com/oxford.jpg',
          sku: 'SKU-1',
        },
        {
          name: 'Navy Wool Coat',
          category: 'Coat',
          color: 'Navy',
          unitPrice: 4500,
          // Missing imageUrl -> MUST go to pending_review, never invent image
        },
      ],
    },
    { PurchaseModel, GarmentModel }
  );

  assert.equal(res.duplicatePurchase, false);
  assert.equal(res.autoCreatedGarments.length, 1);
  assert.equal(res.pendingReviewItems.length, 1);
  assert.equal(res.autoCreatedGarments[0].purchasePrice, 1990);
  assert.equal(res.autoCreatedGarments[0].sourceOrderId, 'ORD-1001');
  assert.ok(res.pendingReviewItems[0].missingFields.includes('imageUrl'));
  assert.equal(garments.length, 1);

  // Re-importing same orderId + retailer must be blocked as duplicate
  const dupRes = await importPurchaseAndSyncWardrobe(
    'user-1',
    {
      retailer: 'Myntra',
      orderId: 'ORD-1001',
      items: [{ name: 'White Cotton Oxford Shirt', category: 'Shirt', color: 'White' }],
    },
    { PurchaseModel, GarmentModel }
  );
  assert.equal(dupRes.duplicatePurchase, true);
  assert.equal(garments.length, 1);
});

test('2. Purchase import validation rejects missing retailer or empty items', async () => {
  const { PurchaseModel, GarmentModel } = createInMemoryModels();
  await assert.rejects(
    () =>
      importPurchaseAndSyncWardrobe(
        'user-1',
        { retailer: '', items: [{ name: 'Shirt' }] },
        { PurchaseModel, GarmentModel }
      ),
    (err) => err.statusCode === 400
  );
  await assert.rejects(
    () =>
      importPurchaseAndSyncWardrobe(
        'user-1',
        { retailer: 'Ajio', items: [] },
        { PurchaseModel, GarmentModel }
      ),
    (err) => err.statusCode === 400
  );
});

test('3. assessPurchaseItemForWardrobe blocks low confidence and cancelled/refunded items from auto-creation', () => {
  const lowConf = assessPurchaseItemForWardrobe(
    { name: 'Black Tee', category: 'T-shirt', color: 'Black', imageUrl: 'https://a.com/t.jpg' },
    { extractionConfidence: 'low', status: 'Confirmed' }
  );
  assert.equal(lowConf.eligibleForAutoCreate, false);

  const cancelled = assessPurchaseItemForWardrobe(
    { name: 'Black Tee', category: 'T-shirt', color: 'Black', imageUrl: 'https://a.com/t.jpg' },
    { extractionConfidence: 'high', status: 'Cancelled' }
  );
  assert.equal(cancelled.eligibleForAutoCreate, false);
});

test('4. resolvePendingWardrobeImport enforces user ownership and supports confirm/reject', async () => {
  const { PurchaseModel, GarmentModel } = createInMemoryModels();
  const imported = await importPurchaseAndSyncWardrobe(
    'user-owner',
    {
      retailer: 'Flipkart',
      orderId: 'ORD-2002',
      items: [{ name: 'Grey Trackpants', category: 'Trousers', color: 'Grey', unitPrice: 1200 }],
    },
    { PurchaseModel, GarmentModel }
  );

  const purchaseId = imported.purchase._id;

  // Cross-user attempt must fail with 404
  await assert.rejects(
    () =>
      resolvePendingWardrobeImport(
        'other-user',
        { purchaseId, itemIndex: 0, action: 'reject' },
        { PurchaseModel, GarmentModel }
      ),
    (err) => err.statusCode === 404
  );

  // Confirm with valid https image creates and links garment
  const confirmed = await resolvePendingWardrobeImport(
    'user-owner',
    {
      purchaseId,
      itemIndex: 0,
      action: 'confirm',
      overrides: { imageUrl: 'https://cdn.example.com/trackpants.jpg' },
    },
    { PurchaseModel, GarmentModel }
  );
  assert.equal(confirmed.status, 'confirmed');
  assert.ok(confirmed.garment);
  assert.equal(String(confirmed.garment.purchaseRecordId), String(purchaseId));
});

test('5. Clothing quality scoring uses 0-100 scale, never penalizes missing data, and ignores brand alone', () => {
  const peers = [
    { _id: 'p1', name: 'Navy Chinos', category: 'Trousers', color: 'Navy' },
  ];

  const complete = evaluateGarmentQuality(
    {
      _id: 'g1',
      name: 'White Linen Shirt',
      category: 'Shirt',
      color: 'White',
      fabric: 'Linen',
      season: 'All-Season',
      style: 'Classic',
      condition: 'new',
      wearCount: 3,
    },
    peers
  );
  assert.ok(complete.overallScore >= 80 && complete.overallScore <= 100);
  assert.equal(complete.metadataVerified.fabric, 'verified');
  assert.equal(complete.categories.condition, 95);

  // Luxury brand WITHOUT fabric must NOT get inflated fabric score
  const brandOnly = evaluateGarmentQuality(
    {
      _id: 'g2',
      name: 'Designer Shirt',
      category: 'Shirt',
      color: 'White',
      brand: 'Gucci',
      fabric: '',
      season: '',
    },
    peers
  );
  assert.equal(brandOnly.categories.fabric, null);
  assert.equal(brandOnly.metadataVerified.fabric, 'missing');
  assert.ok(brandOnly.missingDataFields.includes('fabric'));
  assert.ok(brandOnly.overallScore >= 70); // Missing data NOT penalized as poor quality

  const summary = evaluateWardrobeScores([
    { _id: 'g1', name: 'White Linen Shirt', category: 'Shirt', color: 'White', fabric: 'Linen', season: 'All-Season' },
    { _id: 'p1', name: 'Navy Chinos', category: 'Trousers', color: 'Navy', fabric: 'Cotton', season: 'All-Season' },
  ]);
  assert.equal(summary.scoredCount, 2);
  assert.ok(summary.averageScore >= 75);
});

test('6. Historical preference ranking rewards repeated preferredBrands within bounds', () => {
  const candidate = {
    combinationKey: 'g1-g2',
    occasion: 'Office',
    reasons: [],
    items: [
      { garment: { _id: 'g1', category: 'Shirt', color: 'White', style: 'Classic', brand: 'Uniqlo' } },
      { garment: { _id: 'g2', category: 'Trousers', color: 'Navy', style: 'Classic', brand: 'Marks' } },
    ],
  };

  const withoutBrandPref = computePersonalizationDelta({
    candidate,
    profile: { personalizationEnabled: true, preferredBrands: [] },
  });
  const withBrandPref = computePersonalizationDelta({
    candidate,
    profile: { personalizationEnabled: true, preferredBrands: ['Uniqlo'] },
  });

  assert.equal(withBrandPref.delta - withoutBrandPref.delta, 2);
  assert.ok(withBrandPref.personalReasons.some((r) => /brand/i.test(r)));
});

test('7. Cost-per-wear, utilization rate, and ROI scoring never invent missing prices or wears', () => {
  const gPricedWorn = {
    _id: 'g1',
    name: 'White Shirt',
    category: 'Shirt',
    purchasePrice: 1200,
    wearCount: 10,
  };
  const gUnworn = {
    _id: 'g2',
    name: 'Wool Coat',
    category: 'Coat',
    purchasePrice: 4000,
    wearCount: 0,
  };
  const gNoPrice = {
    _id: 'g3',
    name: 'Blue Jeans',
    category: 'Jeans',
    wearCount: 4,
  };

  const cpw1 = computeGarmentRoiMetrics(gPricedWorn, [gPricedWorn, gUnworn, gNoPrice]);
  assert.equal(cpw1.costPerWearInr, 120);
  assert.equal(cpw1.valueLabel, 'Strong value');

  const cpw2 = computeGarmentRoiMetrics(gUnworn, [gPricedWorn, gUnworn, gNoPrice]);
  assert.equal(cpw2.costPerWearInr, null);
  assert.equal(cpw2.cpwStatus, 'unworn');

  const cpw3 = computeGarmentRoiMetrics(gNoPrice, [gPricedWorn, gUnworn, gNoPrice]);
  assert.equal(cpw3.costPerWearInr, null);
  assert.equal(cpw3.cpwStatus, 'missing_price');

  const roiSummary = computeWardrobeRoiSummary([gPricedWorn, gUnworn, gNoPrice]);
  assert.equal(roiSummary.utilizationRatePct, 67);
  assert.equal(roiSummary.averageCostPerWearInr, 120);

  // Gap-filling compatible item beats a discounted duplicate
  const gapScore = scorePurchaseCandidateRoi(
    { category: 'Outerwear', priceInr: 2200, isVerifiedDiscount: false, pairsWithOwned: [{}, {}] },
    { garments: [gPricedWorn], remainingBudgetInr: 3000, missingCategories: ['Outerwear'] }
  );
  const dupScore = scorePurchaseCandidateRoi(
    { category: 'Shirt', priceInr: 999, isVerifiedDiscount: true, pairsWithOwned: [] },
    { garments: [gPricedWorn], remainingBudgetInr: 3000, missingCategories: ['Outerwear'], isDuplicateRisk: true }
  );
  assert.ok(gapScore.roiScore > dupScore.roiScore);
  assert.equal(dupScore.duplicateRisk, true);
});

test('8. Wardrobe Agent & Shopping Agent expose quality scores, utilization, and ROI-ranked deals', async () => {
  const garments = [
    { _id: 'g1', name: 'White Shirt', category: 'Shirt', color: 'White', fabric: 'Cotton', season: 'All-Season', purchasePrice: 1000, wearCount: 5 },
    { _id: 'g2', name: 'Navy Chinos', category: 'Trousers', color: 'Navy', fabric: 'Cotton', season: 'All-Season', purchasePrice: 1500, wearCount: 0 },
  ];

  const wRes = await runWardrobeAgent({
    userId: 'user-1',
    prompt: 'Check my wardrobe insights',
    wardrobeSnapshot: { garments, savedOutfits: [] },
  });
  assert.ok(typeof wRes.insights.averageQualityScore === 'number');
  assert.equal(wRes.insights.utilizationRatePct, 50);
  assert.equal(wRes.insights.averageCostPerWearInr, 200);

  const sRes = await runShoppingAgent(
    { userId: 'user-1', wardrobeSnapshot: { garments } },
    {
      shouldSearchLiveCatalog: true,
      searchQuery: 'Warm Jacket',
      missingItems: [{ item: 'Warm Jacket', category: 'Outerwear' }],
      deps: {
        getUserSpendingAndBudgetSummary: async () => ({
          spending: { currentMonthSpentInr: 0 },
          budget: { activeMonthlyBudgetInr: 5000, remainingMonthlyBudgetInr: 5000 },
        }),
        listPurchaseRecords: async () => [],
        findWardrobeAwareDeals: async () => ({
          query: 'Warm Jacket',
          providerStatus: 'live',
          deals: [
            { id: 'd1', title: 'White Shirt Duplicate', category: 'Shirt', priceInr: 800, isVerifiedDiscount: true, pairsWithOwned: [] },
            { id: 'd2', title: 'Olive Field Jacket', category: 'Outerwear', priceInr: 2200, isVerifiedDiscount: false, pairsWithOwned: [{}, {}] },
          ],
          retailerSearchLinks: [],
        }),
      },
    }
  );
  assert.equal(sRes.shoppingRecommendations.deals[0].id, 'd2');
  assert.ok(sRes.shoppingRecommendations.deals[0].roi.roiScore > sRes.shoppingRecommendations.deals[1].roi.roiScore);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import { evaluateCompanionScreenProduct } from '../src/controllers/companionController.js';
import {
  COMPANION_RATE_LIMIT,
  evaluateCompanionProduct,
  resetCompanionRateLimitsForTests,
} from '../src/services/companionService.js';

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

test('1. Companion rejects low-confidence or incomplete recognition without claiming duplicates', () => {
  const res = evaluateCompanionProduct({
    garments: [
      { _id: 'g1', name: 'White Shirt', category: 'Shirt', color: 'White' },
    ],
    product: {
      title: '',
      category: '',
      confidence: 0.25,
    },
  });

  assert.equal(res.recognitionSufficient, false);
  assert.equal(res.duplicateRisk, 'none');
  assert.equal(res.similarOwnedItems.length, 0);
  assert.match(res.reason, /confidence/i);
});

test('2. Companion never claims high duplicate risk from broad category+color alone, and elevates only with visual similarity', () => {
  const garments = [
    { _id: 'g1', name: 'Black Tshirt', category: 'T-shirt', color: 'Black', wearCount: 3 },
    { _id: 'g2', name: 'Grey Trackpants', category: 'Trackpants', color: 'Grey', wearCount: 1 },
    { _id: 'g3', name: 'White Sneakers', category: 'Shoes', color: 'White', wearCount: 2 },
  ];

  // Without visual similarity -> moderate, explicitly disclaims partial visual match
  const attrOnly = evaluateCompanionProduct({
    garments,
    product: {
      title: 'Oversized Black Cotton T-shirt',
      category: 'T-shirt',
      color: 'Black',
      priceInr: 799,
      sourceApp: 'Myntra',
      confidence: 0.85,
    },
    visualMatches: [],
  });

  assert.equal(attrOnly.recognitionSufficient, true);
  assert.equal(attrOnly.duplicateRisk, 'moderate');
  assert.match(attrOnly.duplicateWarning, /not confirmed as an exact duplicate/i);
  assert.ok(attrOnly.suggestedCombinations.some((c) => c.garmentId === 'g2'));
  assert.ok(attrOnly.varietyAlternatives.length >= 1);

  // With high MobileNetV3 visual similarity (>= 0.82) -> high duplicate warning
  const withVisual = evaluateCompanionProduct({
    garments,
    product: {
      title: 'Oversized Black Cotton T-shirt',
      category: 'T-shirt',
      color: 'Black',
      priceInr: 799,
      sourceApp: 'Myntra',
      confidence: 0.9,
    },
    visualMatches: [{ garmentId: 'g1', visualSimilarity: 0.89 }],
  });

  assert.equal(withVisual.duplicateRisk, 'high');
  assert.match(withVisual.duplicateWarning, /89% visual match/);
});

test('3. Controller enforces auth, user ownership, raw screenshot rejection, and rate limiting', async () => {
  resetCompanionRateLimitsForTests();
  const originalFind = Garment.find;

  const userGarments = {
    'user-a': [
      { _id: 'ga1', userId: 'user-a', name: 'Navy Jeans', category: 'Jeans', color: 'Navy', wearCount: 0 },
    ],
    'user-b': [
      { _id: 'gb1', userId: 'user-b', name: 'Red Hoodie', category: 'Hoodie', color: 'Red', wearCount: 0 },
    ],
  };

  Garment.find = (filter) => ({
    lean: async () => userGarments[filter.userId] || [],
  });

  try {
    // Missing auth
    const unauthRes = createMockRes();
    await evaluateCompanionScreenProduct({ userId: '', body: {} }, unauthRes);
    assert.equal(unauthRes.statusCode, 401);

    // Raw screenshot rejected
    const rawRes = createMockRes();
    await evaluateCompanionScreenProduct(
      {
        userId: 'user-a',
        body: { screenshotBase64: 'data:image/png;base64,abc', product: {} },
      },
      rawRes
    );
    assert.equal(rawRes.statusCode, 400);
    assert.equal(rawRes.payload.code, 'COMPANION_RAW_IMAGE_REJECTED');

    // User A sees only User A's wardrobe
    const okRes = createMockRes();
    await evaluateCompanionScreenProduct(
      {
        userId: 'user-a',
        body: {
          product: {
            title: 'White Polo Shirt',
            category: 'Shirt',
            color: 'White',
            confidence: 0.82,
          },
        },
      },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.payload.wardrobeCount, 1);
    assert.equal(okRes.payload.suggestedCombinations[0].garmentId, 'ga1');

    // Rate limit enforcement
    for (let i = 1; i < COMPANION_RATE_LIMIT.maxRequests; i += 1) {
      const r = createMockRes();
      await evaluateCompanionScreenProduct(
        {
          userId: 'user-a',
          body: { product: { title: 'Shirt', category: 'Shirt', confidence: 0.8 } },
        },
        r
      );
      assert.equal(r.statusCode, 200);
    }
    const limitedRes = createMockRes();
    await evaluateCompanionScreenProduct(
      {
        userId: 'user-a',
        body: { product: { title: 'Shirt', category: 'Shirt', confidence: 0.8 } },
      },
      limitedRes
    );
    assert.equal(limitedRes.statusCode, 429);
    assert.equal(limitedRes.payload.code, 'COMPANION_RATE_LIMITED');
  } finally {
    Garment.find = originalFind;
    resetCompanionRateLimitsForTests();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';

import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import Garment from '../src/models/Garment.js';
import Outfit from '../src/models/Outfit.js';
import {
  applyPersonalizationToCandidates,
  getRejectedCombinationKeys,
  normalizeCombinationKey,
  personalizeOutfitCandidates,
  resolveRejectedCombinationSet,
} from '../src/services/personalizationService.js';
import { recommendOutfits } from '../src/controllers/outfitController.js';
import {
  generateRuleBasedCandidates,
  getCoreCombinationKey,
} from '../src/services/recommendationEngine.js';

const G1 = '6b0a81819ae135ee51993432';
const G2 = '6b0a86c99ae135ee51993433';
const G3 = '6b0a88e39ae135ee51993435';
const G4 = '6b0a893d9ae135ee51993436';

const TEST_GARMENTS = [
  { _id: G1, name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G4, name: 'Olive Tee', category: 'T-shirt', color: 'Olive', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G2, name: 'Black Jeans', category: 'Jeans', color: 'Black', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G3, name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season', wearCount: 0 },
];

const BASE_PROFILE = {
  userId: 'user-a',
  personalizationEnabled: true,
  favoriteColors: [],
  dislikedColors: [],
  stylePreferences: ['Casual'],
  preferredOccasions: ['Casual'],
  budgetPreference: '2000-5000',
  learnedSignals: {},
};

const createChainableQuery = (result) => ({
  sort() {
    return this;
  },
  limit(n) {
    if (Array.isArray(result) && typeof n === 'number') {
      return createChainableQuery(result.slice(0, n));
    }
    return this;
  },
  lean() {
    return Promise.resolve(result);
  },
  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

test('normalizeCombinationKey matches identical sets regardless of order and skips invalid entries', () => {
  assert.equal(
    normalizeCombinationKey([G2, G1]),
    normalizeCombinationKey([G1, G2])
  );
  assert.equal(
    normalizeCombinationKey([G1, null, '', undefined, G2, G1]),
    `${G1}-${G2}`
  );
  assert.equal(normalizeCombinationKey([]), '');
  assert.notEqual(
    normalizeCombinationKey([G1, G2]),
    normalizeCombinationKey([G1, G3])
  );
});

test('Qualification rules: rejected & 1-2 negative qualify; neutral 3, positive, saved, and normal worn do not', () => {
  const now = new Date();
  const records = [
    // Explicit Not for me -> rejected
    { userId: 'user-a', action: 'rejected', rating: 2, garmentIds: [G2, G1], createdAt: now },
    // Rating 1 with negative reason -> rejected
    {
      userId: 'user-a',
      action: 'rated',
      rating: 1,
      reasons: ['Poor color combination'],
      garmentIds: [G1, G3],
      createdAt: now,
    },
    // Rating 2 with negative reason -> rejected
    {
      userId: 'user-a',
      action: 'rated',
      rating: 2,
      reasons: ['Not suitable for the occasion'],
      garmentIds: [G4, G2],
      createdAt: now,
    },
    // Rating 3 (neutral) -> NOT rejected
    { userId: 'user-a', action: 'rated', rating: 3, garmentIds: [G4, G3], createdAt: now },
    // Positive rating 5 -> NOT rejected
    { userId: 'user-a', action: 'accepted', rating: 5, garmentIds: ['id-pos-1', 'id-pos-2'], createdAt: now },
    // Saved outfit without rejection -> NOT rejected
    { userId: 'user-a', action: 'saved', garmentIds: ['id-sav-1', 'id-sav-2'], createdAt: now },
    // Worn outfit without negative feedback -> NOT rejected
    { userId: 'user-a', action: 'worn', garmentIds: ['id-wrn-1', 'id-wrn-2'], createdAt: now },
  ];

  const rejected = resolveRejectedCombinationSet(records, 'user-a');
  assert.equal(rejected.has(normalizeCombinationKey([G1, G2])), true);
  assert.equal(rejected.has(normalizeCombinationKey([G1, G3])), true);
  assert.equal(rejected.has(normalizeCombinationKey([G4, G2])), true);

  assert.equal(rejected.has(normalizeCombinationKey([G4, G3])), false);
  assert.equal(rejected.has(normalizeCombinationKey(['id-pos-1', 'id-pos-2'])), false);
  assert.equal(rejected.has(normalizeCombinationKey(['id-sav-1', 'id-sav-2'])), false);
  assert.equal(rejected.has(normalizeCombinationKey(['id-wrn-1', 'id-wrn-2'])), false);

  // Sharing only one garment with a rejected outfit must not reject other combinations
  assert.equal(rejected.has(normalizeCombinationKey([G1, 'other-bottom'])), false);
});

test('Most recent meaningful feedback determines current combination state', () => {
  const t1 = new Date('2026-11-20T10:00:00.000Z');
  const t2 = new Date('2026-11-22T10:00:00.000Z');
  const t3 = new Date('2026-11-25T10:00:00.000Z');

  // 1. Rejected first -> later accepted => NOT rejected
  const overriddenByLike = resolveRejectedCombinationSet(
    [
      { userId: 'u1', action: 'rejected', garmentIds: [G1, G2], createdAt: t1 },
      { userId: 'u1', action: 'accepted', rating: 5, garmentIds: [G2, G1], createdAt: t2 },
    ],
    'u1'
  );
  assert.equal(overriddenByLike.has(normalizeCombinationKey([G1, G2])), false);

  // 2. Accepted first -> later rejected => REJECTED
  const overriddenByReject = resolveRejectedCombinationSet(
    [
      { userId: 'u1', action: 'accepted', garmentIds: [G1, G2], createdAt: t1 },
      { userId: 'u1', action: 'rated', rating: 1, reasons: ['Uncomfortable'], garmentIds: [G1, G2], createdAt: t2 },
    ],
    'u1'
  );
  assert.equal(overriddenByReject.has(normalizeCombinationKey([G1, G2])), true);

  // 3. Rejected -> later neutral rating 3 -> still REJECTED (neutral 3 does not erase explicit rejection)
  const neutralDoesNotErase = resolveRejectedCombinationSet(
    [
      { userId: 'u1', action: 'rejected', garmentIds: [G1, G2], createdAt: t1 },
      { userId: 'u1', action: 'rated', rating: 3, garmentIds: [G1, G2], createdAt: t3 },
    ],
    'u1'
  );
  assert.equal(neutralDoesNotErase.has(normalizeCombinationKey([G1, G2])), true);
});

test('Rejected combinations are isolated by userId and limited cleanly without mutating learnedSignals', async () => {
  const originalFind = PreferenceFeedback.find;
  let capturedQuery = null;

  try {
    PreferenceFeedback.find = (query) => {
      capturedQuery = query;
      return createChainableQuery([
        { userId: 'user-b', action: 'rejected', garmentIds: [G1, G2], createdAt: new Date() },
        { userId: 'user-a', action: 'rejected', garmentIds: [G4, G3], createdAt: new Date() },
      ]);
    };

    const userARejected = await getRejectedCombinationKeys('user-a', {
      historyWindowDays: 90,
      maxRecords: 50,
    });

    assert.equal(capturedQuery.userId, 'user-a');
    assert.ok(capturedQuery.createdAt?.$gte instanceof Date);
    assert.equal(userARejected.has(normalizeCombinationKey([G4, G3])), true);
    assert.equal(userARejected.has(normalizeCombinationKey([G1, G2])), false);
  } finally {
    PreferenceFeedback.find = originalFind;
  }
});

test('Recommendations filter exact rejected combos when alternatives exist and return honest fallback when all rejected', async () => {
  const candidates = [
    {
      combinationKey: `${G1}-${G2}`,
      occasion: 'Casual',
      baseScore: 86,
      reasons: ['Top match.'],
      items: [
        { slot: 'top', garment: TEST_GARMENTS[0] },
        { slot: 'bottom', garment: TEST_GARMENTS[2] },
      ],
    },
    {
      combinationKey: `${G1}-${G3}`,
      occasion: 'Casual',
      baseScore: 80,
      reasons: ['Alternative sharing shirt.'],
      items: [
        { slot: 'top', garment: TEST_GARMENTS[0] },
        { slot: 'bottom', garment: TEST_GARMENTS[3] },
      ],
    },
  ];

  // Filter exact rejected combo (G1-G2) while keeping (G1-G3) sharing G1
  const filteredResult = applyPersonalizationToCandidates({
    candidates,
    profile: BASE_PROFILE,
    rejectedKeys: new Set([normalizeCombinationKey([G2, G1])]),
  });

  assert.equal(filteredResult.allCandidatesRejectedFallback, false);
  assert.equal(filteredResult.outfits.length, 1);
  assert.equal(filteredResult.outfits[0].combinationKey, `${G1}-${G3}`);
  assert.equal(filteredResult.outfits[0].rejectedFallback, undefined);

  // When ALL candidates are rejected, best available candidate is returned with honest fallback notice
  const fallbackResult = applyPersonalizationToCandidates({
    candidates,
    profile: BASE_PROFILE,
    rejectedKeys: new Set([
      normalizeCombinationKey([G1, G2]),
      normalizeCombinationKey([G1, G3]),
    ]),
  });

  assert.equal(fallbackResult.allCandidatesRejectedFallback, true);
  assert.equal(fallbackResult.outfits.length, 2);
  assert.equal(fallbackResult.outfits[0].combinationKey, `${G1}-${G2}`);
  assert.equal(fallbackResult.outfits[0].rejectedFallback, true);
  assert.match(
    fallbackResult.outfits[0].explanation,
    /previously rejected/i
  );

  // Integration through personalizeOutfitCandidates + recommendOutfits without inflating learnedSignals
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origGarmentFind = Garment.find;
  const origProfileFindOne = UserProfile.findOne;
  let profileSaveCalls = 0;

  try {
    PreferenceFeedback.find = () =>
      createChainableQuery([
        {
          userId: 'user-a',
          action: 'rejected',
          rating: 2,
          garmentIds: [G2, G1],
          createdAt: new Date(),
        },
      ]);
    WearHistory.find = () => createChainableQuery([]);
    Garment.find = () => createChainableQuery(TEST_GARMENTS);
    UserProfile.findOne = async () => ({
      ...BASE_PROFILE,
      save: async () => {
        profileSaveCalls += 1;
      },
    });

    const controllerRes = {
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
    };

    await recommendOutfits(
      { userId: 'user-a', query: { occasion: 'Casual', limit: '5' } },
      controllerRes
    );

    assert.equal(controllerRes.statusCode, 200);
    assert.equal(profileSaveCalls, 0);
    assert.equal(controllerRes.payload.allCandidatesRejectedFallback, false);
    assert.equal(
      controllerRes.payload.outfits.some(
        (o) => normalizeCombinationKey(o.items.map((i) => i.garment._id)) === `${G1}-${G2}`
      ),
      false
    );
    // Other outfits sharing G1 remain eligible
    assert.equal(
      controllerRes.payload.outfits.some(
        (o) => normalizeCombinationKey(o.items.map((i) => i.garment._id)) === `${G1}-${G3}`
      ),
      true
    );

    // Ensure personalizeOutfitCandidates works cleanly with direct call too
    const directPers = await personalizeOutfitCandidates('user-a', candidates, {
      preloadedProfile: BASE_PROFILE,
    });
    assert.equal(directPers.outfits.length, 1);
    assert.equal(directPers.outfits[0].combinationKey, `${G1}-${G3}`);
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    Garment.find = origGarmentFind;
    UserProfile.findOne = origProfileFindOne;
  }
});

test('Rejection memory excludes rejected shoe combo without letting remaining shoe clones crowd distinct core pairs', () => {
  const multiShoeWardrobe = [
    { _id: 'rt1', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 'rt2', name: 'Navy Shirt', category: 'Shirt', color: 'Navy', style: 'Casual', wearCount: 0 },
    { _id: 'rb1', name: 'Black Jeans', category: 'Jeans', color: 'Black', style: 'Casual', wearCount: 0 },
    { _id: 'rb2', name: 'Beige Chinos', category: 'Chinos', color: 'Beige', style: 'Casual', wearCount: 0 },
    { _id: 'rs1', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 'rs2', name: 'Tan Loafers', category: 'Loafers', color: 'Tan', style: 'Casual', wearCount: 0 },
    { _id: 'rs3', name: 'Grey Sneakers', category: 'Sneakers', color: 'Grey', style: 'Casual', wearCount: 0 },
  ];

  const pool = generateRuleBasedCandidates(multiShoeWardrobe, {
    occasion: 'Casual',
    limit: 12,
  });
  const firstCandidate = pool.outfits[0];
  const rejectedKey = normalizeCombinationKey(
    firstCandidate.items.map((i) => i.garment._id)
  );

  // Reject top look -> distinct core pairs (4 total) all appear in top 4 before same-core other-shoe clone repeats
  const afterReject = applyPersonalizationToCandidates({
    candidates: pool.outfits,
    profile: BASE_PROFILE,
    rejectedKeys: new Set([rejectedKey]),
  });

  assert.equal(afterReject.allCandidatesRejectedFallback, false);
  assert.equal(
    afterReject.outfits.some((o) => o.combinationKey === firstCandidate.combinationKey),
    false
  );
  const top4CoreKeys = afterReject.outfits.slice(0, 4).map(getCoreCombinationKey);
  assert.equal(new Set(top4CoreKeys).size, 4);

  // Newer positive feedback restores the combination cleanly
  const restoredSet = resolveRejectedCombinationSet(
    [
      {
        userId: 'user-a',
        action: 'rejected',
        garmentIds: firstCandidate.items.map((i) => i.garment._id),
        createdAt: new Date('2026-11-20T10:00:00Z'),
      },
      {
        userId: 'user-a',
        action: 'accepted',
        rating: 5,
        garmentIds: firstCandidate.items.map((i) => i.garment._id),
        createdAt: new Date('2026-11-22T10:00:00Z'),
      },
    ],
    'user-a'
  );
  const restored = applyPersonalizationToCandidates({
    candidates: pool.outfits,
    profile: BASE_PROFILE,
    rejectedKeys: restoredSet,
  });
  assert.equal(restored.outfits[0].combinationKey, firstCandidate.combinationKey);

  // All-rejected fallback still maintains diversity and preserves honest fallback notice
  const allKeys = new Set(
    pool.outfits.map((o) => normalizeCombinationKey(o.items.map((i) => i.garment._id)))
  );
  const allRejectedRes = applyPersonalizationToCandidates({
    candidates: pool.outfits,
    profile: BASE_PROFILE,
    rejectedKeys: allKeys,
  });
  assert.equal(allRejectedRes.allCandidatesRejectedFallback, true);
  assert.equal(
    new Set(allRejectedRes.outfits.slice(0, 4).map(getCoreCombinationKey)).size,
    4
  );
  assert.match(allRejectedRes.outfits[0].explanation, /previously rejected/i);
});


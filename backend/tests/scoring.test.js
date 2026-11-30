import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASE_SCORE_MAX,
  SUPPORTED_OCCASIONS,
  generateRuleBasedCandidates,
  getCoreCombinationKey,
} from '../src/services/recommendationEngine.js';
import {
  PERSONALIZATION_BOUNDS,
  applyPersonalizationToCandidates,
  computePersonalizationDelta,
} from '../src/services/personalizationService.js';

const SAMPLE_WARDROBE = [
  {
    _id: '6b0a81819ae135ee51993432',
    name: 'Orange Blue Jacket',
    category: 'Jacket',
    color: 'Orange Blue',
    style: 'Casual',
    season: 'Winter',
    wearCount: 0,
  },
  {
    _id: '6b0a86c99ae135ee51993433',
    name: 'White check Shirt',
    category: 'Shirt',
    color: 'White',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a883a9ae135ee51993434',
    name: 'Grey baggy trackpant',
    category: 'Trackpants',
    color: 'Grey',
    style: 'Streetwear',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a88e39ae135ee51993435',
    name: 'Black Jeans',
    category: 'Jeans',
    color: 'Black',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a893d9ae135ee51993436',
    name: 'Dark Blue Jeans',
    category: 'Jeans',
    color: 'Blue',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a8a819ae135ee51993437',
    name: 'Blue jacket',
    category: 'Jacket',
    color: 'Blue',
    style: 'Sporty',
    season: 'Winter',
    wearCount: 0,
  },
];

const RICH_WARDROBE = [
  ...SAMPLE_WARDROBE,
  { _id: 'tr1', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', wearCount: 0 },
  { _id: 'bl1', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', wearCount: 0 },
  { _id: 'ox1', name: 'Black Oxfords', category: 'Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
  { _id: 'sn1', name: 'White Sneakers', category: 'Shoes', color: 'White', style: 'Sporty', wearCount: 0 },
  { _id: 'ts1', name: 'Athletic Tee', category: 'T-shirt', color: 'Black', style: 'Sporty', wearCount: 0 },
  { _id: 'ku1', name: 'Cream Kurta', category: 'Traditional', color: 'Cream', style: 'Ethnic', wearCount: 0 },
  { _id: 'ac1', name: 'Silk Pocket Square', category: 'Accessories', color: 'Maroon', style: 'Formal', wearCount: 0 },
];

const MAX_POSITIVE_PROFILE = {
  personalizationEnabled: true,
  favoriteColors: ['White', 'Black', 'Blue', 'Orange', 'Charcoal', 'Navy'],
  dislikedColors: [],
  stylePreferences: ['Casual', 'Formal', 'Sporty', 'Streetwear', 'Ethnic'],
  preferredOccasions: SUPPORTED_OCCASIONS,
  learnedSignals: {
    acceptedColors: { white: 99, black: 99, blue: 99, orange: 99, charcoal: 99 },
    rejectedColors: {},
    acceptedStyles: { casual: 99, formal: 99, sporty: 99 },
    rejectedStyles: {},
  },
};

const MAX_NEGATIVE_PROFILE = {
  personalizationEnabled: true,
  favoriteColors: [],
  dislikedColors: ['White', 'Black', 'Blue', 'Orange', 'Grey'],
  stylePreferences: [],
  preferredOccasions: [],
  learnedSignals: {
    acceptedColors: {},
    rejectedColors: { white: 99, black: 99, blue: 99, orange: 99 },
    acceptedStyles: {},
    rejectedStyles: { casual: 99, formal: 99, streetwear: 99 },
  },
};

test('All nine occasions produce base and personalized scores strictly within 0..100', () => {
  for (const occasion of SUPPORTED_OCCASIONS) {
    const rule = generateRuleBasedCandidates(RICH_WARDROBE, {
      occasion,
      colorHint: 'white',
      limit: 12,
    });
    assert.ok(rule.outfits.length > 0, `Expected outfits for ${occasion}`);

    for (const outfit of rule.outfits) {
      assert.ok(outfit.baseScore >= 0 && outfit.baseScore <= BASE_SCORE_MAX);
    }

    const maxPos = applyPersonalizationToCandidates({
      candidates: rule.outfits,
      profile: MAX_POSITIVE_PROFILE,
    });
    for (const outfit of maxPos.outfits) {
      assert.ok(outfit.score >= 0 && outfit.score <= 100, `${occasion} max score ${outfit.score}`);
    }

    const recentKeys = new Set(rule.outfits.map((o) => o.combinationKey));
    const maxNeg = applyPersonalizationToCandidates({
      candidates: rule.outfits,
      profile: MAX_NEGATIVE_PROFILE,
      recentKeys,
    });
    for (const outfit of maxNeg.outfits) {
      assert.ok(outfit.score >= 0 && outfit.score <= 100, `${occasion} min score ${outfit.score}`);
    }
  }
});

test('Personalization delta obeys documented bounds and zero-effect when disabled', () => {
  const sameColorCandidate = {
    combinationKey: 'c1-c2-c3',
    occasion: 'Casual',
    baseScore: 70,
    reasons: ['Clean neutral look.'],
    items: [
      { slot: 'top', garment: { color: 'White', style: 'Casual' } },
      { slot: 'bottom', garment: { color: 'White', style: 'Casual' } },
      { slot: 'outerwear', garment: { color: 'White', style: 'Casual' } },
    ],
  };

  const posResult = computePersonalizationDelta({
    candidate: sameColorCandidate,
    profile: MAX_POSITIVE_PROFILE,
  });
  assert.ok(posResult.delta <= PERSONALIZATION_BOUNDS.maxDelta);
  assert.equal(posResult.delta, PERSONALIZATION_BOUNDS.maxDelta);

  // Single white item vs three white items must not multiply favorite-color bonus
  const singleWhiteCandidate = {
    ...sameColorCandidate,
    items: [{ slot: 'top', garment: { color: 'White', style: 'Casual' } }],
  };
  const singleWhiteDelta = computePersonalizationDelta({
    candidate: singleWhiteCandidate,
    profile: {
      personalizationEnabled: true,
      favoriteColors: ['White'],
      dislikedColors: [],
      stylePreferences: [],
      preferredOccasions: [],
      learnedSignals: {},
    },
  });
  const threeWhiteDelta = computePersonalizationDelta({
    candidate: sameColorCandidate,
    profile: {
      personalizationEnabled: true,
      favoriteColors: ['White'],
      dislikedColors: [],
      stylePreferences: [],
      preferredOccasions: [],
      learnedSignals: {},
    },
  });
  assert.equal(singleWhiteDelta.delta, PERSONALIZATION_BOUNDS.favoriteColorBonus);
  assert.equal(threeWhiteDelta.delta, PERSONALIZATION_BOUNDS.favoriteColorBonus);

  // Multiple disliked items must not stack infinitely
  const negResult = computePersonalizationDelta({
    candidate: sameColorCandidate,
    profile: MAX_NEGATIVE_PROFILE,
    recentKeys: new Set(['c1-c2-c3']),
  });
  assert.ok(negResult.delta >= PERSONALIZATION_BOUNDS.minDelta);
  assert.equal(negResult.delta, PERSONALIZATION_BOUNDS.minDelta);

  // Disabled personalization contributes 0
  const disabled = applyPersonalizationToCandidates({
    candidates: [sameColorCandidate],
    profile: { ...MAX_POSITIVE_PROFILE, personalizationEnabled: false },
    recentKeys: new Set(['c1-c2-c3']),
  });
  assert.equal(disabled.engineMode, 'rule-based');
  assert.equal(disabled.outfits[0].score, 70);
  assert.equal(disabled.outfits[0].source, 'rule-engine');
});

test('Multi-color garments match favorite/disliked color tokens and recent-wear penalty works', () => {
  const multiColorCandidate = {
    combinationKey: 'k-multi',
    occasion: 'Casual',
    baseScore: 75,
    reasons: ['Complementary jacket.'],
    items: [
      { slot: 'top', garment: { color: 'White', style: 'Casual' } },
      { slot: 'outerwear', garment: { color: 'Orange Blue', style: 'Casual' } },
    ],
  };

  const blueFav = computePersonalizationDelta({
    candidate: multiColorCandidate,
    profile: {
      personalizationEnabled: true,
      favoriteColors: ['Blue'],
      dislikedColors: [],
      stylePreferences: [],
      preferredOccasions: [],
      learnedSignals: {},
    },
  });
  assert.equal(blueFav.delta, PERSONALIZATION_BOUNDS.favoriteColorBonus);

  const orangeDisliked = computePersonalizationDelta({
    candidate: multiColorCandidate,
    profile: {
      personalizationEnabled: true,
      favoriteColors: [],
      dislikedColors: ['Orange'],
      stylePreferences: [],
      preferredOccasions: [],
      learnedSignals: {},
    },
  });
  assert.equal(orangeDisliked.delta, PERSONALIZATION_BOUNDS.dislikedColorPenalty);

  const recent = computePersonalizationDelta({
    candidate: multiColorCandidate,
    profile: {
      personalizationEnabled: true,
      favoriteColors: [],
      dislikedColors: [],
      stylePreferences: [],
      preferredOccasions: [],
      learnedSignals: {},
    },
    recentKeys: new Set(['k-multi']),
  });
  assert.equal(recent.delta, PERSONALIZATION_BOUNDS.recentWearPenalty);
});

test('Normalized ranking preserves suitability superiority over personalization', () => {
  const formalRule = generateRuleBasedCandidates(RICH_WARDROBE, {
    occasion: 'Formal',
    limit: 12,
  });
  const topFormal = formalRule.outfits[0];
  const fallbackFormal = formalRule.outfits.find((o) =>
    o.title.includes('Closest Available')
  );
  assert.ok(topFormal);
  assert.ok(fallbackFormal);
  assert.equal(topFormal.title.includes('Closest Available'), false);
  assert.ok(topFormal.baseScore > fallbackFormal.baseScore);

  // Even when fallback is favored and topFormal is unfavored, suitable Formal outfit still wins
  const extremeProfile = {
    personalizationEnabled: true,
    favoriteColors: ['Grey'],
    dislikedColors: ['Charcoal'],
    stylePreferences: ['Streetwear'],
    preferredOccasions: [],
    learnedSignals: {},
  };
  const ranked = applyPersonalizationToCandidates({
    candidates: [fallbackFormal, topFormal],
    profile: extremeProfile,
  });
  assert.equal(ranked.outfits[0].combinationKey, topFormal.combinationKey);
});

test('Accepted occasion personalization affects ranking within bounds and respects disabled toggle', () => {
  const casualCandidate = {
    combinationKey: 'occ-casual',
    occasion: 'Casual',
    baseScore: 76,
    reasons: ['Casual look.'],
    items: [{ slot: 'top', garment: { color: 'Grey', style: 'Minimal' } }],
  };
  const collegeCandidate = {
    combinationKey: 'occ-college',
    occasion: 'College',
    baseScore: 76,
    reasons: ['College look.'],
    items: [{ slot: 'top', garment: { color: 'Grey', style: 'Minimal' } }],
  };

  const acceptedProfile = {
    personalizationEnabled: true,
    favoriteColors: [],
    dislikedColors: [],
    stylePreferences: [],
    preferredOccasions: [],
    learnedSignals: {
      acceptedColors: {},
      rejectedColors: {},
      acceptedStyles: {},
      rejectedStyles: {},
      acceptedOccasions: { college: 5 },
    },
  };

  const collegeDelta = computePersonalizationDelta({
    candidate: collegeCandidate,
    profile: acceptedProfile,
  });
  assert.equal(collegeDelta.delta, PERSONALIZATION_BOUNDS.maxLearnedOccasionBonus);

  const ranked = applyPersonalizationToCandidates({
    candidates: [casualCandidate, collegeCandidate],
    profile: acceptedProfile,
  });
  assert.equal(ranked.outfits[0].occasion, 'College');
  assert.equal(ranked.outfits[0].score, 78);
  assert.equal(ranked.outfits[1].score, 76);

  // Disabled personalization contributes 0 even with acceptedOccasions
  const disabled = applyPersonalizationToCandidates({
    candidates: [collegeCandidate],
    profile: { ...acceptedProfile, personalizationEnabled: false },
  });
  assert.equal(disabled.outfits[0].score, 76);

  // Suitable Party outfit still beats unsuitable activewear Party fallback under acceptedOccasions + personalization
  const partyRes = generateRuleBasedCandidates(RICH_WARDROBE, {
    occasion: 'Party',
    limit: 30,
  });
  const goodParty = partyRes.outfits.find(
    (o) => !o.title.includes('Closest Available')
  );
  const badParty = partyRes.outfits.find((o) =>
    o.title.includes('Closest Available')
  );
  assert.ok(goodParty && badParty);
  const partyRanked = applyPersonalizationToCandidates({
    candidates: [badParty, goodParty],
    profile: MAX_POSITIVE_PROFILE,
  });
  assert.equal(partyRanked.outfits[0].combinationKey, goodParty.combinationKey);
});

test('Personalization reorders core pairs within bounds while maintaining post-personalization diversity', () => {
  const diverseWardrobe = [
    { _id: 'pt1', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 'pt2', name: 'Olive Shirt', category: 'Shirt', color: 'Olive', style: 'Minimal', wearCount: 0 },
    { _id: 'pt3', name: 'Black Tee', category: 'T-shirt', color: 'Black', style: 'Casual', wearCount: 0 },
    { _id: 'pb1', name: 'Beige Chinos', category: 'Chinos', color: 'Beige', style: 'Minimal', wearCount: 0 },
    { _id: 'pb2', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 },
    { _id: 'ps1', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 'ps2', name: 'Tan Loafers', category: 'Loafers', color: 'Tan', style: 'Minimal', wearCount: 0 },
    { _id: 'ps3', name: 'Black Sneakers', category: 'Sneakers', color: 'Black', style: 'Casual', wearCount: 0 },
  ];

  const rulePool = generateRuleBasedCandidates(diverseWardrobe, {
    occasion: 'Casual',
    limit: 18,
  });

  const oliveLovingProfile = {
    personalizationEnabled: true,
    favoriteColors: ['Olive', 'Beige'],
    dislikedColors: ['Black'],
    stylePreferences: ['Minimal'],
    preferredOccasions: ['Casual'],
    learnedSignals: {},
  };

  const personalized = applyPersonalizationToCandidates({
    candidates: rulePool.outfits,
    profile: oliveLovingProfile,
  });

  // Top 6 after personalization must still surface 6 distinct core outfits without shoe crowding
  const top6 = personalized.outfits.slice(0, 6);
  assert.equal(new Set(top6.map(getCoreCombinationKey)).size, 6);
  assert.ok(
    top6[0].items.some((i) => i.garment.color === 'Olive'),
    'Personalization should promote Olive core outfit cleanly'
  );

  // Bound verification for every re-ranked candidate
  const byKey = new Map(rulePool.outfits.map((c) => [c.combinationKey, c]));
  for (const ranked of personalized.outfits) {
    const base = byKey.get(ranked.combinationKey);
    const diff = ranked.score - Math.round(base.baseScore);
    assert.ok(
      diff >= PERSONALIZATION_BOUNDS.minDelta && diff <= PERSONALIZATION_BOUNDS.maxDelta,
      `Expected score delta within bounds, got ${diff}`
    );
  }
});


import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateRuleBasedCandidates,
  getAccessoryKind,
  getGarmentRole,
  isFormalShoe,
} from '../src/services/recommendationEngine.js';
import { handleConversationalStylingTurn } from '../src/services/assistantService.js';

const COMPLETE_EVENT_WARDROBE = [
  { _id: 'e-shirt', name: 'White Dress Shirt', category: 'Shirt', color: 'White', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: 'e-tee', name: 'Black Workout Tee', category: 'T-shirt', color: 'Black', style: 'Sporty', season: 'Summer', wearCount: 0 },
  { _id: 'e-trousers', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: 'e-jeans', name: 'Blue Slim Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: 'e-track', name: 'Grey Trackpants', category: 'Trackpants', color: 'Grey', style: 'Sporty', season: 'All-Season', wearCount: 0 },
  { _id: 'e-blazer', name: 'Navy Tailored Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: 'e-jacket', name: 'Olive Denim Jacket', category: 'Jacket', color: 'Olive', style: 'Casual', season: 'Winter', wearCount: 0 },
  { _id: 'e-sneaker1', name: 'White Sneakers', category: 'Shoes', color: 'White', style: 'Sporty', season: 'All-Season', wearCount: 0 },
  { _id: 'e-sneaker2', name: 'Running Trainers', category: 'Shoes', color: 'Grey', style: 'Sporty', season: 'All-Season', wearCount: 0 },
  { _id: 'e-sneaker3', name: 'Canvas Slip-ons', category: 'Shoes', color: 'Blue', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: 'e-formal-shoes', name: 'Black Leather Derbies', category: 'Formal Shoes', color: 'Black', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: 'e-tie', name: 'Navy Silk Tie', category: 'Tie', color: 'Navy', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: 'e-watch', name: 'Silver Classic Watch', category: 'Watch', color: 'Grey', style: 'Classic', season: 'All-Season', wearCount: 0 },
];

const TEST_PROFILE = {
  userId: 'event-test-user',
  personalizationEnabled: true,
  favoriteColors: ['Navy', 'White'],
  dislikedColors: [],
  stylePreferences: ['Formal', 'Classic'],
  preferredOccasions: ['Formal', 'Office'],
  budgetPreference: '2000-5000',
  learnedSignals: {},
};

const VALID_IDS = new Set(COMPLETE_EVENT_WARDROBE.map((g) => g._id));

test('New garment categories map to roles cleanly and preserve backwards compatibility', () => {
  assert.equal(getGarmentRole('Blazer'), 'outerwear');
  assert.equal(getGarmentRole('Coat'), 'outerwear');
  assert.equal(getGarmentRole('Formal Shoes'), 'shoes');
  assert.equal(getGarmentRole('Shoes'), 'shoes');
  assert.equal(getGarmentRole('Oxfords'), 'shoes');
  assert.equal(getGarmentRole('Tie'), 'accessory');
  assert.equal(getGarmentRole('Watch'), 'accessory');
  assert.equal(getGarmentRole('Accessories'), 'accessory');

  assert.equal(isFormalShoe(COMPLETE_EVENT_WARDROBE.find((g) => g._id === 'e-formal-shoes')), true);
  assert.equal(isFormalShoe(COMPLETE_EVENT_WARDROBE.find((g) => g._id === 'e-sneaker1')), false);
  assert.equal(getAccessoryKind(COMPLETE_EVENT_WARDROBE.find((g) => g._id === 'e-tie')), 'tie');
  assert.equal(getAccessoryKind(COMPLETE_EVENT_WARDROBE.find((g) => g._id === 'e-watch')), 'watch');
});

test('Formal and Interview select Blazer, Formal Shoes ahead of Sneakers, Tie and Watch with unique valid items', () => {
  for (const occasion of ['Formal', 'Interview']) {
    const res = generateRuleBasedCandidates(COMPLETE_EVENT_WARDROBE, {
      occasion,
      limit: 6,
    });
    assert.ok(res.outfits.length > 0);

    const topOutfit = res.outfits[0];
    assert.equal(topOutfit.title.includes('Closest Available'), false);
    const ids = topOutfit.items.map((i) => i.garment._id);
    assert.ok(ids.includes('e-shirt'));
    assert.ok(ids.includes('e-trousers'));
    assert.ok(ids.includes('e-blazer'));
    // Formal Shoes selected over the 3 Sneakers listed earlier in the array
    assert.ok(ids.includes('e-formal-shoes'));
    // Optional Tie and Watch included cleanly without duplication
    assert.ok(ids.includes('e-tie'));
    assert.ok(ids.includes('e-watch'));

    // Every item exists in wardrobe, no duplicate combinations or titles
    const seenCombos = new Set();
    const seenTitles = new Set();
    for (const o of res.outfits) {
      assert.equal(seenCombos.has(o.combinationKey), false);
      seenCombos.add(o.combinationKey);
      assert.equal(seenTitles.has(o.title), false);
      seenTitles.add(o.title);
      for (const item of o.items) {
        assert.ok(VALID_IDS.has(item.garment._id));
      }
    }
  }
});

test('Optional accessories do not make unsuitable Casual/Athletic outfits appear formally suitable', () => {
  const onlyHoodieJeansPlusFormalAccessories = [
    { _id: 'u-hoodie', name: 'Grey Hoodie', category: 'Hoodie', color: 'Grey', style: 'Casual', wearCount: 0 },
    { _id: 'u-jeans', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 },
    { _id: 'u-tie', name: 'Black Tie', category: 'Tie', color: 'Black', style: 'Formal', wearCount: 0 },
    { _id: 'u-watch', name: 'Classic Watch', category: 'Watch', color: 'Silver', style: 'Classic', wearCount: 0 },
    { _id: 'u-fshoes', name: 'Formal Shoes', category: 'Formal Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
  ];

  const formalRes = generateRuleBasedCandidates(onlyHoodieJeansPlusFormalAccessories, {
    occasion: 'Formal',
    limit: 4,
  });
  assert.ok(formalRes.outfits.length > 0);
  assert.ok(formalRes.outfits[0].title.includes('Closest Available'));
  assert.ok(formalRes.outfits[0].baseScore <= 72);
  // Formal tie is not inappropriately forced onto a Hoodie
  assert.equal(
    formalRes.outfits[0].items.some((i) => i.garment._id === 'u-tie'),
    false
  );
});

test('Casual and Gym exclude formal Tie and Watch accessories', () => {
  for (const occasion of ['Casual', 'Gym']) {
    const res = generateRuleBasedCandidates(COMPLETE_EVENT_WARDROBE, {
      occasion,
      limit: 6,
    });
    assert.ok(res.outfits.length > 0);
    for (const outfit of res.outfits) {
      assert.equal(
        outfit.items.some((i) => i.slot === 'accessory'),
        false,
        `${occasion} must not force accessories`
      );
      if (occasion === 'Gym') {
        assert.equal(
          outfit.items.some((i) => i.garment._id === 'e-formal-shoes'),
          false
        );
      }
    }
  }
});

test('Wedding pairs compatible Watch/Pocket Square with Traditional attire while skipping Western neckties', () => {
  const weddingWardrobe = [
    ...COMPLETE_EVENT_WARDROBE,
    { _id: 'e-kurta', name: 'Ivory Silk Kurta', category: 'Traditional', color: 'Ivory', style: 'Ethnic', wearCount: 0 },
    { _id: 'e-ps', name: 'Maroon Pocket Square', category: 'Accessories', color: 'Maroon', style: 'Classic', wearCount: 0 },
  ];

  const weddingRes = generateRuleBasedCandidates(weddingWardrobe, {
    occasion: 'Wedding',
    limit: 8,
  });
  const kurtaLook = weddingRes.outfits.find((o) => o.top?._id === 'e-kurta');
  assert.ok(kurtaLook);
  // Watch / Pocket Square allowed on Traditional look; Western tie excluded on Kurta
  assert.equal(
    kurtaLook.items.some((i) => i.garment._id === 'e-tie'),
    false
  );
  assert.ok(kurtaLook.items.some((i) => i.slot === 'accessory'));
});

test('Missing accessories and missing formal shoes are reported honestly without inventing garments', () => {
  const minimalFormalWardrobe = [
    { _id: 'm-shirt', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Formal', wearCount: 0 },
    { _id: 'm-trousers', name: 'Navy Trousers', category: 'Trousers', color: 'Navy', style: 'Formal', wearCount: 0 },
    { _id: 'm-sneaker', name: 'Running Sneakers', category: 'Shoes', color: 'White', style: 'Sporty', wearCount: 0 },
  ];

  const res = generateRuleBasedCandidates(minimalFormalWardrobe, {
    occasion: 'Formal',
    limit: 4,
  });
  assert.ok(res.outfits.length > 0);
  const topOutfit = res.outfits[0];
  // Only 3 real wardrobe items at most — never invents blazer, formal shoes, tie, or watch
  for (const item of topOutfit.items) {
    assert.ok(['m-shirt', 'm-trousers', 'm-sneaker'].includes(item.garment._id));
  }
  const missingSlots = topOutfit.missingItems.map((m) => m.slot);
  assert.ok(missingSlots.includes('outerwear'));
  assert.ok(missingSlots.includes('shoes'));
  assert.ok(missingSlots.includes('accessory'));
});

test('Multi-turn assistant supports complete formal look, tie/blazer inclusion, and formal shoe availability checks', async () => {
  // 1. User owns Blazer, Tie, Formal Shoes
  const t1 = await handleConversationalStylingTurn({
    userId: 'event-test-user',
    garments: COMPLETE_EVENT_WARDROBE,
    prompt: 'Suggest a complete formal look.',
    profile: TEST_PROFILE,
  });
  assert.equal(t1.intent.occasion, 'Formal');
  assert.ok(t1.recommendedOutfit.items.some((i) => i.garment._id === 'e-blazer'));
  assert.ok(t1.recommendedOutfit.items.some((i) => i.garment._id === 'e-formal-shoes'));
  assert.ok(t1.recommendedOutfit.items.some((i) => i.garment._id === 'e-tie'));

  // 2. Follow-up in Office context: "Include a tie." & "Use my blazer."
  const tOffice = await handleConversationalStylingTurn({
    userId: 'event-test-user',
    garments: COMPLETE_EVENT_WARDROBE,
    prompt: 'Office outfit for today',
    profile: TEST_PROFILE,
  });
  assert.equal(tOffice.nextState.currentOccasion, 'Office');

  const tTie = await handleConversationalStylingTurn({
    userId: 'event-test-user',
    garments: COMPLETE_EVENT_WARDROBE,
    prompt: 'Include a tie and use my blazer.',
    previousState: tOffice.nextState,
    profile: TEST_PROFILE,
  });
  assert.equal(tTie.nextState.currentOccasion, 'Office');
  assert.ok(tTie.recommendedOutfit.items.some((i) => i.garment._id === 'e-tie'));
  assert.ok(tTie.recommendedOutfit.items.some((i) => i.garment._id === 'e-blazer'));

  // 3. Availability check when formal shoes ARE owned (preserves Office occasion!)
  const tHasShoes = await handleConversationalStylingTurn({
    userId: 'event-test-user',
    garments: COMPLETE_EVENT_WARDROBE,
    prompt: 'Do I have formal shoes for this outfit?',
    previousState: tTie.nextState,
    profile: TEST_PROFILE,
  });
  assert.equal(tHasShoes.nextState.currentOccasion, 'Office');
  assert.match(tHasShoes.reply, /Yes, you own Black Leather Derbies/i);

  // 4. Availability check when formal shoes are NOT owned (honest missing report, no hallucination)
  const noFormalShoesWardrobe = COMPLETE_EVENT_WARDROBE.filter(
    (g) => g._id !== 'e-formal-shoes'
  );
  const tMissingShoes = await handleConversationalStylingTurn({
    userId: 'event-test-user',
    garments: noFormalShoesWardrobe,
    prompt: 'Do I have formal shoes for this outfit?',
    previousState: { currentOccasion: 'Office', constraints: {} },
    profile: TEST_PROFILE,
  });
  assert.equal(tMissingShoes.nextState.currentOccasion, 'Office');
  assert.match(tMissingShoes.reply, /No, you do not currently have formal shoes saved/i);
  assert.ok(tMissingShoes.recommendedOutfit.missingItems.some((m) => m.slot === 'shoes'));
});


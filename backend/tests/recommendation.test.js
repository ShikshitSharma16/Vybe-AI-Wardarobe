import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SUPPORTED_OCCASIONS,
  buildOutfitTitle,
  diversifyRankedCandidates,
  evaluateColorPair,
  extractColorTokens,
  generateRuleBasedCandidates,
  getCoreCombinationKey,
  getGarmentRole,
  resolveEffectiveCategory,
  scoreOccasionFit,
  selectBestOutfitForContext,
} from '../src/services/recommendationEngine.js';
import { parseStylingPrompt } from '../src/services/assistantService.js';
import { computePersonalizationDelta } from '../src/services/personalizationService.js';
import { enrichMissingItemsWithShoppingGuidance } from '../src/services/shoppingService.js';

const USER_SAMPLE_WARDROBE = [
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
    category: 'Other',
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

test('parseStylingPrompt resolves gym and workout requests to Gym', () => {
  assert.equal(parseStylingPrompt('I have to go to gym').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I have a workout tomorrow').occasion, 'Gym');
  assert.equal(parseStylingPrompt('Going for fitness training').occasion, 'Gym');
  assert.equal(parseStylingPrompt('Morning jogging and running exercise').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I have a work meeting').occasion, 'Office');
});

test('trackpant categories and existing Grey baggy trackpant resolve to bottom safely', () => {
  assert.equal(getGarmentRole('Trackpants'), 'bottom');
  assert.equal(getGarmentRole('Joggers'), 'bottom');
  assert.equal(getGarmentRole('Sweatpants'), 'bottom');

  const trackpant = USER_SAMPLE_WARDROBE.find(
    (g) => g._id === '6b0a883a9ae135ee51993434'
  );
  assert.equal(resolveEffectiveCategory(trackpant), 'trackpants');
  assert.equal(getGarmentRole(trackpant), 'bottom');

  // Arbitrary Other items without explicit evidence must remain 'other'
  assert.equal(
    getGarmentRole({ name: 'Vintage keepsake piece', category: 'Other' }),
    'other'
  );
  // Explicit non-Other category must take precedence over name
  assert.equal(
    getGarmentRole({ name: 'Trackpant inspired jacket', category: 'Jacket' }),
    'outerwear'
  );
});

test('Gym scoring prefers trackpants over jeans and flags missing athletic items honestly', async () => {
  assert.ok(SUPPORTED_OCCASIONS.includes('Gym'));

  const trackpant = USER_SAMPLE_WARDROBE.find(
    (g) => g._id === '6b0a883a9ae135ee51993434'
  );
  const jeans = USER_SAMPLE_WARDROBE.find(
    (g) => g._id === '6b0a88e39ae135ee51993435'
  );

  assert.ok(
    scoreOccasionFit(trackpant, 'Gym') > scoreOccasionFit(jeans, 'Gym'),
    'Trackpant must score higher than Jeans for Gym'
  );

  const gymResult = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Gym',
    limit: 6,
  });

  assert.ok(gymResult.outfits.length >= 1);
  const topCandidate = gymResult.outfits[0];
  assert.equal(topCandidate.occasion, 'Gym');
  assert.equal(topCandidate.bottom._id, '6b0a883a9ae135ee51993434');
  assert.ok(
    topCandidate.title.includes('Closest Available'),
    'Fallback gym outfit should clearly indicate it is closest available'
  );
  assert.ok(
    topCandidate.reasons.some((r) => r.includes('fallback')),
    'Explanation should honestly explain fallback items when athletic top is missing'
  );

  const missingSlots = topCandidate.missingItems.map((m) => m.slot);
  assert.ok(missingSlots.includes('top'));
  assert.ok(missingSlots.includes('shoes'));

  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    topCandidate.missingItems,
    { occasion: 'Gym', budgetPreference: '2000-5000' }
  );
  assert.ok(enrichedMissing.every((m) => Boolean(m.buyingTip)));

  // A jeans fallback candidate must rank below the trackpant candidate and flag bottom gap too
  const jeansCandidate = gymResult.outfits.find(
    (o) => o.bottom._id === '6b0a88e39ae135ee51993435'
  );
  assert.ok(jeansCandidate);
  assert.ok(topCandidate.baseScore > jeansCandidate.baseScore);
  assert.ok(jeansCandidate.missingItems.some((m) => m.slot === 'bottom'));
});

test('Full athletic wardrobe produces standard Active Gym Look without top/bottom fallback warnings', () => {
  const athleticWardrobe = [
    { _id: 't1', name: 'Dri-Fit Tee', category: 'T-shirt', color: 'Black', style: 'Sporty', wearCount: 0 },
    { _id: 'b1', name: 'Charcoal Joggers', category: 'Joggers', color: 'Grey', style: 'Sporty', wearCount: 0 },
    { _id: 's1', name: 'Running Sneakers', category: 'Shoes', color: 'White', style: 'Sporty', wearCount: 0 },
  ];

  const gymResult = generateRuleBasedCandidates(athleticWardrobe, {
    occasion: 'Gym',
    limit: 5,
  });

  assert.equal(gymResult.outfits.length, 1);
  assert.equal(
    gymResult.outfits[0].title,
    'Dri-Fit Tee, Charcoal Joggers & Running Sneakers'
  );
  assert.equal(gymResult.outfits[0].missingItems.length, 0);
});

test('Dynamic outfit titles distinguish combinations, jackets, traditional looks, and missing names', () => {
  // Different bottoms (including the two different jeans) receive distinct titles in Casual
  const casualResult = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Casual',
    limit: 12,
  });
  const casualTitles = casualResult.outfits.map((o) => o.title);
  assert.ok(casualTitles.includes('White check Shirt & Grey baggy trackpant'));
  assert.ok(casualTitles.includes('White check Shirt & Black Jeans'));
  assert.ok(casualTitles.includes('White check Shirt & Dark Blue Jeans'));
  assert.equal(new Set(casualTitles).size, casualTitles.length);

  // Jacket inclusion changes the title (Other includes outerwear)
  const otherResult = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Other',
    limit: 12,
  });
  const otherTitles = otherResult.outfits.map((o) => o.title);
  assert.ok(
    otherTitles.includes('White check Shirt, Black Jeans & Orange Blue Jacket')
  );
  assert.ok(
    otherTitles.includes('White check Shirt, Dark Blue Jeans & Orange Blue Jacket')
  );
  assert.equal(new Set(otherTitles).size, otherTitles.length);

  // Gym fallback preserves 'Closest Available' and garment names
  const gymFallback = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Gym',
    limit: 6,
  });
  assert.equal(
    gymFallback.outfits[0].title,
    'White check Shirt & Grey baggy trackpant · Closest Available'
  );
  assert.equal(
    new Set(gymFallback.outfits.map((o) => o.title)).size,
    gymFallback.outfits.length
  );

  // Traditional outfit titles include shoes/accessories and stay unique across shoes
  const weddingWardrobe = [
    { _id: 'ku1', name: 'Cream Kurta', category: 'Traditional', color: 'Cream', style: 'Ethnic', wearCount: 0 },
    { _id: 'sh1', name: 'Tan Mojaris', category: 'Shoes', color: 'Tan', style: 'Ethnic', wearCount: 0 },
    { _id: 'sh2', name: 'Black Loafers', category: 'Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
    { _id: 'ac1', name: 'Silk Pocket Square', category: 'Accessories', color: 'Maroon', style: 'Ethnic', wearCount: 0 },
  ];
  const weddingResult = generateRuleBasedCandidates(weddingWardrobe, {
    occasion: 'Wedding',
    limit: 5,
  });
  assert.equal(weddingResult.outfits.length, 2);
  assert.equal(
    weddingResult.outfits[0].title,
    'Cream Kurta, Tan Mojaris & Silk Pocket Square'
  );
  assert.equal(
    weddingResult.outfits[1].title,
    'Cream Kurta, Black Loafers & Silk Pocket Square'
  );

  // Missing garment names fall back cleanly without crashing or producing 'undefined'
  const safeTitle = buildOutfitTitle({
    items: [
      { slot: 'top', garment: { _id: 'x1', name: '   ', category: 'Shirt' } },
      { slot: 'bottom', garment: { _id: 'x2', category: 'Other' } },
    ],
    occasion: 'Casual',
  });
  assert.equal(safeTitle, 'Shirt & Bottom');

  // Excessively long names are truncated cleanly
  const longTitle = buildOutfitTitle({
    items: [
      { slot: 'top', garment: { name: 'Super Oversized Heavyweight Vintage Graphic Pullover Cotton Hoodie' } },
      { slot: 'bottom', garment: { name: 'Relaxed Fit Distressed Indigo Selvedge Denim Jeans' } },
    ],
    occasion: 'Casual',
  });
  assert.ok(longTitle.length <= 76);
  assert.ok(longTitle.includes('…'));
});

test('Multi-colour tokenization and orange harmony rules behave safely', () => {
  assert.deepEqual(extractColorTokens('Orange Blue'), ['orange', 'blue']);
  assert.deepEqual(extractColorTokens('Dark Blue'), ['blue']);
  assert.deepEqual(extractColorTokens('Light Grey'), ['grey']);
  assert.deepEqual(extractColorTokens('White check'), ['white']);
  assert.deepEqual(extractColorTokens('check baggy'), []);

  const orangeBlueHarmony = evaluateColorPair('Orange', 'Blue');
  assert.equal(orangeBlueHarmony.score, 9);

  const whiteCheckTonal = evaluateColorPair('White check', 'White');
  assert.equal(whiteCheckTonal.score, 8);

  const orangeBlueVsBlue = evaluateColorPair('Orange Blue', 'Dark Blue');
  assert.equal(orangeBlueVsBlue.score, 9);
});

test('Casual outfits offer both unlayered and compatible jacket looks across multiple jackets', () => {
  const casualTop6 = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Casual',
    limit: 6,
  });

  const hasLayered = casualTop6.outfits.some((o) =>
    o.items.some((i) => i.slot === 'outerwear')
  );
  const hasUnlayered = casualTop6.outfits.some(
    (o) => !o.items.some((i) => i.slot === 'outerwear')
  );
  assert.ok(hasLayered, 'Casual top 6 should include layered jacket options');
  assert.ok(hasUnlayered, 'Casual top 6 should also include unlayered options');

  const casualAll = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Casual',
    limit: 12,
  });
  const usedJacketIds = new Set(
    casualAll.outfits
      .flatMap((o) => o.items)
      .filter((i) => i.slot === 'outerwear')
      .map((i) => i.garment._id)
  );
  assert.ok(usedJacketIds.has('6b0a81819ae135ee51993432'), 'Orange Blue Jacket considered');
  assert.ok(usedJacketIds.has('6b0a8a819ae135ee51993437'), 'Blue jacket considered');

  // Dynamic titles include the jacket when present
  const layeredLook = casualTop6.outfits.find((o) =>
    o.items.some((i) => i.slot === 'outerwear')
  );
  const outerName = layeredLook.items.find((i) => i.slot === 'outerwear').garment.name;
  assert.ok(layeredLook.title.includes(outerName));

  // Deduplication: combinationKeys and titles are unique
  const keys = casualAll.outfits.map((o) => o.combinationKey);
  assert.equal(new Set(keys).size, keys.length);
  const titles = casualAll.outfits.map((o) => o.title);
  assert.equal(new Set(titles).size, titles.length);
});

test('Outerwear scoring prefers color-compatible and occasion-appropriate jackets', () => {
  const compatibilityWardrobe = [
    { _id: 'top1', name: 'Green Polo', category: 'Shirt', color: 'Green', style: 'Casual', wearCount: 0 },
    { _id: 'bot1', name: 'Red Chinos', category: 'Trousers', color: 'Red', style: 'Casual', wearCount: 0 },
    { _id: 'jk1', name: 'Purple Clash Jacket', category: 'Jacket', color: 'Purple', style: 'Casual', wearCount: 0 },
    { _id: 'jk2', name: 'White Layer Jacket', category: 'Jacket', color: 'White', style: 'Casual', wearCount: 0 },
  ];

  const officeResult = generateRuleBasedCandidates(compatibilityWardrobe, {
    occasion: 'Office',
    limit: 4,
  });
  const chosenOuterwear = officeResult.outfits[0].items.find(
    (i) => i.slot === 'outerwear'
  );
  assert.equal(chosenOuterwear?.garment._id, 'jk2');
});

test('Existing Casual, College, Office, Formal, and Wedding occasions remain functional', () => {
  const richWardrobe = [
    ...USER_SAMPLE_WARDROBE,
    { _id: 'tr1', name: 'Navy Chinos', category: 'Trousers', color: 'Navy', style: 'Formal', wearCount: 0 },
    { _id: 'sh1', name: 'Oxford Shoes', category: 'Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
    { _id: 'ku1', name: 'Cream Kurta', category: 'Traditional', color: 'Cream', style: 'Ethnic', wearCount: 0 },
  ];

  for (const occasion of ['Casual', 'College', 'Office', 'Formal', 'Wedding']) {
    const result = generateRuleBasedCandidates(richWardrobe, { occasion, limit: 5 });
    assert.ok(result.outfits.length > 0, `Expected outfits for ${occasion}`);
    const first = result.outfits[0];
    assert.equal(first.occasion, occasion);
    assert.ok(Array.isArray(first.items) && first.items.length > 0);
    assert.ok(Array.isArray(first.missingItems));
    assert.ok(Array.isArray(first.reasons));
    assert.equal(typeof first.baseScore, 'number');
  }
});

test('Formality integrity: Formal, Interview, Office, and Wedding penalize casual/trackpant items and report honest fallbacks', () => {
  const trackpant = USER_SAMPLE_WARDROBE.find((g) => g._id === '6b0a883a9ae135ee51993434');
  const jeans = USER_SAMPLE_WARDROBE.find((g) => g._id === '6b0a88e39ae135ee51993435');
  const casualJacket = USER_SAMPLE_WARDROBE.find((g) => g._id === '6b0a81819ae135ee51993432');
  const formalTrousers = { _id: 'tr-f', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', wearCount: 0 };
  const formalBlazer = { _id: 'bl-f', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', wearCount: 0 };

  for (const occasion of ['Formal', 'Interview', 'Office', 'Wedding']) {
    assert.ok(
      scoreOccasionFit(formalTrousers, occasion) > scoreOccasionFit(jeans, occasion),
      `Trousers must outscore Jeans in ${occasion}`
    );
    assert.ok(
      scoreOccasionFit(jeans, occasion) > scoreOccasionFit(trackpant, occasion),
      `Jeans must outscore Trackpants in ${occasion}`
    );
    assert.ok(
      scoreOccasionFit(formalBlazer, occasion) > scoreOccasionFit(casualJacket, occasion),
      `Formal Blazer must outscore Casual Jacket in ${occasion}`
    );
  }

  // With the current casual wardrobe (no trousers, no blazer, no traditional wear):
  // 1) Formal and Interview reject casual/sporty jackets and mark Closest Available
  for (const occasion of ['Formal', 'Interview']) {
    const res = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, { occasion, limit: 6 });
    const top = res.outfits[0];
    assert.ok(top.title.includes('Closest Available'), `${occasion} fallback must be labeled Closest Available`);
    assert.equal(
      top.items.some((i) => i.slot === 'outerwear'),
      false,
      `${occasion} must not treat casual/sporty Jacket as formal outerwear`
    );
    assert.notEqual(top.bottom._id, trackpant._id, `${occasion} must not rank trackpants first`);
    const missingSlots = top.missingItems.map((m) => m.slot);
    assert.ok(missingSlots.includes('bottom'));
    assert.ok(missingSlots.includes('outerwear'));
    assert.ok(missingSlots.includes('shoes'));
  }

  // 2) Office ranks jeans ahead of trackpants and flags missing tailored trousers & blazer
  const officeRes = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, { occasion: 'Office', limit: 6 });
  assert.notEqual(officeRes.outfits[0].bottom._id, trackpant._id);
  assert.ok(officeRes.outfits[0].title.includes('Closest Available'));
  assert.ok(officeRes.outfits[0].missingItems.some((m) => m.slot === 'bottom'));
  assert.ok(officeRes.outfits[0].missingItems.some((m) => m.slot === 'outerwear'));

  // 3) Wedding does not rank trackpants as festive attire and flags missing traditional/festive wear
  const weddingRes = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, { occasion: 'Wedding', limit: 6 });
  assert.notEqual(weddingRes.outfits[0].bottom._id, trackpant._id);
  assert.ok(weddingRes.outfits[0].title.includes('Closest Available'));
  assert.equal(
    weddingRes.outfits[0].items.some((i) => i.slot === 'outerwear'),
    false
  );
  assert.ok(weddingRes.outfits[0].missingItems.some((m) => m.slot === 'traditional'));
  assert.ok(weddingRes.outfits[0].missingItems.some((m) => m.slot === 'outerwear'));

  // 4) With full formal items, Formal drops Closest Available and uses Blazer + Trousers
  const fullFormalWardrobe = [
    { _id: 'fs1', name: 'Crisp Dress Shirt', category: 'Shirt', color: 'White', style: 'Formal', wearCount: 0 },
    formalTrousers,
    formalBlazer,
    { _id: 'ox1', name: 'Black Oxfords', category: 'Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
    { _id: 'ac1', name: 'Leather Belt', category: 'Accessories', color: 'Black', style: 'Formal', wearCount: 0 },
  ];
  const fullFormalRes = generateRuleBasedCandidates(fullFormalWardrobe, { occasion: 'Formal', limit: 4 });
  assert.equal(fullFormalRes.outfits[0].title.includes('Closest Available'), false);
  assert.equal(fullFormalRes.outfits[0].missingItems.length, 0);
  assert.ok(
    fullFormalRes.outfits[0].items.some((i) => i.slot === 'outerwear' && i.garment._id === 'bl-f')
  );
});

test('Assistant recognizes work out / working out as Gym and new color keywords cleanly', () => {
  assert.equal(parseStylingPrompt('I need to work out').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I am working out tomorrow').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I am working out tomorrow').timeContext, 'tomorrow');
  assert.equal(parseStylingPrompt('I have to work out today').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I have to work out today').timeContext, 'today');
  assert.equal(parseStylingPrompt('I am going to the gym').occasion, 'Gym');

  assert.equal(parseStylingPrompt('I need to go to work').occasion, 'Office');
  assert.equal(parseStylingPrompt('Office presentation today').occasion, 'Office');

  assert.equal(parseStylingPrompt('I need an orange outfit').colorHint, 'orange');
  assert.equal(parseStylingPrompt('I want yellow clothes').colorHint, 'yellow');
  assert.equal(parseStylingPrompt('charcoal outfit').colorHint, 'charcoal');
  assert.equal(parseStylingPrompt('red party look').colorHint, 'red');
  assert.equal(parseStylingPrompt('purple evening dress shirt').colorHint, 'purple');
  assert.equal(parseStylingPrompt('khaki chinos').colorHint, 'khaki');
  // Ensure 'red' does not falsely trigger on 'preferred'
  assert.equal(parseStylingPrompt('preferred casual outfit').colorHint, null);
});

test('Teal, Coral, Ivory, Mustard and Denim colour recognition and invalid colour guard', () => {
  assert.deepEqual(extractColorTokens('Teal'), ['teal']);
  assert.deepEqual(extractColorTokens('Coral'), ['coral']);
  assert.deepEqual(extractColorTokens('Ivory'), ['ivory']);
  assert.deepEqual(extractColorTokens('Mustard'), ['mustard']);
  assert.deepEqual(extractColorTokens('Denim'), ['denim']);
  assert.deepEqual(extractColorTokens('Teal striped'), ['teal']);
  assert.deepEqual(extractColorTokens('Coral Denim'), ['coral', 'denim']);
  assert.deepEqual(extractColorTokens('striped check'), []);

  assert.equal(evaluateColorPair('Teal', 'White').score, 10);
  assert.equal(evaluateColorPair('Coral', 'Coral').score, 2);
  assert.equal(evaluateColorPair('Teal', 'Coral').score, 9);
  assert.equal(evaluateColorPair('Ivory', 'Navy').score, 12);
  assert.equal(evaluateColorPair('Mustard', 'Denim').score, 10);
  assert.equal(evaluateColorPair('Denim', 'White').score, 12);
  assert.equal(evaluateColorPair('striped', 'check').score, 0);

  // Assistant prompts detect new colors
  assert.equal(parseStylingPrompt('I need a teal shirt').colorHint, 'teal');
  assert.equal(parseStylingPrompt('Coral party outfit').colorHint, 'coral');
  assert.equal(parseStylingPrompt('Ivory wedding kurta').colorHint, 'ivory');
  assert.equal(parseStylingPrompt('Mustard casual look').colorHint, 'mustard');
  assert.equal(parseStylingPrompt('Denim jacket look').colorHint, 'denim');
});

test('Party penalizes Trackpants while preserving Jeans, Streetwear, and Gym Trackpants', () => {
  const trackpant = USER_SAMPLE_WARDROBE.find((g) => g._id === '6b0a883a9ae135ee51993434');
  const jeans = USER_SAMPLE_WARDROBE.find((g) => g._id === '6b0a88e39ae135ee51993435');

  assert.ok(
    scoreOccasionFit(jeans, 'Party') > scoreOccasionFit(trackpant, 'Party'),
    'Jeans must outscore Trackpants for Party'
  );
  assert.ok(
    scoreOccasionFit(trackpant, 'Gym') > scoreOccasionFit(jeans, 'Gym'),
    'Gym Trackpants scoring remains higher than Jeans'
  );

  const partyRes = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Party',
    limit: 6,
  });
  assert.equal(partyRes.outfits[0].bottom._id, '6b0a88e39ae135ee51993435');
  assert.equal(partyRes.outfits[0].title.includes('Closest Available'), false);

  const trackpantParty = partyRes.outfits.find(
    (o) => o.bottom._id === trackpant._id
  );
  assert.ok(trackpantParty);
  assert.ok(trackpantParty.title.includes('Closest Available'));
  assert.ok(trackpantParty.missingItems.some((m) => m.slot === 'bottom'));
  assert.ok(partyRes.outfits[0].baseScore > trackpantParty.baseScore);

  // Appropriate streetwear with jeans is NOT penalized or marked Closest Available
  const streetwearPartyWardrobe = [
    { _id: 'sw-t', name: 'Graphic Tee', category: 'T-shirt', color: 'Black', style: 'Streetwear', wearCount: 0 },
    { _id: 'sw-b', name: 'Slim Black Jeans', category: 'Jeans', color: 'Black', style: 'Streetwear', wearCount: 0 },
    { _id: 'sw-j', name: 'Bomber Jacket', category: 'Jacket', color: 'Olive', style: 'Streetwear', wearCount: 0 },
  ];
  const swParty = generateRuleBasedCandidates(streetwearPartyWardrobe, {
    occasion: 'Party',
    limit: 4,
  });
  assert.equal(swParty.outfits[0].title.includes('Closest Available'), false);
});

test('Seasonal Today Pick avoids Winter jackets in Summer and prefers suitable looks', () => {
  const summerCandidates = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Casual',
    seasonHint: 'Summer',
    limit: 6,
  });
  const summerPick = selectBestOutfitForContext(summerCandidates.outfits, {
    seasonHint: 'Summer',
  });
  assert.ok(summerPick);
  assert.equal(
    summerPick.items.some((i) => i.garment.season === 'Winter'),
    false,
    'Summer Today Pick must avoid Winter-tagged jackets'
  );

  // No-season fallback preserves normal top Casual pick
  const defaultCandidates = generateRuleBasedCandidates(USER_SAMPLE_WARDROBE, {
    occasion: 'Casual',
    limit: 6,
  });
  const defaultPick = selectBestOutfitForContext(defaultCandidates.outfits);
  assert.equal(defaultPick?.combinationKey, defaultCandidates.outfits[0].combinationKey);

  // Closest Available is bypassed when a genuinely suitable outfit exists
  const mixed = [
    { combinationKey: 'fallback', title: 'Shirt & Jeans · Closest Available', items: [] },
    { combinationKey: 'good', title: 'Shirt & Trousers', items: [] },
  ];
  assert.equal(selectBestOutfitForContext(mixed)?.combinationKey, 'good');
});

test('Core combination key ignores shoes, outerwear, and accessories while preserving traditional and synthetic keys', () => {
  const twoPieceA = {
    items: [
      { slot: 'top', garment: { _id: 'top-1', category: 'Shirt' } },
      { slot: 'bottom', garment: { _id: 'bot-1', category: 'Trousers' } },
      { slot: 'outerwear', garment: { _id: 'out-1', category: 'Blazer' } },
      { slot: 'shoes', garment: { _id: 'shoe-1', category: 'Shoes' } },
      { slot: 'accessory', garment: { _id: 'acc-1', category: 'Watch' } },
    ],
  };
  const twoPieceB = {
    items: [
      { slot: 'bottom', garment: { _id: 'bot-1', category: 'Trousers' } },
      { slot: 'top', garment: { _id: 'top-1', category: 'Shirt' } },
      { slot: 'shoes', garment: { _id: 'shoe-2', category: 'Loafers' } },
    ],
  };
  const twoPieceC = {
    items: [
      { slot: 'top', garment: { _id: 'top-1', category: 'Shirt' } },
      { slot: 'bottom', garment: { _id: 'bot-2', category: 'Jeans' } },
    ],
  };

  assert.equal(getCoreCombinationKey(twoPieceA), 'bot-1-top-1');
  assert.equal(getCoreCombinationKey(twoPieceA), getCoreCombinationKey(twoPieceB));
  assert.notEqual(getCoreCombinationKey(twoPieceA), getCoreCombinationKey(twoPieceC));

  const tradKey = getCoreCombinationKey({
    items: [
      { slot: 'traditional', garment: { _id: 'kurta-1', category: 'Traditional' } },
      { slot: 'shoes', garment: { _id: 'shoe-1', category: 'Shoes' } },
      { slot: 'accessory', garment: { _id: 'acc-2', category: 'Pocket Square' } },
    ],
  });
  assert.equal(tradKey, 'kurta-1');

  assert.equal(getCoreCombinationKey(null), '');
  assert.equal(getCoreCombinationKey({ combinationKey: 'fallback-synth' }), 'fallback-synth');
});

test('Diversity selection picks distinct core combinations first, backfills small wardrobes, preserves suitability, and stays deterministic', () => {
  // Test A: Multiple core combinations (3 tops x 3 bottoms x 3 shoes, limit 6)
  const richCasualWardrobe = [
    { _id: 't1', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 't2', name: 'Navy Polo', category: 'Polo', color: 'Navy', style: 'Casual', wearCount: 0 },
    { _id: 't3', name: 'Olive Tee', category: 'T-shirt', color: 'Olive', style: 'Casual', wearCount: 0 },
    { _id: 'b1', name: 'Black Jeans', category: 'Jeans', color: 'Black', style: 'Casual', wearCount: 0 },
    { _id: 'b2', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 },
    { _id: 'b3', name: 'Beige Chinos', category: 'Chinos', color: 'Beige', style: 'Casual', wearCount: 0 },
    { _id: 's1', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', wearCount: 0 },
    { _id: 's2', name: 'Black Sneakers', category: 'Sneakers', color: 'Black', style: 'Casual', wearCount: 0 },
    { _id: 's3', name: 'Tan Loafers', category: 'Loafers', color: 'Tan', style: 'Casual', wearCount: 0 },
  ];

  const firstRun = generateRuleBasedCandidates(richCasualWardrobe, {
    occasion: 'Casual',
    limit: 6,
  });
  assert.equal(firstRun.outfits.length, 6);
  const coreKeys = firstRun.outfits.map(getCoreCombinationKey);
  assert.equal(
    new Set(coreKeys).size,
    6,
    'Top 6 recommendations should represent 6 distinct core top+bottom pairs before repeating shoes'
  );

  // Test H: Determinism across repeated identical invocations
  const secondRun = generateRuleBasedCandidates(richCasualWardrobe, {
    occasion: 'Casual',
    limit: 6,
  });
  assert.deepEqual(
    secondRun.outfits.map((o) => ({
      combinationKey: o.combinationKey,
      coreKey: getCoreCombinationKey(o),
      baseScore: o.baseScore,
      title: o.title,
    })),
    firstRun.outfits.map((o) => ({
      combinationKey: o.combinationKey,
      coreKey: getCoreCombinationKey(o),
      baseScore: o.baseScore,
      title: o.title,
    }))
  );

  // Test B: Small wardrobe shoe backfill (1 top x 1 bottom x 3 shoes, limit 6)
  const oneCoreShoeWardrobe = [
    richCasualWardrobe[0],
    richCasualWardrobe[3],
    richCasualWardrobe[6],
    richCasualWardrobe[7],
    richCasualWardrobe[8],
  ];
  const smallShoeRes = generateRuleBasedCandidates(oneCoreShoeWardrobe, {
    occasion: 'Casual',
    limit: 6,
  });
  assert.equal(smallShoeRes.outfits.length, 3);
  assert.equal(new Set(smallShoeRes.outfits.map((o) => o.combinationKey)).size, 3);
  assert.equal(new Set(smallShoeRes.outfits.map(getCoreCombinationKey)).size, 1);

  // Test C: Outerwear backfill on small wardrobe (1 top x 1 bottom x 2 jackets x 2 shoes, limit 6)
  const smallOuterWardrobe = [
    richCasualWardrobe[0],
    richCasualWardrobe[3],
    richCasualWardrobe[6],
    richCasualWardrobe[7],
    { _id: 'j1', name: 'Olive Jacket', category: 'Jacket', color: 'Olive', style: 'Casual', wearCount: 0 },
    { _id: 'j2', name: 'Black Jacket', category: 'Jacket', color: 'Black', style: 'Casual', wearCount: 0 },
  ];
  const outerBackfillRes = generateRuleBasedCandidates(smallOuterWardrobe, {
    occasion: 'Casual',
    limit: 6,
  });
  assert.equal(outerBackfillRes.outfits.length, 6);
  assert.ok(
    outerBackfillRes.outfits.some((o) => o.items.some((i) => i.slot === 'outerwear')),
    'Outerwear backfill must preserve compatible jacket variations when core pairs are limited'
  );

  // Test D: Suitability priority strictly preserved ahead of Closest Available fallbacks
  const mixedFormalWardrobe = [
    { _id: 'ft1', name: 'White Formal Shirt', category: 'Shirt', color: 'White', style: 'Formal', wearCount: 0 },
    { _id: 'fb1', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', wearCount: 0 },
    { _id: 'fo1', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', wearCount: 0 },
    { _id: 'ct1', name: 'Grey Hoodie', category: 'Hoodie', color: 'Grey', style: 'Casual', wearCount: 0 },
    { _id: 'cb1', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 },
    { _id: 'fs1', name: 'Black Oxfords', category: 'Formal Shoes', color: 'Black', style: 'Formal', wearCount: 0 },
    { _id: 'fs2', name: 'Brown Derbies', category: 'Formal Shoes', color: 'Brown', style: 'Formal', wearCount: 0 },
  ];
  const formalMix = generateRuleBasedCandidates(mixedFormalWardrobe, {
    occasion: 'Formal',
    limit: 6,
  });
  const firstFallbackIdx = formalMix.outfits.findIndex((o) =>
    o.title.includes('Closest Available')
  );
  const lastSuitableIdx = formalMix.outfits.reduce(
    (last, o, idx) => (!o.title.includes('Closest Available') ? idx : last),
    -1
  );
  assert.ok(lastSuitableIdx >= 0);
  if (firstFallbackIdx !== -1) {
    assert.ok(
      lastSuitableIdx < firstFallbackIdx,
      'All suitable backfill outfits must still rank ahead of Closest Available fallbacks'
    );
  }

  // Fallback candidates themselves diversify by core combination when multiple fallbacks exist
  const tiered = diversifyRankedCandidates([
    { combinationKey: 'fb-1a', title: 'Look · Closest Available', items: [{ slot: 'top', garment: { _id: 'ft1' } }, { slot: 'bottom', garment: { _id: 'cb1' } }, { slot: 'shoes', garment: { _id: 'fs1' } }] },
    { combinationKey: 'fb-1b', title: 'Look · Closest Available', items: [{ slot: 'top', garment: { _id: 'ft1' } }, { slot: 'bottom', garment: { _id: 'cb1' } }, { slot: 'shoes', garment: { _id: 'fs2' } }] },
    { combinationKey: 'fb-2a', title: 'Look · Closest Available', items: [{ slot: 'top', garment: { _id: 'ct1' } }, { slot: 'bottom', garment: { _id: 'cb1' } }, { slot: 'shoes', garment: { _id: 'fs1' } }] },
    { combinationKey: 'ok-1b', title: 'Suitable Backfill', items: [{ slot: 'top', garment: { _id: 'ft1' } }, { slot: 'bottom', garment: { _id: 'fb1' } }, { slot: 'shoes', garment: { _id: 'fs2' } }] },
  ]);
  assert.deepEqual(
    tiered.map((o) => o.combinationKey),
    ['ok-1b', 'fb-1a', 'fb-2a', 'fb-1b']
  );
});

test('Casual, College, and Other detect missing essential top, bottom, and shoe items accurately', () => {
  const jeans = { _id: 'ess-b1', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 };
  const tee = { _id: 'ess-t1', name: 'White Crew Tee', category: 'T-shirt', color: 'White', style: 'Casual', wearCount: 0 };
  const sneakers = { _id: 'ess-s1', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', wearCount: 0 };
  const jacket = { _id: 'ess-j1', name: 'Olive Jacket', category: 'Jacket', color: 'Olive', style: 'Casual', wearCount: 0 };

  // 1. Casual missing top (bottom + sneakers)
  const casualMissingTop = generateRuleBasedCandidates([jeans, sneakers, jacket], {
    occasion: 'Casual',
    limit: 4,
  });
  assert.ok(casualMissingTop.outfits.length > 0);
  const topMissingLook = casualMissingTop.outfits[0];
  assert.ok(topMissingLook.title.includes('Closest Available'));
  assert.ok(topMissingLook.baseScore <= 72);
  assert.equal(topMissingLook.top, null);
  assert.deepEqual(
    topMissingLook.missingItems.map((m) => m.slot),
    ['top']
  );
  assert.equal(topMissingLook.missingItems[0].priority, 'high');

  // 2. Casual missing bottom (top + sneakers)
  const casualMissingBottom = generateRuleBasedCandidates([tee, sneakers], {
    occasion: 'Casual',
    limit: 4,
  });
  assert.ok(casualMissingBottom.outfits.length > 0);
  const bottomMissingLook = casualMissingBottom.outfits[0];
  assert.ok(bottomMissingLook.title.includes('Closest Available'));
  assert.ok(bottomMissingLook.baseScore <= 72);
  assert.equal(bottomMissingLook.bottom, null);
  assert.deepEqual(
    bottomMissingLook.missingItems.map((m) => m.slot),
    ['bottom']
  );

  // 3. College missing essential items (top-only without bottom or shoes -> no duplicate slots)
  const collegeMissing = generateRuleBasedCandidates([tee], {
    occasion: 'College',
    limit: 4,
  });
  assert.ok(collegeMissing.outfits.length > 0);
  const collegeSlots = collegeMissing.outfits[0].missingItems.map((m) => m.slot);
  assert.deepEqual(collegeSlots, ['bottom', 'shoes']);
  assert.equal(new Set(collegeSlots).size, collegeSlots.length);
  assert.ok(collegeMissing.outfits[0].title.includes('Closest Available'));

  // 4. Other occasion using standard structure detects missing top/bottom/shoes
  const otherMissingTop = generateRuleBasedCandidates([jeans], {
    occasion: 'Other',
    limit: 4,
  });
  assert.ok(otherMissingTop.outfits.length > 0);
  const otherSlots = otherMissingTop.outfits[0].missingItems.map((m) => m.slot);
  assert.deepEqual(otherSlots, ['top', 'shoes']);
  assert.equal(new Set(otherSlots).size, otherSlots.length);

  // 5. Complete Casual outfit produces no false missing essentials
  const completeCasual = generateRuleBasedCandidates([tee, jeans, sneakers], {
    occasion: 'Casual',
    limit: 4,
  });
  assert.equal(completeCasual.outfits.length, 1);
  assert.equal(completeCasual.outfits[0].title.includes('Closest Available'), false);
  assert.equal(completeCasual.outfits[0].missingItems.length, 0);

  // Empty or coreless wardrobes still preserve readiness prompt cleanly
  const noCore = generateRuleBasedCandidates([sneakers], { occasion: 'Casual', limit: 4 });
  assert.equal(noCore.outfits.length, 0);
  assert.ok(noCore.readinessMessage);
});

test('Traditional structure, occasion shoe compatibility, outerwear/accessory rules, and deduplication remain intact', () => {
  const kurta = { _id: 'tr-kurta', name: 'Cream Silk Kurta', category: 'Kurta', color: 'Cream', style: 'Ethnic', wearCount: 0 };
  const mojaris = { _id: 'tr-shoe', name: 'Tan Mojaris', category: 'Shoes', color: 'Tan', style: 'Ethnic', wearCount: 0 };
  const sneakers = { _id: 'sh-sneak', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Sporty', wearCount: 0 };
  const oxfords = { _id: 'sh-oxf', name: 'Black Oxfords', category: 'Oxfords', color: 'Black', style: 'Formal', wearCount: 0 };
  const shirt = { _id: 'top-sh', name: 'White Dress Shirt', category: 'Shirt', color: 'White', style: 'Formal', wearCount: 0 };
  const trousers = { _id: 'bot-tr', name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', wearCount: 0 };
  const jeans = { _id: 'bot-jn', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', wearCount: 0 };
  const watch = { _id: 'acc-wt', name: 'Silver Watch', category: 'Watch', color: 'Grey', style: 'Classic', wearCount: 0 };
  const blazer = { _id: 'out-bl', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', wearCount: 0 };

  // 6. Traditional outfits in Other/Wedding/Party do not falsely require separate top/bottom
  for (const occasion of ['Other', 'Wedding', 'Party']) {
    const tradRes = generateRuleBasedCandidates([kurta, mojaris, watch], { occasion, limit: 4 });
    assert.ok(tradRes.outfits.length > 0);
    const missingSlots = tradRes.outfits[0].missingItems.map((m) => m.slot);
    assert.equal(missingSlots.includes('top'), false);
    assert.equal(missingSlots.includes('bottom'), false);
    assert.equal(tradRes.outfits[0].title.includes('Closest Available'), false);
  }

  // 7. Shoe compatibility remains occasion-aware (Formal rejects Sneakers, Casual accepts Sneakers)
  const formalSneakerOnly = generateRuleBasedCandidates([shirt, trousers, blazer, sneakers, watch], {
    occasion: 'Formal',
    limit: 4,
  });
  assert.ok(formalSneakerOnly.outfits[0].missingItems.some((m) => m.slot === 'shoes'));

  const formalOxford = generateRuleBasedCandidates([shirt, trousers, blazer, oxfords, watch], {
    occasion: 'Formal',
    limit: 4,
  });
  assert.equal(formalOxford.outfits[0].missingItems.some((m) => m.slot === 'shoes'), false);

  // 8. Casual/College/Other do not mark outerwear/accessories missing; Office flags outerwear without accessory; Formal checks both
  const casualNoLayer = generateRuleBasedCandidates([shirt, jeans, sneakers], { occasion: 'Casual', limit: 4 });
  assert.equal(casualNoLayer.outfits[0].missingItems.length, 0);

  const officeNoBlazer = generateRuleBasedCandidates([shirt, trousers, oxfords], { occasion: 'Office', limit: 4 });
  assert.deepEqual(
    officeNoBlazer.outfits[0].missingItems.map((m) => m.slot),
    ['outerwear']
  );

  // 9 & 10. Formal missing shirt + tie never pairs tie without shirt, keeps Closest Available <= 72, and zero duplicate slots
  const formalMissingTop = generateRuleBasedCandidates([trousers, oxfords, watch], {
    occasion: 'Formal',
    limit: 4,
  });
  const fLook = formalMissingTop.outfits[0];
  assert.ok(fLook.title.includes('Closest Available'));
  assert.ok(fLook.baseScore <= 72);
  const fSlots = fLook.missingItems.map((m) => m.slot);
  assert.deepEqual(fSlots, ['top', 'outerwear']);
  assert.equal(new Set(fSlots).size, fSlots.length);
});

test('RULE-L3-01: Analogous light-blue harmony, conservative blue Jeans neutrality, and regression boundaries', () => {
  // 1 & 2. Light blue + blue and symmetric blue + light blue (including extracted 'medium blue')
  const lbBlue = evaluateColorPair('Light Blue', 'Blue');
  const blueLb = evaluateColorPair('Blue', 'Light Blue');
  const lbMedBlue = evaluateColorPair('light blue', 'medium blue');
  assert.equal(lbBlue.score, 9);
  assert.equal(blueLb.score, 9);
  assert.equal(lbMedBlue.score, 9);
  assert.deepEqual(Object.keys(lbBlue).sort(), ['reason', 'score']);

  // 3. Existing negative chromatic combinations remain negative
  assert.equal(evaluateColorPair('Red', 'Green').score, -2);
  assert.equal(evaluateColorPair('Pink', 'Light Blue').score, -2);
  assert.equal(evaluateColorPair('Purple', 'Yellow').score, -2);
  assert.equal(evaluateColorPair('Burgundy', 'Green').score, -2);

  // 4. Existing positive color combinations remain positive
  assert.equal(evaluateColorPair('Teal', 'Coral').score, 9);
  assert.equal(evaluateColorPair('Orange', 'Blue').score, 9);
  assert.equal(evaluateColorPair('White', 'Navy').score, 12);
  assert.equal(evaluateColorPair('Mustard', 'Denim').score, 10);

  // 5. Burgundy + ordinary blue garment stays -2 (both 2-arg and non-Jeans garment context)
  assert.equal(evaluateColorPair('Burgundy', 'Blue').score, -2);
  const burgundyShirt = { _id: 'b-shirt', name: 'Burgundy Shirt', category: 'Shirt', color: 'Burgundy', style: 'Casual' };
  const blueTrousers = { _id: 'b-tr', name: 'Blue Chinos', category: 'Trousers', color: 'Blue', style: 'Casual' };
  assert.equal(
    evaluateColorPair(burgundyShirt.color, blueTrousers.color, {
      garmentA: burgundyShirt,
      garmentB: blueTrousers,
    }).score,
    -2
  );

  // 6. Burgundy + clean blue Jeans gains neutral denim grounding (score 0), staying below genuine harmony/neutral trousers
  const darkBlueJeans = { _id: 'b-jeans', name: 'Dark Blue Slim Jeans', category: 'Jeans', color: 'Dark Blue', style: 'Casual' };
  const denimEval = evaluateColorPair(burgundyShirt.color, darkBlueJeans.color, {
    garmentA: burgundyShirt,
    garmentB: darkBlueJeans,
  });
  assert.equal(denimEval.score, 0);
  assert.deepEqual(Object.keys(denimEval).sort(), ['reason', 'score']);

  const denimReversed = evaluateColorPair(darkBlueJeans.color, burgundyShirt.color, {
    garmentA: darkBlueJeans,
    garmentB: burgundyShirt,
  });
  assert.equal(denimReversed.score, 0);

  // Neutral denim score (0) must never outrank harmonious (9) or neutral trouser (10) pairings
  assert.ok(denimEval.score < evaluateColorPair('Light Blue', 'Blue').score);
  assert.ok(denimEval.score < evaluateColorPair('Orange', 'Blue').score);
  assert.ok(denimEval.score < evaluateColorPair('Burgundy', 'Charcoal').score);

  const charcoalTrousers = { _id: 'c-tr', name: 'Charcoal Casual Chinos', category: 'Chinos', color: 'Charcoal', style: 'Casual', wearCount: 0 };
  const rankedCompare = generateRuleBasedCandidates(
    [burgundyShirt, { ...darkBlueJeans, wearCount: 0 }, charcoalTrousers],
    { occasion: 'Casual', limit: 4 }
  );
  assert.equal(rankedCompare.outfits.length, 2);
  assert.equal(
    rankedCompare.outfits[0].items.find((i) => i.slot === 'bottom').garment.name,
    'Charcoal Casual Chinos'
  );

  // Strict non-clean denim and non-blue boundaries remain negative (-2)
  for (const invalidDenim of [
    { _id: 'r-jeans', name: 'Ripped Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Streetwear' },
    { _id: 'shred-jeans', name: 'Shredded Light Blue Jeans', category: 'Jeans', color: 'Light Blue', style: 'Streetwear' },
    { _id: 'dist-jeans', name: 'Distressed Medium Blue Jeans', category: 'Jeans', color: 'Medium Blue Distressed', style: 'Streetwear' },
    { _id: 'acid-dash', name: 'Acid-Wash Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Streetwear' },
    { _id: 'acid-nospace', name: 'Acidwash Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Streetwear' },
    { _id: 'neon-jeans', name: 'Neon Blue Jeans', category: 'Jeans', color: 'Neon Blue', style: 'Streetwear' },
    { _id: 'plaid-jeans', name: 'Purple and Blue Plaid Jeans', category: 'Jeans', color: 'Purple and Blue', style: 'Streetwear' },
    { _id: 'multi-print-jeans', name: 'Multi-Colour Printed Jeans', category: 'Jeans', color: 'Blue', style: 'Streetwear' },
    { _id: 'blue-multi-jeans', name: 'Patterned Denim Jeans', category: 'Jeans', color: 'Blue Multi', style: 'Streetwear' },
    { _id: 'no-cat-jeans', name: 'Classic Blue Slim Jeans', color: 'Blue', style: 'Casual' },
    { _id: 'no-color-jeans', name: 'Unknown Wash Jeans', category: 'Jeans', style: 'Casual' },
  ]) {
    assert.equal(
      evaluateColorPair(burgundyShirt.color, invalidDenim.color || 'Blue', {
        garmentA: burgundyShirt,
        garmentB: invalidDenim,
      }).score,
      -2,
      `Expected -2 for non-clean/incomplete denim: ${invalidDenim.name}`
    );
  }

  // Clean classic washes (e.g., Dark Wash / Light Blue) still qualify for neutral 0
  const darkWashJeans = { _id: 'dw-jeans', name: 'Dark Wash Blue Jeans', category: 'Jeans', color: 'Dark Blue', style: 'Casual' };
  assert.equal(
    evaluateColorPair(burgundyShirt.color, darkWashJeans.color, {
      garmentA: burgundyShirt,
      garmentB: darkWashJeans,
    }).score,
    0
  );

  // Optional third argument safety (omitted, undefined, null, empty, partial, incomplete)
  assert.equal(evaluateColorPair('Burgundy', 'Blue').score, -2);
  assert.equal(evaluateColorPair('Burgundy', 'Blue', undefined).score, -2);
  assert.equal(evaluateColorPair('Burgundy', 'Blue', null).score, -2);
  assert.equal(evaluateColorPair('Burgundy', 'Blue', {}).score, -2);
  assert.equal(
    evaluateColorPair('Burgundy', 'Blue', { garmentA: burgundyShirt }).score,
    -2
  );
  assert.equal(
    evaluateColorPair('Burgundy', 'Blue', { garmentB: darkBlueJeans }).score,
    0
  );
  assert.equal(
    evaluateColorPair('Burgundy', 'Blue', { garmentA: {}, garmentB: { category: 'Jeans' } }).score,
    -2
  );

  const redJeans = { _id: 'red-jeans', name: 'Red Dyed Jeans', category: 'Jeans', color: 'Red', style: 'Casual' };
  const greenShirt = { _id: 'g-shirt', name: 'Green Shirt', category: 'Shirt', color: 'Green', style: 'Casual' };
  assert.equal(
    evaluateColorPair(greenShirt.color, redJeans.color, {
      garmentA: greenShirt,
      garmentB: redJeans,
    }).score,
    -2
  );

  // 7. Existing two-argument calls preserve extractColorTokens + score contract
  assert.deepEqual(extractColorTokens('Dark Blue'), ['blue']);
  assert.equal(evaluateColorPair('burgundy', 'dark blue').score, -2);

  // 8. Missing, null, and unrecognized colors still return neutral 0 without error
  for (const [a, b] of [
    ['', null],
    [null, 'White'],
    ['camouflage', 'Black'],
    ['dark taupe', 'White'],
    ['striped', 'check'],
  ]) {
    const res = evaluateColorPair(a, b);
    assert.equal(res.score, 0);
    assert.equal(res.reason, 'Neutral pairing potential');
  }

  // 9. Unrelated occasion fit, Formal Jeans guards, and personalization remain unchanged
  assert.equal(scoreOccasionFit(darkBlueJeans, 'Formal'), -16);
  assert.equal(scoreOccasionFit(burgundyShirt, 'Casual'), 18);

  const whiteSneakers = { _id: 'w-snk', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', wearCount: 0 };
  const casualJeansLook = generateRuleBasedCandidates([burgundyShirt, darkBlueJeans, whiteSneakers], {
    occasion: 'Casual',
    limit: 4,
  });
  assert.ok(casualJeansLook.outfits.length > 0);
  assert.ok(
    casualJeansLook.outfits[0].reasons.some((r) => r.includes('blue denim grounds the palette')),
    'End-to-end Casual generation should surface blue denim grounding rationale'
  );

  const formalJeansLook = generateRuleBasedCandidates([burgundyShirt, darkBlueJeans, whiteSneakers], {
    occasion: 'Formal',
    limit: 4,
  });
  assert.ok(formalJeansLook.outfits[0].title.includes('Closest Available'));
  assert.ok(formalJeansLook.outfits[0].baseScore <= 72);

  const delta = computePersonalizationDelta({
    candidate: casualJeansLook.outfits[0],
    profile: {
      personalizationEnabled: true,
      favoriteColors: ['Burgundy'],
      dislikedColors: [],
      stylePreferences: ['Casual'],
      preferredOccasions: ['Casual'],
      learnedSignals: {},
    },
  });
  assert.equal(delta.delta, 8);
});



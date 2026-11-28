import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SUPPORTED_OCCASIONS,
  buildOutfitTitle,
  evaluateColorPair,
  extractColorTokens,
  generateRuleBasedCandidates,
  getGarmentRole,
  resolveEffectiveCategory,
  scoreOccasionFit,
  selectBestOutfitForContext,
} from '../src/services/recommendationEngine.js';
import { parseStylingPrompt } from '../src/services/assistantService.js';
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


import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CLARIFICATION_OCCASIONS,
  handleConversationalStylingTurn,
  handleStylingAssistantRequest,
  parseStylingPrompt,
} from '../src/services/assistantService.js';
import { getCoreCombinationKey } from '../src/services/recommendationEngine.js';

const TEST_PROFILE = {
  personalizationEnabled: true,
  favoriteColors: ['White', 'Olive', 'Navy'],
  dislikedColors: [],
  stylePreferences: ['Smart Casual', 'Minimal'],
  preferredOccasions: ['Casual', 'Office'],
  budgetPreference: '2000-5000',
  learnedSignals: {},
};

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
];

test('Overlapping office-party and concert/date/travel/outdoor contexts resolve accurately', () => {
  const officeParty = parseStylingPrompt('I have an office party');
  assert.equal(officeParty.occasion, 'Party');
  assert.equal(officeParty.recognizedContext, 'office-party');
  assert.equal(officeParty.occasionSupported, true);

  const partyAtOffice = parseStylingPrompt('I have a party at my office');
  assert.equal(partyAtOffice.occasion, 'Party');
  assert.equal(partyAtOffice.recognizedContext, 'office-party');

  const officeMeeting = parseStylingPrompt('I need clothes for an office meeting');
  assert.equal(officeMeeting.occasion, 'Office');

  const formalMeeting = parseStylingPrompt('I need formal clothes for an office meeting');
  assert.ok(['Formal', 'Office'].includes(formalMeeting.occasion));
  assert.notEqual(formalMeeting.occasion, 'Party');

  const concert = parseStylingPrompt('Going to a concert tonight');
  assert.equal(concert.occasion, 'Party');
  assert.equal(concert.recognizedContext, 'concert');
  assert.equal(concert.timeContext, 'today');

  const liveMusic = parseStylingPrompt('Live music gig this weekend');
  assert.equal(liveMusic.occasion, 'Party');
  assert.equal(liveMusic.recognizedContext, 'concert');

  const dateNight = parseStylingPrompt('Date night tomorrow');
  assert.equal(dateNight.occasion, 'Party');
  assert.equal(dateNight.recognizedContext, 'date-night');

  const travel = parseStylingPrompt('Need a travel outfit for vacation');
  assert.equal(travel.occasion, 'Casual');
  assert.equal(travel.recognizedContext, 'travel');

  const outdoor = parseStylingPrompt('Outdoor picnic event');
  assert.equal(outdoor.occasion, 'Casual');
  assert.equal(outdoor.recognizedContext, 'outdoor');

  const daily = parseStylingPrompt('Everyday daily wear');
  assert.equal(daily.occasion, 'Casual');
  assert.equal(daily.recognizedContext, 'daily-wear');

  assert.equal(parseStylingPrompt('I need to work out').occasion, 'Gym');
  assert.equal(parseStylingPrompt('I have a wedding tomorrow').occasion, 'Wedding');
});

test('Hiking and trekking are recognized honestly as unsupported specialized rules', async () => {
  const hiking = parseStylingPrompt('I want to go hiking');
  assert.equal(hiking.recognizedContext, 'hiking');
  assert.equal(hiking.occasionSupported, false);

  const trekking = parseStylingPrompt('Going trekking this weekend');
  assert.equal(trekking.recognizedContext, 'trekking');
  assert.equal(trekking.occasionSupported, false);
  assert.equal(trekking.timeContext, 'this weekend');

  const resp = await handleStylingAssistantRequest({
    userId: 'test-user-no-db-write',
    garments: SAMPLE_WARDROBE,
    prompt: 'I want to go hiking',
    profile: TEST_PROFILE,
  });
  assert.equal(resp.intent.recognizedContext, 'hiking');
  assert.equal(resp.intent.occasionSupported, false);
  assert.match(resp.reply, /not yet supported/i);
  assert.ok(resp.recommendedOutfit);
});

test('Ambiguous and unsupported requests ask for clarification instead of guessing silently', async () => {
  const ambiguousPrompts = [
    'Suggest something nice.',
    'I have an event.',
    'I am going outside.',
  ];

  // Task 20: "What should I wear today?" now resolves directly as a daily weather-aware query
  const dailyIntent = parseStylingPrompt('What should I wear today?');
  assert.equal(dailyIntent.isAmbiguous, false);
  assert.equal(dailyIntent.clarificationRequired, false);
  assert.equal(dailyIntent.recognizedContext, 'daily-weather');

  for (const prompt of ambiguousPrompts) {
    const intent = parseStylingPrompt(prompt);
    assert.equal(intent.isAmbiguous, true, `Expected ambiguity for: ${prompt}`);
    assert.equal(intent.clarificationRequired, true);

    const resp = await handleStylingAssistantRequest({
      userId: 'test-user-no-db-write',
      garments: SAMPLE_WARDROBE,
      prompt,
      profile: TEST_PROFILE,
    });
    assert.equal(resp.clarificationRequired, true);
    assert.deepEqual(resp.clarificationOptions, CLARIFICATION_OCCASIONS);
    assert.equal(resp.recommendedOutfit, null);
  }

  // Unsupported activity triggers clarification cleanly
  const scubaIntent = parseStylingPrompt('I am going scuba diving');
  assert.equal(scubaIntent.recognizedContext, 'scuba');
  assert.equal(scubaIntent.occasionSupported, false);
  assert.equal(scubaIntent.clarificationRequired, true);

  const scubaResp = await handleStylingAssistantRequest({
    userId: 'test-user-no-db-write',
    garments: SAMPLE_WARDROBE,
    prompt: 'I am going scuba diving',
    profile: TEST_PROFILE,
  });
  assert.equal(scubaResp.clarificationRequired, true);
  assert.equal(scubaResp.recommendedOutfit, null);
  assert.match(scubaResp.reply, /scuba/i);
});

test('Weather and season context uses user-provided context without fabricating live weather', async () => {
  const rain = parseStylingPrompt("It's raining.");
  assert.equal(rain.weatherContext, 'rain');
  assert.equal(rain.seasonHint, 'Monsoon');
  assert.equal(rain.clarificationRequired, false);

  const rainResp = await handleStylingAssistantRequest({
    userId: 'test-user-no-db-write',
    garments: SAMPLE_WARDROBE,
    prompt: "It's raining.",
    profile: TEST_PROFILE,
  });
  assert.equal(rainResp.clarificationRequired, false);
  assert.match(rainResp.reply, /Monsoon-tagged/i);

  for (const coldPrompt of ['Something warm.', "It's cold outside.", 'I need clothes for winter.']) {
    const cold = parseStylingPrompt(coldPrompt);
    assert.equal(cold.weatherContext, 'cold');
    assert.equal(cold.seasonHint, 'Winter');
  }

  // Cold prompt should prioritize Winter jacket layering
  const coldResp = await handleStylingAssistantRequest({
    userId: 'test-user-no-db-write',
    garments: SAMPLE_WARDROBE,
    prompt: "It's cold outside.",
    profile: TEST_PROFILE,
  });
  assert.ok(
    coldResp.recommendedOutfit.items.some((i) => i.slot === 'outerwear'),
    'Cold request should include Winter jacket'
  );

  for (const hotPrompt of ["It's hot today.", 'I need something for summer.']) {
    const hot = parseStylingPrompt(hotPrompt);
    assert.equal(hot.weatherContext, 'hot');
    assert.equal(hot.seasonHint, 'Summer');
  }

  // Summer/hot prompt should prefer unlayered All-Season items over Winter jackets
  const hotResp = await handleStylingAssistantRequest({
    userId: 'test-user-no-db-write',
    garments: SAMPLE_WARDROBE,
    prompt: 'I need something for summer.',
    profile: TEST_PROFILE,
  });
  assert.equal(
    hotResp.recommendedOutfit.items.some((i) => i.slot === 'outerwear'),
    false,
    'Summer request should avoid Winter jackets'
  );
  assert.match(hotResp.reply, /Summer-specific/i);
});

test('Assistant alternatives stay diverse across core outfits when available and backfill on single-core wardrobes', async () => {
  const multiCoreWardrobe = [
    { _id: 'at1', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'at2', name: 'Olive Polo', category: 'Polo', color: 'Olive', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'at3', name: 'Navy Tee', category: 'T-shirt', color: 'Navy', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'ab1', name: 'Black Jeans', category: 'Jeans', color: 'Black', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'ab2', name: 'Beige Chinos', category: 'Chinos', color: 'Beige', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'as1', name: 'White Sneakers', category: 'Sneakers', color: 'White', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'as2', name: 'Black Sneakers', category: 'Sneakers', color: 'Black', style: 'Casual', season: 'All-Season', wearCount: 0 },
    { _id: 'as3', name: 'Tan Loafers', category: 'Loafers', color: 'Tan', style: 'Casual', season: 'All-Season', wearCount: 0 },
  ];

  const multiTurnRes = await handleConversationalStylingTurn({
    userId: 'assistant-div-user',
    garments: multiCoreWardrobe,
    prompt: 'Suggest a casual outfit',
    profile: TEST_PROFILE,
  });
  assert.ok(multiTurnRes.recommendedOutfit);
  assert.equal(multiTurnRes.alternatives.length, 3);

  const combinedKeys = [
    multiTurnRes.recommendedOutfit,
    ...multiTurnRes.alternatives,
  ].map(getCoreCombinationKey);
  assert.equal(
    new Set(combinedKeys).size,
    4,
    'Recommended outfit plus 3 alternatives must represent 4 distinct core outfits'
  );

  // Follow-up "Suggest another option" picks another core outfit before shoe backfill
  const followUpRes = await handleConversationalStylingTurn({
    userId: 'assistant-div-user',
    garments: multiCoreWardrobe,
    prompt: 'Suggest another option',
    previousState: multiTurnRes.nextState,
    profile: TEST_PROFILE,
  });
  assert.notEqual(
    getCoreCombinationKey(followUpRes.recommendedOutfit),
    getCoreCombinationKey(multiTurnRes.recommendedOutfit),
    'Follow-up suggestion should switch core garments rather than swapping shoes on the same look'
  );

  // Single-core wardrobe with multiple shoes still backfills alternatives cleanly
  const singleCoreWardrobe = [
    multiCoreWardrobe[0],
    multiCoreWardrobe[3],
    multiCoreWardrobe[5],
    multiCoreWardrobe[6],
    multiCoreWardrobe[7],
  ];
  const backfillRes = await handleConversationalStylingTurn({
    userId: 'assistant-single-user',
    garments: singleCoreWardrobe,
    prompt: 'Suggest a casual outfit',
    profile: TEST_PROFILE,
  });
  assert.ok(backfillRes.recommendedOutfit);
  assert.equal(backfillRes.alternatives.length, 2);
});

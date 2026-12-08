import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

import weatherRoutes from '../src/routes/weatherRoutes.js';
import Garment from '../src/models/Garment.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import StylingConversation from '../src/models/StylingConversation.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import {
  WEATHER_ATTRIBUTION,
  classifyWeatherConditions,
  clearWeatherCacheForTests,
  fetchWeatherContext,
  resetWeatherFetchClientForTests,
  reverseGeocodeCoordinates,
  setWeatherFetchClientForTests,
} from '../src/services/weatherService.js';
import { generateRuleBasedCandidates } from '../src/services/recommendationEngine.js';
import {
  analyzeWeatherWardrobeNeeds,
  evaluateOutfitForForecastPeriod,
  mergeWeatherMissingItems,
} from '../src/services/weatherStylingService.js';
import { enrichMissingItemsWithShoppingGuidance, buildBroaderFallbackSearchQuery, buildNormalizedCatalogSearchQuery, buildRetailerSearchQuery, computeProductCategoryRelevance, fetchApprovedCatalogProducts } from '../src/services/shoppingService.js';
import {
  buildSyntheticWeatherFromIntent,
  handleConversationalStylingTurn,
} from '../src/services/assistantService.js';
import {
  createConversation,
  sendConversationMessage,
} from '../src/controllers/assistantController.js';

const buildSampleOpenMeteoForecast = ({
  currentTemp = 22,
  feelsLike = 22,
  humidity = 55,
  wind = 10,
  precipProb = 10,
  uv = 3,
  code = 1,
  afternoonTemp = 29,
  tomorrowTemp = 12,
} = {}) => {
  const todayHours = Array.from({ length: 24 }, (_, h) => {
    const tStr = `2026-12-08T${String(h).padStart(2, '0')}:00`;
    const isAfternoon = h >= 12 && h <= 16;
    const temp = isAfternoon ? afternoonTemp : currentTemp;
    return { tStr, temp };
  });
  const tomorrowHours = Array.from({ length: 24 }, (_, h) => ({
    tStr: `2026-12-09T${String(h).padStart(2, '0')}:00`,
    temp: tomorrowTemp,
  }));
  const all = [...todayHours, ...tomorrowHours];

  return {
    current: {
      time: '2026-12-08T09:00',
      temperature_2m: currentTemp,
      apparent_temperature: feelsLike,
      relative_humidity_2m: humidity,
      precipitation_probability: precipProb,
      precipitation: precipProb >= 50 ? 1.5 : 0,
      wind_speed_10m: wind,
      uv_index: uv,
      weather_code: code,
    },
    hourly: {
      time: all.map((p) => p.tStr),
      temperature_2m: all.map((p) => p.temp),
      apparent_temperature: all.map((p) => p.temp),
      relative_humidity_2m: all.map(() => humidity),
      precipitation_probability: all.map(() => precipProb),
      precipitation: all.map(() => (precipProb >= 50 ? 1.5 : 0)),
      wind_speed_10m: all.map(() => wind),
      uv_index: all.map((_, idx) => (idx % 24 >= 11 && idx % 24 <= 15 ? uv : 1)),
      weather_code: all.map(() => code),
    },
  };
};

const WEATHER_TEST_WARDROBE = [
  {
    _id: 'w-linen-tee',
    name: 'White Linen Shirt',
    category: 'Shirt',
    color: 'White',
    style: 'Casual',
    season: 'Summer',
    notes: 'Breathable cotton linen blend',
    wearCount: 0,
  },
  {
    _id: 'w-dark-chinos',
    name: 'Olive Chinos',
    category: 'Trousers',
    color: 'Olive',
    style: 'Casual',
    season: 'All-Season',
    notes: 'Lightweight twill',
    wearCount: 0,
  },
  {
    _id: 'w-shorts',
    name: 'Beige Cotton Shorts',
    category: 'Shorts',
    color: 'Beige',
    style: 'Casual',
    season: 'Summer',
    notes: 'Lightweight breathable shorts',
    wearCount: 0,
  },
  {
    _id: 'w-sweater',
    name: 'Navy Merino Sweater',
    category: 'Sweater',
    color: 'Navy',
    style: 'Casual',
    season: 'Winter',
    notes: 'Warm wool knit',
    wearCount: 0,
  },
  {
    _id: 'w-rain-jacket',
    name: 'Charcoal Waterproof Rain Jacket',
    category: 'Jacket',
    color: 'Charcoal',
    style: 'Casual',
    season: 'Monsoon',
    notes: 'Waterproof hooded windbreaker shell',
    wearCount: 0,
  },
  {
    _id: 'w-boots',
    name: 'Brown Leather Boots',
    category: 'Shoes',
    color: 'Brown',
    style: 'Casual',
    season: 'Winter',
    notes: 'Closed waterproof leather boots',
    wearCount: 0,
  },
  {
    _id: 'w-sneakers',
    name: 'Canvas White Sneakers',
    category: 'Shoes',
    color: 'White',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
];

test('1. Open-Meteo success, geocoding manual city fallback, departure hour, tomorrow, failure, and timeout work cleanly', async () => {
  clearWeatherCacheForTests();
  resetWeatherFetchClientForTests();

  try {
    // Missing location -> clean LOCATION_UNAVAILABLE fallback (no fetch)
    const noLoc = await fetchWeatherContext({});
    assert.equal(noLoc.ok, false);
    assert.equal(noLoc.code, 'LOCATION_UNAVAILABLE');
    assert.equal(noLoc.attribution, WEATHER_ATTRIBUTION);

    // Manual location city -> geocodes then fetches Open-Meteo forecast for tomorrow
    const requestedUrls = [];
    setWeatherFetchClientForTests(async (url) => {
      requestedUrls.push(url);
      if (url.includes('geocoding-api.open-meteo.com')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            results: [
              { name: 'Shimla', admin1: 'Himachal Pradesh', latitude: 31.1, longitude: 77.17 },
            ],
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () =>
          buildSampleOpenMeteoForecast({
            currentTemp: 15,
            feelsLike: 13,
            tomorrowTemp: 6,
            code: 2,
          }),
      };
    });

    const manualRes = await fetchWeatherContext({
      locationName: 'Shimla',
      targetDay: 'tomorrow',
      departureHour: 9,
    });
    assert.equal(manualRes.ok, true);
    assert.equal(manualRes.location.label, 'Shimla, Himachal Pradesh');
    assert.equal(manualRes.temperatureC, 6);
    assert.equal(manualRes.tempBand, 'very_cold');
    assert.equal(manualRes.inferredSeason, 'Winter');
    assert.equal(manualRes.hourlySummary.length, 3);
    assert.equal(manualRes.attribution, WEATHER_ATTRIBUTION);
    assert.equal(requestedUrls.length, 2);

    // Timeout simulation -> graceful WEATHER_TIMEOUT without throwing
    setWeatherFetchClientForTests(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        })
    );
    const timeoutRes = await fetchWeatherContext({
      latitude: 12.97,
      longitude: 77.59,
      timeoutMs: 80,
    });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.code, 'WEATHER_TIMEOUT');

    // Upstream 503 failure -> graceful WEATHER_UNAVAILABLE
    setWeatherFetchClientForTests(async () => ({ ok: false, status: 503 }));
    const errRes = await fetchWeatherContext({
      latitude: 12.97,
      longitude: 77.59,
    });
    assert.equal(errRes.ok, false);
    assert.equal(errRes.code, 'WEATHER_UNAVAILABLE');
  } finally {
    resetWeatherFetchClientForTests();
    clearWeatherCacheForTests();
  }
});

test('2. Weather route GET /api/weather/current uses query location or profile defaultLocation and fails gracefully', async () => {
  const origProfileFind = UserProfile.findOne;
  clearWeatherCacheForTests();
  setWeatherFetchClientForTests(async (url) => {
    if (url.includes('geocoding-api.open-meteo.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [{ name: 'Bengaluru', admin1: 'Karnataka', latitude: 12.97, longitude: 77.59 }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () =>
        buildSampleOpenMeteoForecast({
          currentTemp: 30,
          feelsLike: 32,
          humidity: 76,
          precipProb: 15,
          uv: 8,
        }),
    };
  });

  UserProfile.findOne = async () => ({
    userId: 'weather-user',
    defaultLocation: 'Bengaluru',
    async save() {
      return this;
    },
  });

  const app = express();
  app.use((req, _res, next) => {
    req.userId = 'weather-user';
    next();
  });
  app.use('/api/weather', weatherRoutes);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = server.address().port;
    const res = await fetch(`http://127.0.0.1:${port}/api/weather/current`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.available, true);
    assert.equal(body.weather.location.label, 'Bengaluru, Karnataka');
    assert.equal(body.weather.flags.isHot, true);
    assert.equal(body.weather.flags.isHumid, true);
    assert.equal(body.weather.flags.isHighUv, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    UserProfile.findOne = origProfileFind;
    resetWeatherFetchClientForTests();
    clearWeatherCacheForTests();
  }
});

test('3. Weather classification covers very_cold, cold, cool, warm, hot, humid, windy, and rainy bands accurately', () => {
  const veryCold = classifyWeatherConditions({
    temperatureC: 4,
    feelsLikeC: 2,
    windSpeedKmh: 28,
    humidityPct: 60,
  });
  assert.equal(veryCold.tempBand, 'very_cold');
  assert.equal(veryCold.flags.isVeryCold, true);
  assert.equal(veryCold.flags.isWindy, true);
  assert.equal(veryCold.inferredSeason, 'Winter');

  const coolWindy = classifyWeatherConditions({
    temperatureC: 18,
    feelsLikeC: 17,
    windSpeedKmh: 24,
  });
  assert.equal(coolWindy.tempBand, 'cool');
  assert.equal(coolWindy.flags.isCool, true);
  assert.equal(coolWindy.flags.isWindy, true);

  const hotHumid = classifyWeatherConditions({
    temperatureC: 33,
    feelsLikeC: 36,
    humidityPct: 80,
    uvIndex: 9,
  });
  assert.equal(hotHumid.tempBand, 'hot');
  assert.equal(hotHumid.flags.isHot, true);
  assert.equal(hotHumid.flags.isHumid, true);
  assert.equal(hotHumid.flags.isHighUv, true);
  assert.equal(hotHumid.inferredSeason, 'Summer');

  const rainy = classifyWeatherConditions({
    temperatureC: 23,
    feelsLikeC: 24,
    precipProbPct: 75,
    weatherCode: 63,
  });
  assert.equal(rainy.flags.isRainy, true);
  assert.equal(rainy.inferredSeason, 'Monsoon');
});

test('4. Recommendation engine adapts outfit rankings across cold, hot/humid, and rainy weather without losing baseline behavior', () => {
  const coldWeather = buildSyntheticWeatherFromIntent('cold', 'very cold');
  const coldRes = generateRuleBasedCandidates(WEATHER_TEST_WARDROBE, {
    occasion: 'Casual',
    weatherContext: coldWeather,
    limit: 6,
  });
  assert.ok(coldRes.outfits.length > 0);
  const topColdCategories = coldRes.outfits[0].items.map((i) => i.garment.category);
  assert.equal(topColdCategories.includes('Shorts'), false);
  assert.ok(
    topColdCategories.includes('Sweater') || topColdCategories.includes('Jacket')
  );

  const hotWeather = buildSyntheticWeatherFromIntent('hot', 'hot humid');
  const hotRes = generateRuleBasedCandidates(WEATHER_TEST_WARDROBE, {
    occasion: 'Casual',
    weatherContext: hotWeather,
    limit: 6,
  });
  assert.ok(hotRes.outfits.length > 0);
  const topHotNames = hotRes.outfits[0].items.map((i) => i.garment.name).join(' ');
  assert.equal(/Sweater|Rain Jacket/.test(topHotNames), false);

  const rainWeather = buildSyntheticWeatherFromIntent('rain', 'rain');
  const rainRes = generateRuleBasedCandidates(WEATHER_TEST_WARDROBE, {
    occasion: 'Casual',
    weatherContext: rainWeather,
    limit: 6,
  });
  assert.ok(rainRes.outfits.length > 0);
  const topRainNames = rainRes.outfits[0].items.map((i) => i.garment.name).join(' ');
  assert.match(topRainNames, /Waterproof Rain Jacket|Leather Boots/);
});

test('5. Accessory & wardrobe gap detection marks owned layers as owned, isolates missing essentials/optional, and merges cleanly into shopping guidance', async () => {
  const veryColdWeather = buildSyntheticWeatherFromIntent('cold', 'very cold outside');
  const analysis = analyzeWeatherWardrobeNeeds({
    garments: WEATHER_TEST_WARDROBE,
    outfit: {
      items: [
        { slot: 'top', garment: WEATHER_TEST_WARDROBE[3] }, // Navy Merino Sweater
        { slot: 'outerwear', garment: WEATHER_TEST_WARDROBE[4] }, // Jacket
        { slot: 'shoes', garment: WEATHER_TEST_WARDROBE[5] }, // Boots
      ],
    },
    weatherContext: veryColdWeather,
  });

  assert.ok(analysis);
  const ownedKeys = analysis.ownedAdditions.map((a) => a.key);
  assert.ok(ownedKeys.includes('warm_mid_layer'));
  assert.ok(ownedKeys.includes('outer_coat_or_jacket'));

  // Must NEVER recommend shopping for sweater/jacket the user already owns
  const missingLabels = [
    ...analysis.missingEssentials,
    ...analysis.missingOptional,
  ].map((m) => m.label);
  assert.equal(missingLabels.includes('Sweater or Sweatshirt'), false);
  assert.equal(missingLabels.includes('Warm Jacket or Coat'), false);
  // Missing winter essentials like thermals/gloves/beanie/warm socks are accurately flagged
  assert.ok(missingLabels.some((l) => /Thermal|Gloves|Beanie|Warm Wool Socks/i.test(l)));

  const mergedMissing = mergeWeatherMissingItems([], analysis);
  assert.ok(mergedMissing.length > 0);
  const prevSerp = process.env.SERPAPI_API_KEY;
  delete process.env.SERPAPI_API_KEY;
  try {
    const enriched = await enrichMissingItemsWithShoppingGuidance(mergedMissing, {
      occasion: 'Casual',
      pairedColors: ['Navy', 'Charcoal'],
    });
    assert.ok(enriched.every((item) => item.buyingTip && item.catalogIntegration));
    assert.ok(
      enriched.every(
        (item) => item.catalogIntegration.integrationStatus === 'not_configured'
      )
    );
  } finally {
    if (prevSerp !== undefined) process.env.SERPAPI_API_KEY = prevSerp;
  }
});

test('6. AI Stylist handles all 8 natural daily weather questions and follow-ups while keeping conversation continuity', async () => {
  const origFeedbackFind = PreferenceFeedback.find;
  const origProfileFind = UserProfile.findOne;
  const origWearFind = WearHistory.find;
  const emptyChain = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }), lean: async () => [] }),
    limit: () => ({ lean: async () => [] }),
    lean: async () => [],
  });
  PreferenceFeedback.find = emptyChain;
  WearHistory.find = emptyChain;
  UserProfile.findOne = async () => ({
    userId: 'stylist-weather-user',
    personalizationEnabled: true,
    preferredOccasions: ['Casual', 'Office'],
    favoriteColors: ['Olive', 'Navy'],
    dislikedColors: [],
    budgetPreference: '2000-5000',
    learnedSignals: {},
    async save() {
      return this;
    },
  });

  try {
    const liveWeather = {
      ok: true,
      source: 'open-meteo',
      attribution: WEATHER_ATTRIBUTION,
      location: { label: 'Bengaluru, Karnataka', latitude: 12.97, longitude: 77.59 },
      targetDay: 'today',
      temperatureC: 19,
      feelsLikeC: 18,
      humidityPct: 82,
      windSpeedKmh: 24,
      precipProbPct: 70,
      precipitationMm: 1.8,
      uvIndex: 4,
      weatherCode: 61,
      conditionLabel: 'Slight rain',
      summaryText: 'Bengaluru, Karnataka: 19°C (feels like 18°C), slight rain, 70% rain chance, 24 km/h wind',
      tempBand: 'cool',
      inferredSeason: 'Monsoon',
      conditionTags: ['cool', 'rainy', 'windy'],
      flags: {
        isVeryCold: false,
        isCold: false,
        isCool: true,
        isWarm: false,
        isHot: false,
        isHumid: false,
        isWindy: true,
        isRainy: true,
        isHighUv: false,
      },
      hourlySummary: [
        {
          period: 'Morning',
          hourLabel: '09:00',
          temperatureC: 19,
          feelsLikeC: 18,
          conditionLabel: 'Slight rain',
          uvIndex: 2,
          precipProbPct: 70,
          flags: { isRainy: true, isHighUv: false },
        },
        {
          period: 'Afternoon',
          hourLabel: '14:00',
          temperatureC: 30,
          feelsLikeC: 32,
          conditionLabel: 'Partly cloudy',
          uvIndex: 7,
          precipProbPct: 20,
          flags: { isRainy: false, isHighUv: true },
        },
      ],
    };

    // A. "What should I wear today?" -> resolves without false ambiguity clarification
    const todayTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I wear today?',
      liveWeather,
    });
    assert.equal(todayTurn.clarificationRequired, false);
    assert.ok(todayTurn.recommendedOutfit);
    assert.equal(todayTurn.weather.location.label, 'Bengaluru, Karnataka');
    assert.match(todayTurn.reply, /Bengaluru|rain|Waterproof/i);

    // Follow-up state carrying active recommendation forward
    const convState = {
      currentOccasion: todayTurn.nextState.currentOccasion,
      currentSeason: todayTurn.nextState.currentSeason,
      constraints: todayTurn.nextState.constraints,
      latestRecommendation: todayTurn.nextState.latestRecommendation,
      messages: [],
    };

    // B. "What should I add to this outfit for today's weather?"
    const addTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: "What should I add to this outfit for today's weather?",
      previousState: convState,
      liveWeather,
    });
    assert.match(addTurn.reply, /umbrella/i);
    assert.equal(addTurn.clarificationRequired, false);

    // C. "Do I have anything suitable for today's rain?"
    const rainCheckTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: "Do I have anything suitable for today's rain?",
      previousState: convState,
      liveWeather,
    });
    assert.match(rainCheckTurn.reply, /Waterproof Rain Jacket|Leather Boots/i);
    assert.match(rainCheckTurn.reply, /umbrella/i);

    // D. "What am I missing for winter?"
    const winterMissingTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What am I missing for winter?',
      previousState: convState,
    });
    assert.match(winterMissingTurn.reply, /Missing essentials|socks|Navy Merino Sweater/i);

    // E. "What should I buy to complete this outfit?"
    const buyTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I buy to complete this outfit?',
      previousState: convState,
      liveWeather,
    });
    assert.match(buyTurn.reply, /umbrella|Find Products/i);
    assert.ok(buyTurn.recommendedOutfit.missingItems.length > 0);

    // F. "Will this outfit be comfortable in the afternoon?"
    const afternoonTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'Will this outfit be comfortable in the afternoon?',
      previousState: convState,
      liveWeather,
    });
    assert.match(afternoonTurn.reply, /afternoon|32°C/i);
    assert.match(afternoonTurn.reply, /remove the heavy outer layer|UV/i);

    // G. "It is very cold outside. Suggest an outfit." (works even without liveWeather)
    const veryColdTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'It is very cold outside. Suggest an outfit.',
    });
    assert.equal(veryColdTurn.clarificationRequired, false);
    assert.ok(veryColdTurn.recommendedOutfit);
    assert.match(veryColdTurn.reply, /layering|warm/i);

    // H. "What should I wear tomorrow?"
    const tomorrowTurn = await handleConversationalStylingTurn({
      userId: 'stylist-weather-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I wear tomorrow?',
      liveWeather,
    });
    assert.equal(tomorrowTurn.clarificationRequired, false);
    assert.equal(tomorrowTurn.intent.timeContext, 'tomorrow');
    assert.ok(tomorrowTurn.recommendedOutfit);

    // Verify hourly helper evaluation directly too
    const directVerdict = evaluateOutfitForForecastPeriod({
      outfit: todayTurn.recommendedOutfit,
      weatherContext: liveWeather,
      periodName: 'Afternoon',
    });
    assert.match(directVerdict, /32°C/);
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('7. Weather shopping and missing-item follow-ups avoid ambiguous clarification, handle nothing-missing, and preserve explicit outfit edits', async () => {
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;

  PreferenceFeedback.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  WearHistory.find = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  UserProfile.findOne = async () => ({
    userId: 'weather-followup-user',
    personalizationEnabled: true,
    favoriteColors: ['Navy'],
    dislikedColors: [],
    stylePreferences: ['Casual'],
    preferredOccasions: ['Casual'],
    budgetPreference: '2000-5000',
    learnedSignals: {},
    async save() {
      return this;
    },
  });

  try {
    const liveWeather = {
      ok: true,
      source: 'open-meteo',
      attribution: WEATHER_ATTRIBUTION,
      location: { label: 'Bengaluru, Karnataka', latitude: 12.97, longitude: 77.59 },
      targetDay: 'today',
      temperatureC: 19,
      feelsLikeC: 18,
      humidityPct: 82,
      windSpeedKmh: 24,
      precipProbPct: 70,
      precipitationMm: 1.8,
      uvIndex: 4,
      weatherCode: 61,
      conditionLabel: 'Slight rain',
      summaryText: 'Bengaluru, Karnataka: 19°C (feels like 18°C), slight rain, 70% rain chance, 24 km/h wind',
      tempBand: 'cool',
      inferredSeason: 'Monsoon',
      conditionTags: ['cool', 'rainy', 'windy'],
      flags: {
        isVeryCold: false,
        isCold: false,
        isCool: true,
        isWarm: false,
        isHot: false,
        isHumid: false,
        isWindy: true,
        isRainy: true,
        isHighUv: false,
      },
      hourlySummary: [],
    };

    const todayTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I wear today?',
      liveWeather,
    });
    assert.equal(todayTurn.clarificationRequired, false);
    assert.ok(todayTurn.recommendedOutfit);

    const followUpPrompts = [
      'What should I buy if something is missing?',
      'What should I buy for this weather?',
      'What am I missing?',
      'What do I need to complete this outfit?',
      'Show me products for the missing items.',
      "Do I need anything else for tomorrow's weather?",
    ];

    for (const prompt of followUpPrompts) {
      const turn = await handleConversationalStylingTurn({
        userId: 'weather-followup-user',
        garments: WEATHER_TEST_WARDROBE,
        prompt,
        previousState: todayTurn.nextState,
        liveWeather,
      });
      assert.equal(turn.clarificationRequired, false, `Expected no clarification for: ${prompt}`);
      assert.doesNotMatch(
        turn.reply,
        /didn't catch a specific change/i,
        `Should not hit ambiguity clarification for: ${prompt}`
      );
      assert.match(turn.reply, /umbrella|missing|essentials|Find Products/i);
    }

    // Complete wardrobe for rainy/cool weather -> explicitly states nothing essential is missing
    const completeRainWardrobe = [
      ...WEATHER_TEST_WARDROBE,
      {
        _id: 'w-umbrella-1',
        name: 'Compact Windproof Umbrella',
        category: 'Accessory',
        color: 'Black',
        style: 'Minimal',
        season: 'Monsoon',
        tags: ['umbrella', 'rain'],
      },
      {
        _id: 'w-socks-1',
        name: 'Warm Wool Socks',
        category: 'Accessory',
        color: 'Grey',
        style: 'Casual',
        season: 'Winter',
        tags: ['socks', 'warm'],
      },
    ];
    const coveredTodayTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: completeRainWardrobe,
      prompt: 'What should I wear today?',
      liveWeather,
    });
    const nothingMissingTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: completeRainWardrobe,
      prompt: 'What should I buy if something is missing?',
      previousState: coveredTodayTurn.nextState,
      liveWeather,
    });
    assert.equal(nothingMissingTurn.clarificationRequired, false);
    assert.match(nothingMissingTurn.reply, /nothing essential is missing|already covered/i);

    // Explicit outfit edit prompts still behave as constraints/modifications in the same session
    const formalTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'Make it more formal.',
      previousState: todayTurn.nextState,
      liveWeather,
    });
    assert.equal(formalTurn.clarificationRequired, false);
    assert.equal(formalTurn.nextState.currentOccasion, 'Formal');

    const avoidBlackTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'Avoid black.',
      previousState: todayTurn.nextState,
      liveWeather,
    });
    assert.equal(avoidBlackTurn.clarificationRequired, false);
    assert.ok(avoidBlackTurn.nextState.constraints.avoidColors.some((c) => /black/i.test(c)));

    const useJacketTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'Use my jacket.',
      previousState: todayTurn.nextState,
      liveWeather,
    });
    assert.equal(useJacketTurn.clarificationRequired, false);

    const anotherTurn = await handleConversationalStylingTurn({
      userId: 'weather-followup-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'Suggest another option.',
      previousState: todayTurn.nextState,
      liveWeather,
    });
    assert.equal(anotherTurn.clarificationRequired, false);
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('8. Controller multi-turn conversation preserves conversation ID, weather context, occasion, and missing items across greeting -> weather -> missing shopping -> show products', async () => {
  clearWeatherCacheForTests();
  const origGarmentFind = Garment.find;
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;
  const origConvFindOne = StylingConversation.findOne;
  const origConvUpdateMany = StylingConversation.updateMany;
  const origConvSave = StylingConversation.prototype.save;

  const convStore = new Map();
  let seq = 1;

  const chain = (res) => ({
    sort() { return this; },
    limit() { return this; },
    lean: async () => res,
    then(resolve, reject) { return Promise.resolve(res).then(resolve, reject); },
  });

  Garment.find = () => chain(WEATHER_TEST_WARDROBE);
  PreferenceFeedback.find = () => chain([]);
  WearHistory.find = () => chain([]);
  UserProfile.findOne = async () => ({
    userId: 'ctrl-weather-user',
    personalizationEnabled: true,
    favoriteColors: ['Navy'],
    dislikedColors: [],
    stylePreferences: ['Casual'],
    preferredOccasions: ['Casual'],
    budgetPreference: '2000-5000',
    defaultLocation: 'Mumbai, Maharashtra',
    learnedSignals: {},
    async save() { return this; },
  });
  StylingConversation.prototype.save = async function mockSave() {
    if (!this._id) {
      this._id = `6b0a88889ae135ee5199000${seq++}`;
    }
    convStore.set(String(this._id), this);
    return this;
  };
  StylingConversation.findOne = (query) => {
    const doc = convStore.get(String(query?._id));
    if (!doc || String(doc.userId) !== String(query?.userId)) {
      return chain(null);
    }
    return chain(doc);
  };
  StylingConversation.updateMany = async () => ({ modifiedCount: 0 });

  setWeatherFetchClientForTests(async (url) => {
    const target = String(url);
    if (target.includes('geocoding-api.open-meteo.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [{ name: 'Mumbai', admin1: 'Maharashtra', latitude: 19.076, longitude: 72.8777 }],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => buildSampleOpenMeteoForecast({
        currentTemp: 17,
        feelsLike: 15,
        humidity: 88,
        windSpeed: 28,
        precipProb: 80,
        rain: 2.5,
        uvIndex: 2,
        weatherCode: 63,
      }),
    };
  });

  const makeRes = () => ({
    statusCode: 200,
    payload: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.payload = b; return this; },
  });

  try {
    // Turn 1: Greeting
    const res1 = makeRes();
    await createConversation({ userId: 'ctrl-weather-user', body: { prompt: 'Hello.' } }, res1);
    assert.equal(res1.statusCode, 201);
    const convId = String(res1.payload.conversation._id);
    assert.equal(res1.payload.conversation.currentOccasion, null);

    // Turn 2: What should I wear today? (with city)
    const res2 = makeRes();
    await sendConversationMessage(
      { userId: 'ctrl-weather-user', params: { id: convId }, body: { prompt: 'What should I wear today?', location: 'Mumbai' } },
      res2
    );
    assert.equal(res2.statusCode, 200);
    assert.equal(String(res2.payload.conversation._id), convId);
    assert.ok(res2.payload.recommendedOutfit);
    assert.ok(res2.payload.conversation.lastWeatherContext?.location?.label);

    // Turn 3: Follow-up missing shopping WITHOUT repeating location (reuses persisted lastWeatherContext)
    const res3 = makeRes();
    await sendConversationMessage(
      { userId: 'ctrl-weather-user', params: { id: convId }, body: { prompt: 'What should I buy if something is missing?' } },
      res3
    );
    assert.equal(res3.statusCode, 200);
    assert.equal(String(res3.payload.conversation._id), convId);
    assert.equal(res3.payload.clarificationRequired, false);
    assert.doesNotMatch(res3.payload.reply, /didn't catch a specific change/i);
    assert.ok(res3.payload.recommendedOutfit?.missingItems?.length > 0);

    // Turn 4: Show me those products
    const res4 = makeRes();
    await sendConversationMessage(
      { userId: 'ctrl-weather-user', params: { id: convId }, body: { prompt: 'Show me those products.' } },
      res4
    );
    assert.equal(res4.statusCode, 200);
    assert.equal(String(res4.payload.conversation._id), convId);
    assert.equal(res4.payload.clarificationRequired, false);
    assert.doesNotMatch(res4.payload.reply, /didn't catch a specific change/i);
    assert.match(res4.payload.reply, /product|Find Products|search/i);
  } finally {
    resetWeatherFetchClientForTests();
    clearWeatherCacheForTests();
    Garment.find = origGarmentFind;
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
    StylingConversation.findOne = origConvFindOne;
    StylingConversation.updateMany = origConvUpdateMany;
    StylingConversation.prototype.save = origConvSave;
  }
});

test('9. Shopping query builders and strict relevance filter prevent socks->belt mismatches and map weather accessories accurately', async () => {
  const queryCases = [
    { slot: 'accessory', label: 'Warm Wool Socks', occasion: 'Formal', mustMatch: /\bsocks\b/i, forbid: /\bbelt\b|\bformal\b/i },
    { slot: 'accessory', label: 'Windproof Umbrella', occasion: 'Office', mustMatch: /\bumbrella\b/i, forbid: /\bbelt\b|\boffice\b/i },
    { slot: 'accessory', label: 'Winter Gloves', occasion: 'Casual', mustMatch: /\bgloves\b/i, forbid: /\bbelt\b/i },
    { slot: 'accessory', label: 'Wool Muffler', occasion: 'Casual', mustMatch: /\bmuffler\b|\bscarf\b/i, forbid: /\bbelt\b/i },
    { slot: 'accessory', label: 'Warm Knit Beanie', occasion: 'Casual', mustMatch: /\bbeanie\b/i, forbid: /\bbelt\b/i },
    { slot: 'accessory', label: 'UV Sunglasses', occasion: 'Casual', mustMatch: /\bsunglasses\b/i, forbid: /\bbelt\b/i },
    { slot: 'accessory', label: 'Cotton Sun Cap', occasion: 'Casual', mustMatch: /\bcap\b/i, forbid: /\bbelt\b/i },
    { slot: 'outerwear', label: 'Waterproof Rain Jacket', occasion: 'Office', mustMatch: /\brain jacket\b|\bwindbreaker\b/i, forbid: /\bbelt\b|\boffice\b/i },
    { slot: 'top', label: 'Thermal Inner Layer', occasion: 'Office', mustMatch: /\bthermal\b/i, forbid: /\bbelt\b|\boffice\b/i },
  ];

  for (const tc of queryCases) {
    const normalized = buildNormalizedCatalogSearchQuery(tc);
    const broader = buildBroaderFallbackSearchQuery(tc);
    const retailer = buildRetailerSearchQuery({ ...tc, platform: 'amazon' });
    assert.match(normalized, tc.mustMatch, `normalized query for ${tc.label}`);
    assert.doesNotMatch(normalized, tc.forbid, `normalized query forbidden token for ${tc.label}`);
    assert.match(broader, tc.mustMatch, `broader fallback for ${tc.label}`);
    assert.doesNotMatch(broader, /\bbelt\b/i, `broader fallback must never become belt for ${tc.label}`);
    assert.match(retailer, tc.mustMatch, `retailer query for ${tc.label}`);
  }

  // Strict category relevance rejects belts for socks queries and silk ties for umbrella queries
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Allen Solly Mens Classic Genuine Leather Belt' },
      { slot: 'accessory', label: 'Warm Wool Socks' }
    ),
    0
  );
  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Jockey Men Warm Wool Thermal Crew Socks' },
      { slot: 'accessory', label: 'Warm Wool Socks' }
    ) > 0
  );
  assert.equal(
    computeProductCategoryRelevance(
      { title: 'Formal Navy Silk Necktie' },
      { slot: 'accessory', label: 'Windproof Umbrella' }
    ),
    0
  );
  assert.ok(
    computeProductCategoryRelevance(
      { title: 'Wildcraft Automatic Foldable Windproof Umbrella' },
      { slot: 'accessory', label: 'Windproof Umbrella' }
    ) > 0
  );

  // fetchApprovedCatalogProducts excludes mismatched Leather Belt when searching for Warm Wool Socks
  const beltOnlyResult = await fetchApprovedCatalogProducts({
    slot: 'accessory',
    label: 'Warm Wool Socks',
    occasion: 'Casual',
    budgetPreference: '2000-5000',
    catalogFetcher: async () => ({
      integrationStatus: 'configured',
      provider: 'serpapi',
      products: [
        {
          title: 'Van Heusen Men Black Leather Belt',
          priceInr: 799,
          formattedPrice: '₹799',
          priceAvailable: true,
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0BELTONLY',
          urlType: 'direct_product',
          isDirectProductLink: true,
        },
      ],
    }),
  });
  assert.equal(beltOnlyResult.products.length, 0);
  assert.equal(beltOnlyResult.aboveBudgetAlternatives.length, 0);

  const mixedResult = await fetchApprovedCatalogProducts({
    slot: 'accessory',
    label: 'Warm Wool Socks',
    occasion: 'Casual',
    budgetPreference: '2000-5000',
    catalogFetcher: async () => ({
      integrationStatus: 'configured',
      provider: 'serpapi',
      products: [
        {
          title: 'Van Heusen Men Black Leather Belt',
          priceInr: 799,
          formattedPrice: '₹799',
          priceAvailable: true,
          retailer: 'Amazon India',
          productUrl: 'https://www.amazon.in/dp/B0BELTONLY',
          urlType: 'direct_product',
          isDirectProductLink: true,
        },
        {
          title: 'Puma Men Warm Merino Wool Crew Socks',
          priceInr: 699,
          formattedPrice: '₹699',
          priceAvailable: true,
          retailer: 'Myntra',
          productUrl: 'https://www.myntra.com/socks/puma-wool-1',
          urlType: 'direct_product',
          isDirectProductLink: true,
        },
      ],
    }),
  });
  assert.equal(mixedResult.products.length, 1);
  assert.match(mixedResult.products[0].title, /socks/i);
});

test('10. Reverse geocoding resolves coordinates into readable city labels with Nominatim fallback and non-blocking error handling', async () => {
  clearWeatherCacheForTests();
  try {
    // A. BigDataCloud primary reverse geocode inside fetchWeatherContext
    setWeatherFetchClientForTests(async (url) => {
      const target = String(url);
      if (target.includes('bigdatacloud.net')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            city: 'Bengaluru',
            principalSubdivision: 'Karnataka',
            countryName: 'India',
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => buildSampleOpenMeteoForecast({ currentTemp: 24, feelsLike: 25 }),
      };
    });

    const weatherWithCity = await fetchWeatherContext({ latitude: 12.9716, longitude: 77.5946 });
    assert.equal(weatherWithCity.ok, true);
    assert.equal(weatherWithCity.location.label, 'Bengaluru, Karnataka');
    assert.equal(weatherWithCity.location.city, 'Bengaluru');
    assert.equal(weatherWithCity.location.reverseGeocoded, true);

    // B. BigDataCloud fails -> falls back to Nominatim seamlessly
    const nomResult = await reverseGeocodeCoordinates(18.5204, 73.8567, {
      fetchFn: async (url) => {
        const target = String(url);
        if (target.includes('bigdatacloud.net')) {
          return { ok: false, status: 503, json: async () => ({}) };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            address: { city: 'Pune', state: 'Maharashtra', country: 'India' },
          }),
        };
      },
    });
    assert.deepEqual(nomResult, {
      label: 'Pune, Maharashtra',
      city: 'Pune',
      region: 'Maharashtra',
      latitude: 18.5204,
      longitude: 73.8567,
    });

    // C. Both reverse geocoders fail -> fetchWeatherContext still returns valid forecast with 'Current Location'
    clearWeatherCacheForTests();
    setWeatherFetchClientForTests(async (url) => {
      const target = String(url);
      if (target.includes('bigdatacloud.net') || target.includes('nominatim.openstreetmap.org')) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => buildSampleOpenMeteoForecast({ currentTemp: 29, feelsLike: 30 }),
      };
    });

    const weatherFallbackLabel = await fetchWeatherContext({ latitude: 22.5726, longitude: 88.3639 });
    assert.equal(weatherFallbackLabel.ok, true);
    assert.equal(weatherFallbackLabel.location.label, 'Current Location');
    assert.equal(weatherFallbackLabel.location.reverseGeocoded, false);
  } finally {
    resetWeatherFetchClientForTests();
    clearWeatherCacheForTests();
  }
});

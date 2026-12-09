import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import http from 'node:http';
import express from 'express';

import weatherRoutes from '../src/routes/weatherRoutes.js';
import {
  resetShoppingProfileLoaderForTests,
  searchMissingItemProducts,
  setShoppingProfileLoaderForTests,
} from '../src/controllers/shoppingController.js';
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
  evaluateWarmSockEligibility,
  inspectOutfitCharacteristics,
  mergeWeatherMissingItems,
} from '../src/services/weatherStylingService.js';
import {
  buildBroaderFallbackSearchQuery,
  buildNormalizedCatalogSearchQuery,
  buildRetailerSearchQuery,
  computeOutfitPurchaseStatus,
  computeProductCategoryRelevance,
  enrichMissingItemsWithShoppingGuidance,
  fetchApprovedCatalogProducts,
  resolveAuthoritativeOutfitPurchaseState,
} from '../src/services/shoppingService.js';
import {
  resetShoppingCacheForTests,
  resetShoppingRateLimitsForTests,
  searchSerpApiShoppingProducts,
} from '../src/services/catalogProviderService.js';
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

test('11. Outfit-specific weather need assessment avoids default socks, respects owned equivalents & outfit items, differentiates outfits, and separates independent cold/sun/rain needs', async () => {
  const baseGarments = [
    { _id: 'g-shirt', name: 'White Cotton Shirt', category: 'Shirt', color: 'White', style: 'Casual', season: 'All-Season' },
    { _id: 'g-jeans', name: 'Blue Slim Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season' },
    { _id: 'g-sneakers', name: 'Canvas White Sneakers', category: 'Shoes', color: 'White', style: 'Casual', season: 'All-Season' },
    { _id: 'g-jacket', name: 'Charcoal Winter Jacket', category: 'Jacket', color: 'Charcoal', style: 'Casual', season: 'Winter' },
    { _id: 'g-sweater', name: 'Navy Wool Sweater', category: 'Sweater', color: 'Navy', style: 'Casual', season: 'Winter' },
    { _id: 'g-sandals', name: 'Brown Leather Sandals', category: 'Shoes', color: 'Brown', style: 'Casual', season: 'Summer', notes: 'Open sandal footwear' },
    { _id: 'g-thermal-boots', name: 'Insulated Winter Boots', category: 'Shoes', color: 'Brown', style: 'Casual', season: 'Winter', notes: 'Waterproof fur-lined thermal winter boots' },
  ];

  // 1. Mild weather (23°C, warm) & ordinary outfit: NO unnecessary warm wool socks or regular socks
  const mildWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Bengaluru, Karnataka' },
    temperatureC: 23,
    feelsLikeC: 23,
    precipProbPct: 5,
    windSpeedKmh: 8,
    uvIndex: 4,
    summaryText: 'Bengaluru, Karnataka: 23°C, mainly clear',
    tempBand: 'warm',
    inferredSeason: 'All-Season',
    conditionTags: ['warm'],
    flags: { isVeryCold: false, isCold: false, isCool: false, isWarm: true, isHot: false, isHumid: false, isWindy: false, isRainy: false, isHighUv: false },
  };
  const ordinaryOutfit = {
    occasion: 'Casual',
    items: [
      { slot: 'top', garment: baseGarments[0] },
      { slot: 'bottom', garment: baseGarments[1] },
      { slot: 'shoes', garment: baseGarments[2] },
    ],
    missingItems: [],
  };
  const mildAnalysis = analyzeWeatherWardrobeNeeds({
    garments: baseGarments,
    outfit: ordinaryOutfit,
    weatherContext: mildWeather,
  });
  const mildMissing = mergeWeatherMissingItems([], mildAnalysis);
  assert.equal(mildMissing.some((m) => /sock/i.test(m.label)), false);
  assert.equal(mildMissing.length, 0);

  // Also test sandals in cold/cool weather: NEVER suggest Warm Wool Socks for open sandals
  const coldDryMild = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Delhi' },
    temperatureC: 10,
    feelsLikeC: 9,
    windSpeedKmh: 10,
    precipProbPct: 0,
    summaryText: 'Delhi: 10°C (feels like 9°C), clear',
    tempBand: 'cold',
    inferredSeason: 'Winter',
    conditionTags: ['cold'],
    flags: { isVeryCold: false, isCold: true, isCool: false, isWarm: false, isHot: false, isHumid: false, isWindy: false, isRainy: false, isHighUv: false },
  };
  const sandalAnalysis = analyzeWeatherWardrobeNeeds({
    garments: [baseGarments[0], baseGarments[1], baseGarments[3], baseGarments[4], baseGarments[5]],
    outfit: { occasion: 'Casual', items: [{ slot: 'top', garment: baseGarments[0] }, { slot: 'shoes', garment: baseGarments[5] }] },
    weatherContext: coldDryMild,
  });
  assert.equal(
    [...sandalAnalysis.missingEssentials, ...sandalAnalysis.missingOptional].some((m) => /sock/i.test(m.label)),
    false
  );

  // 2 & 4. Cold & windy weather (9°C, 26 km/h wind) + Canvas Sneakers: BOTH footwear (Warm Wool Socks) and head protection (Warm Knit Beanie) independently needed
  const coldWindyWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Shimla' },
    temperatureC: 10,
    feelsLikeC: 9,
    windSpeedKmh: 26,
    precipProbPct: 10,
    uvIndex: 2,
    summaryText: 'Shimla: 10°C (feels like 9°C), overcast, 26 km/h wind',
    tempBand: 'cold',
    inferredSeason: 'Winter',
    conditionTags: ['cold', 'windy'],
    flags: { isVeryCold: false, isCold: true, isCool: false, isWarm: false, isHot: false, isHumid: false, isWindy: true, isRainy: false, isHighUv: false },
  };
  const coldSneakerOutfit = {
    occasion: 'Casual',
    items: [
      { slot: 'outerwear', garment: baseGarments[3] },
      { slot: 'top', garment: baseGarments[4] },
      { slot: 'bottom', garment: baseGarments[1] },
      { slot: 'shoes', garment: baseGarments[2] },
    ],
  };
  const bothNeededAnalysis = analyzeWeatherWardrobeNeeds({
    garments: baseGarments,
    outfit: coldSneakerOutfit,
    weatherContext: coldWindyWeather,
  });
  const bothLabels = [...bothNeededAnalysis.missingEssentials, ...bothNeededAnalysis.missingOptional].map((m) => m.label);
  assert.ok(bothLabels.includes('Warm Wool Socks'));
  assert.ok(bothLabels.includes('Warm Knit Beanie'));
  const socksRec = bothNeededAnalysis.missingOptional.find((m) => m.label === 'Warm Wool Socks');
  assert.ok(socksRec.weatherCondition && socksRec.outfitCharacteristic && socksRec.searchQuery);
  assert.equal(socksRec.ownedEquivalent, false);

  // 3 & 5. User already owns suitable warm socks -> NO sock purchase recommendation, ONLY Beanie recommended
  const wardrobeWithSocks = [
    ...baseGarments,
    { _id: 'g-wool-socks', name: 'Merino Thermal Socks', category: 'Accessory', color: 'Charcoal', season: 'Winter' },
  ];
  const withOwnedSocksAnalysis = analyzeWeatherWardrobeNeeds({
    garments: wardrobeWithSocks,
    outfit: coldSneakerOutfit,
    weatherContext: coldWindyWeather,
  });
  const withSocksMissing = [...withOwnedSocksAnalysis.missingEssentials, ...withOwnedSocksAnalysis.missingOptional].map((m) => m.label);
  assert.equal(withSocksMissing.some((l) => /sock/i.test(l)), false);
  assert.ok(withSocksMissing.includes('Warm Knit Beanie'));
  assert.ok(withOwnedSocksAnalysis.ownedAdditions.some((a) => a.key === 'warm_socks'));

  // 6. Hot / High-UV weather when user already owns a cap -> NO duplicate cap recommendation
  const sunnyHighUv = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Jaipur' },
    temperatureC: 35,
    feelsLikeC: 37,
    windSpeedKmh: 10,
    precipProbPct: 0,
    uvIndex: 9,
    summaryText: 'Jaipur: 35°C, clear sky',
    tempBand: 'hot',
    inferredSeason: 'Summer',
    conditionTags: ['hot', 'high UV'],
    flags: { isVeryCold: false, isCold: false, isCool: false, isWarm: false, isHot: true, isHumid: false, isWindy: false, isRainy: false, isHighUv: true },
  };
  const wardrobeWithCap = [
    ...baseGarments,
    { _id: 'g-cap', name: 'Navy Cotton Baseball Cap', category: 'Accessory', color: 'Navy', season: 'Summer' },
  ];
  const sunnyOwnedCapAnalysis = analyzeWeatherWardrobeNeeds({
    garments: wardrobeWithCap,
    outfit: ordinaryOutfit,
    weatherContext: sunnyHighUv,
  });
  assert.equal(
    [...sunnyOwnedCapAnalysis.missingEssentials, ...sunnyOwnedCapAnalysis.missingOptional].some((m) => /cap/i.test(m.label)),
    false
  );
  assert.ok(sunnyOwnedCapAnalysis.ownedAdditions.some((a) => a.key === 'sun_cap'));

  // 7. Rainy weather without rain protection -> suggests rain protection, zero socks
  const rainyWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Mumbai' },
    temperatureC: 24,
    feelsLikeC: 25,
    windSpeedKmh: 20,
    precipProbPct: 85,
    precipitationMm: 4.2,
    uvIndex: 2,
    summaryText: 'Mumbai: 24°C, moderate rain, 85% rain chance',
    tempBand: 'warm',
    inferredSeason: 'Monsoon',
    conditionTags: ['warm', 'rainy'],
    flags: { isVeryCold: false, isCold: false, isCool: false, isWarm: true, isHot: false, isHumid: false, isWindy: false, isRainy: true, isHighUv: false },
  };
  const rainAnalysis = analyzeWeatherWardrobeNeeds({
    garments: [baseGarments[0], baseGarments[1], baseGarments[2]],
    outfit: ordinaryOutfit,
    weatherContext: rainyWeather,
  });
  const rainMissingLabels = [...rainAnalysis.missingEssentials, ...rainAnalysis.missingOptional].map((m) => m.label);
  assert.ok(rainMissingLabels.includes('Waterproof Rain Jacket'));
  assert.ok(rainMissingLabels.includes('Windproof Umbrella'));
  assert.ok(rainMissingLabels.includes('Water-Resistant Footwear'));
  assert.equal(rainMissingLabels.some((l) => /sock/i.test(l)), false);

  // 8. Outfit ALREADY includes weather accessories inside outfit.items -> ZERO duplicate purchases
  const fullyEquippedOutfit = {
    occasion: 'Casual',
    items: [
      { slot: 'outerwear', garment: baseGarments[3] },
      { slot: 'top', garment: baseGarments[4] },
      { slot: 'shoes', garment: baseGarments[6] },
      { slot: 'accessory', garment: { _id: 'eq-beanie', name: 'Charcoal Knit Beanie', category: 'Accessory', color: 'Charcoal' } },
      { slot: 'accessory', garment: { _id: 'eq-socks', name: 'Warm Merino Wool Socks', category: 'Accessory', color: 'Black' } },
      { slot: 'accessory', garment: { _id: 'eq-muffler', name: 'Grey Wool Muffler', category: 'Accessory', color: 'Grey' } },
    ],
  };
  const equippedAnalysis = analyzeWeatherWardrobeNeeds({
    garments: [baseGarments[0], baseGarments[1]], // intentionally omit accessories from base garments list
    outfit: fullyEquippedOutfit,
    weatherContext: coldWindyWeather,
  });
  assert.equal(equippedAnalysis.missingEssentials.length, 0);
  assert.equal(equippedAnalysis.missingOptional.length, 0);

  // 10. Two different outfits under the SAME weather produce different missing-item recommendations
  const insulatedBootsOutfit = {
    occasion: 'Casual',
    items: [
      { slot: 'outerwear', garment: baseGarments[3] },
      { slot: 'top', garment: baseGarments[4] },
      { slot: 'bottom', garment: baseGarments[1] },
      { slot: 'shoes', garment: baseGarments[6] }, // Insulated Thermal Winter Boots
    ],
  };
  const thermalBootsAnalysis = analyzeWeatherWardrobeNeeds({
    garments: baseGarments,
    outfit: insulatedBootsOutfit,
    weatherContext: coldWindyWeather,
  });
  const bootsMissingLabels = [...thermalBootsAnalysis.missingEssentials, ...thermalBootsAnalysis.missingOptional].map((m) => m.label);
  assert.equal(bootsMissingLabels.includes('Warm Wool Socks'), false); // Insulated boots do NOT suggest extra wool socks
  assert.ok(bootsMissingLabels.includes('Warm Knit Beanie')); // Head still cold -> suggests beanie
  assert.notDeepEqual(
    mergeWeatherMissingItems([], bothNeededAnalysis).map((m) => m.label),
    mergeWeatherMissingItems([], thermalBootsAnalysis).map((m) => m.label)
  );
});

test('12. Failed SerpApi searches preserve requested item identity with zero warm-socks substitution, baseline non-weather shopping stays clean, and voice follow-up keeps exact context', async () => {
  resetShoppingCacheForTests();
  resetShoppingRateLimitsForTests();
  const prevProvider = process.env.SHOPPING_PROVIDER;
  const prevSerpKey = process.env.SERPAPI_API_KEY;
  process.env.SHOPPING_PROVIDER = 'serpapi';
  process.env.SERPAPI_API_KEY = 'test-serp-key';

  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;
  const emptyChain = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  PreferenceFeedback.find = emptyChain;
  WearHistory.find = emptyChain;
  UserProfile.findOne = async () => ({
    userId: 'task21-voice-user',
    personalizationEnabled: true,
    favoriteColors: ['Navy', 'White'],
    dislikedColors: [],
    stylePreferences: ['Formal', 'Casual'],
    preferredOccasions: ['Formal', 'Casual'],
    budgetPreference: '2000-5000',
    learnedSignals: {},
    async save() { return this; },
  });

  try {
    // 9. SerpApi returns zero products for Warm Knit Beanie AND even on fallback returns Warm Wool Socks -> MUST stay empty (no wool socks substitution)
    const queriedTerms = [];
    const emptyBeanieRes = await fetchApprovedCatalogProducts({
      slot: 'accessory',
      label: 'Warm Knit Beanie',
      occasion: 'Casual',
      catalogFetcher: async ({ query, fallbackQuery }) => {
        queriedTerms.push({ query, fallbackQuery });
        return searchSerpApiShoppingProducts({
          slot: 'accessory',
          label: 'Warm Knit Beanie',
          occasion: 'Casual',
          query,
          fallbackQuery,
          clientOverride: async (url) => {
            const q = new URL(url).searchParams.get('q') || '';
            if (/warm knit beanie/i.test(q)) {
              return {
                ok: true,
                status: 200,
                json: async () => ({ error: "Google Shopping hasn't returned any results for this query." }),
              };
            }
            // Simulate noisy SerpApi fallback returning unrelated Warm Wool Socks
            return {
              ok: true,
              status: 200,
              json: async () => ({
                shopping_results: [
                  {
                    title: 'Jockey Men Warm Wool Winter Socks',
                    price: '₹499',
                    extracted_price: 499,
                    source: 'Amazon India',
                    link: 'https://www.amazon.in/dp/B0SOCKS99',
                  },
                ],
              }),
            };
          },
        });
      },
    });
    assert.equal(queriedTerms[0].fallbackQuery, 'beanie');
    assert.equal(emptyBeanieRes.products.length, 0);
    assert.equal(emptyBeanieRes.aboveBudgetAlternatives.length, 0);
    assert.equal(emptyBeanieRes.budgetStatus, 'no_matching_products');
    assert.equal(
      computeProductCategoryRelevance({ title: 'Warm Wool Winter Socks' }, { slot: 'accessory', label: 'Warm Knit Beanie' }),
      0
    );

    // 11. No weather information: baseline formal recommendation without formal shoes -> shopping keeps Formal Dress Shoes ONLY (never invents Warm Wool Socks)
    const noFormalShoesWardrobe = [
      { _id: 'nv-shirt', name: 'White Dress Shirt', category: 'Shirt', color: 'White', style: 'Formal', season: 'All-Season', wearCount: 0 },
      { _id: 'nv-trousers', name: 'Charcoal Tailored Trousers', category: 'Trousers', color: 'Charcoal', style: 'Formal', season: 'All-Season', wearCount: 0 },
      { _id: 'nv-blazer', name: 'Navy Structured Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', season: 'All-Season', wearCount: 0 },
    ];
    const baselineFormalTurn = await handleConversationalStylingTurn({
      userId: 'task21-voice-user',
      garments: noFormalShoesWardrobe,
      prompt: 'Suggest an outfit for an interview.',
      liveWeather: null,
    });
    const baselineMissingLabels = (baselineFormalTurn.recommendedOutfit?.missingItems || []).map((m) => m.label);
    assert.ok(baselineMissingLabels.some((l) => /formal dress shoes/i.test(l)));
    assert.equal(baselineMissingLabels.some((l) => /sock/i.test(l)), false);

    // 12A. Voice follow-up "What should I buy for this outfit?" with NO weather MUST NOT fabricate 5°C winter wool socks!
    const followUpNoWeather = await handleConversationalStylingTurn({
      userId: 'task21-voice-user',
      garments: noFormalShoesWardrobe,
      prompt: 'What should I buy for this outfit?',
      previousState: baselineFormalTurn.nextState,
      liveWeather: null,
    });
    assert.equal(followUpNoWeather.clarificationRequired, false);
    const noWeatherFollowUpLabels = (followUpNoWeather.recommendedOutfit?.missingItems || []).map((m) => m.label);
    assert.ok(noWeatherFollowUpLabels.some((l) => /formal dress shoes/i.test(l)));
    assert.equal(noWeatherFollowUpLabels.some((l) => /wool socks/i.test(l)), false);

    // 12B. Voice follow-up with rainy weather preserves outfit & rainy missing items (no bogus warm wool socks)
    const rainTurn = await handleConversationalStylingTurn({
      userId: 'task21-voice-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I wear today?',
      liveWeather: {
        ok: true,
        source: 'open-meteo',
        attribution: WEATHER_ATTRIBUTION,
        location: { label: 'Mumbai, Maharashtra', latitude: 19.07, longitude: 72.87 },
        targetDay: 'today',
        temperatureC: 24,
        feelsLikeC: 25,
        humidityPct: 86,
        windSpeedKmh: 20,
        precipProbPct: 85,
        precipitationMm: 3.1,
        uvIndex: 2,
        weatherCode: 63,
        conditionLabel: 'Moderate rain',
        summaryText: 'Mumbai, Maharashtra: 24°C, moderate rain, 85% rain chance',
        tempBand: 'warm',
        inferredSeason: 'Monsoon',
        conditionTags: ['warm', 'rainy'],
        flags: { isVeryCold: false, isCold: false, isCool: false, isWarm: true, isHot: false, isHumid: false, isWindy: false, isRainy: true, isHighUv: false },
      },
    });
    const rainFollowUpBuy = await handleConversationalStylingTurn({
      userId: 'task21-voice-user',
      garments: WEATHER_TEST_WARDROBE,
      prompt: 'What should I buy for this outfit?',
      previousState: rainTurn.nextState,
      liveWeather: null,
    });
    assert.equal(rainFollowUpBuy.clarificationRequired, false);
    assert.match(rainFollowUpBuy.reply, /umbrella/i);
    assert.equal((rainFollowUpBuy.recommendedOutfit?.missingItems || []).some((m) => /sock/i.test(m.label)), false);
  } finally {
    resetShoppingCacheForTests();
    resetShoppingRateLimitsForTests();
    if (prevProvider === undefined) delete process.env.SHOPPING_PROVIDER;
    else process.env.SHOPPING_PROVIDER = prevProvider;
    if (prevSerpKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevSerpKey;
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('13. Task 21A 12°C regression: skips socks across formal, casual calm 12°C, sandals, boots, and owned-socks outfits while stripping stale persisted weather gaps and logging safely', async () => {
  const weather12Dry = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Delhi, Delhi', latitude: 28.61, longitude: 77.21 },
    targetDay: 'today',
    temperatureC: 12,
    feelsLikeC: 12,
    humidityPct: 60,
    windSpeedKmh: 10,
    precipProbPct: 5,
    uvIndex: 3,
    conditionLabel: 'Partly cloudy',
    summaryText: 'Delhi, Delhi: 12°C (feels like 12°C), partly cloudy',
    ...classifyWeatherConditions({
      temperatureC: 12,
      feelsLikeC: 12,
      humidityPct: 60,
      windSpeedKmh: 10,
      precipProbPct: 5,
      uvIndex: 3,
    }),
  };

  const shirt = { _id: 'd12-shirt', name: 'White Dress Shirt', category: 'Shirt', color: 'White', style: 'Formal', season: 'All-Season', imageUrl: 'https://private.example/secret-img.jpg' };
  const trousers = { _id: 'd12-trousers', name: 'Black Tailored Trousers', category: 'Trousers', color: 'Black', style: 'Formal', season: 'All-Season' };
  const blazer = { _id: 'd12-blazer', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', season: 'Winter' };
  const formalShoes = { _id: 'd12-fshoes', name: 'Black Leather Dress Shoes', category: 'Formal Shoes', color: 'Black', style: 'Formal', season: 'All-Season' };
  const casualShirt = { _id: 'd12-cshirt', name: 'Blue Oxford Shirt', category: 'Shirt', color: 'Blue', style: 'Casual', season: 'All-Season' };
  const jeans = { _id: 'd12-jeans', name: 'Dark Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season' };
  const sneakers = { _id: 'd12-sneakers', name: 'White Canvas Sneakers', category: 'Shoes', color: 'White', style: 'Casual', season: 'All-Season' };
  const sandals = { _id: 'd12-sandals', name: 'Brown Leather Sandals', category: 'Shoes', color: 'Brown', style: 'Casual', season: 'Summer' };
  const boots = { _id: 'd12-boots', name: 'Brown Leather Boots', category: 'Shoes', color: 'Brown', style: 'Casual', season: 'Winter' };
  const jacket = { _id: 'd12-jacket', name: 'Charcoal Winter Jacket', category: 'Jacket', color: 'Charcoal', style: 'Casual', season: 'Winter' };
  const sweater = { _id: 'd12-sweater', name: 'Olive Wool Sweater', category: 'Sweater', color: 'Olive', style: 'Casual', season: 'Winter' };
  const ownedSocks = { _id: 'd12-socks', name: 'Charcoal Wool Socks', category: 'Accessory', color: 'Charcoal', style: 'Casual', season: 'Winter' };
  const ownedBeanie = { _id: 'd12-beanie', name: 'Grey Knit Beanie', category: 'Accessory', color: 'Grey', style: 'Casual', season: 'Winter' };

  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;
  const emptyChain = () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) });
  PreferenceFeedback.find = emptyChain;
  WearHistory.find = emptyChain;
  UserProfile.findOne = async () => ({
    userId: 'task21a-user',
    personalizationEnabled: true,
    favoriteColors: ['Navy', 'White'],
    dislikedColors: [],
    stylePreferences: ['Formal', 'Casual'],
    preferredOccasions: ['Formal', 'Casual'],
    budgetPreference: '2000-5000',
    learnedSignals: {},
    async save() { return this; },
  });

  try {
    // 1. 12°C + Formal outfit with Dress Shoes & Blazer -> zero wool socks, zero unnecessary missing items
    const formalOutfit = { title: 'Formal 12C', occasion: 'Formal', items: [{ slot: 'top', garment: shirt }, { slot: 'bottom', garment: trousers }, { slot: 'outerwear', garment: blazer }, { slot: 'shoes', garment: formalShoes }] };
    const formalAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [shirt, trousers, blazer, formalShoes],
      outfit: formalOutfit,
      weatherContext: weather12Dry,
    });
    assert.deepEqual(mergeWeatherMissingItems([], formalAnalysis), []);

    // 2. 12°C calm dry + Casual Sneakers -> suggests Jacket/Sweater if missing, NOT Warm Wool Socks
    const casualSneakerOutfit = { title: 'Casual Sneakers 12C', occasion: 'Casual', items: [{ slot: 'top', garment: casualShirt }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sneakers }] };
    const casualDryAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [casualShirt, jeans, sneakers],
      outfit: casualSneakerOutfit,
      weatherContext: weather12Dry,
    });
    const casualDryMissing = mergeWeatherMissingItems([], casualDryAnalysis).map((m) => m.label);
    assert.equal(casualDryMissing.some((l) => /sock/i.test(l)), false);
    assert.ok(casualDryMissing.includes('Warm Jacket or Coat'));

    // 3. 12°C + Sandals -> NO Warm Wool Socks
    const sandalAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [casualShirt, jeans, sandals],
      outfit: { title: 'Sandals 12C', occasion: 'Casual', items: [{ slot: 'top', garment: casualShirt }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sandals }] },
      weatherContext: weather12Dry,
    });
    assert.equal(mergeWeatherMissingItems([], sandalAnalysis).some((m) => /sock/i.test(m.label)), false);

    // 4. 12°C + Leather Boots (with jacket & sweater) -> NO Warm Wool Socks & zero missing items
    const bootsAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [jacket, sweater, jeans, boots],
      outfit: { title: 'Boots 12C', occasion: 'Casual', items: [{ slot: 'outerwear', garment: jacket }, { slot: 'top', garment: sweater }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: boots }] },
      weatherContext: weather12Dry,
    });
    assert.deepEqual(mergeWeatherMissingItems([], bootsAnalysis), []);

    // 5. Suitable socks already owned in wardrobe (never falsely marks Warm Wool Socks as missing even when windy cold!)
    const weather12Windy = {
      ...weather12Dry,
      windSpeedKmh: 26,
      ...classifyWeatherConditions({ temperatureC: 12, feelsLikeC: 10, humidityPct: 65, windSpeedKmh: 26, precipProbPct: 10 }),
    };
    const socksOwnedWindy = analyzeWeatherWardrobeNeeds({
      garments: [jacket, sweater, jeans, sneakers, ownedSocks],
      outfit: { title: 'Owned Socks 12C Windy', occasion: 'Casual', items: [{ slot: 'outerwear', garment: jacket }, { slot: 'top', garment: sweater }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sneakers }] },
      weatherContext: weather12Windy,
    });
    const socksOwnedMissing = mergeWeatherMissingItems([], socksOwnedWindy).map((m) => m.label);
    assert.equal(socksOwnedMissing.some((l) => /sock/i.test(l)), false);
    // Genuine separate head-protection need (Beanie) still appears independently when cold & windy!
    assert.ok(socksOwnedMissing.includes('Warm Knit Beanie'));
    // Wool Socks in wardrobe MUST NOT count as owning a Warm Jacket!
    const ownedSocksNoJacket = analyzeWeatherWardrobeNeeds({
      garments: [casualShirt, jeans, sneakers, ownedSocks],
      outfit: casualSneakerOutfit,
      weatherContext: weather12Dry,
    });
    assert.ok(ownedSocksNoJacket.missingEssentials.some((m) => m.key === 'outer_coat_or_jacket'));

    // 6. Outfit already includes Knit Beanie at 12°C -> NO duplicate Beanie & knit beanie NEVER masquerades as Sweater!
    const beanieIncluded = analyzeWeatherWardrobeNeeds({
      garments: [casualShirt, jeans, sneakers, ownedBeanie],
      outfit: { title: 'Has Beanie', occasion: 'Casual', items: [{ slot: 'top', garment: casualShirt }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sneakers }, { slot: 'accessory', garment: ownedBeanie }] },
      weatherContext: weather12Windy,
    });
    const beanieIncludedMissing = mergeWeatherMissingItems([], beanieIncluded).map((m) => m.label);
    assert.equal(beanieIncludedMissing.includes('Warm Knit Beanie'), false);
    assert.ok(beanieIncludedMissing.includes('Sweater or Sweatshirt'));

    // 7. Same 12°C windy weather with Boots vs Sneakers produces different missing-item outputs
    const windyBoots = analyzeWeatherWardrobeNeeds({
      garments: [jacket, sweater, jeans, boots],
      outfit: { title: 'Boots Windy', occasion: 'Casual', items: [{ slot: 'outerwear', garment: jacket }, { slot: 'top', garment: sweater }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: boots }] },
      weatherContext: weather12Windy,
    });
    const windySneakers = analyzeWeatherWardrobeNeeds({
      garments: [jacket, sweater, jeans, sneakers],
      outfit: { title: 'Sneakers Windy', occasion: 'Casual', items: [{ slot: 'outerwear', garment: jacket }, { slot: 'top', garment: sweater }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sneakers }] },
      weatherContext: weather12Windy,
    });
    assert.notDeepEqual(
      mergeWeatherMissingItems([], windyBoots).map((m) => m.label),
      mergeWeatherMissingItems([], windySneakers).map((m) => m.label)
    );

    // 8. Assistant shopping follow-up strips stale persisted Warm Wool Socks from old conversation state at 12°C
    const formalWardrobe = [shirt, trousers, blazer, formalShoes];
    const stalePrevState = {
      currentOccasion: 'Formal',
      currentSeason: 'Winter',
      constraints: {},
      lastWeatherContext: weather12Dry,
      latestRecommendation: {
        combinationKey: 'stale-formal-key',
        title: 'Formal Office Look',
        occasion: 'Formal',
        score: 90,
        garmentIds: formalWardrobe.map((g) => g._id),
        missingItems: [
          {
            key: 'warm_socks',
            slot: 'accessory',
            label: 'Warm Wool Socks',
            reason: 'Legacy stale entry',
            priority: 'recommended',
            importance: 'optional',
            weatherGap: true,
          },
        ],
      },
    };
    const refreshedFollowUp = await handleConversationalStylingTurn({
      userId: 'task21a-user',
      garments: formalWardrobe,
      prompt: 'What should I buy if something is missing?',
      previousState: stalePrevState,
      liveWeather: weather12Dry,
    });
    assert.equal(refreshedFollowUp.clarificationRequired, false);
    assert.equal((refreshedFollowUp.recommendedOutfit?.missingItems || []).some((m) => /sock/i.test(m.label)), false);
    assert.match(refreshedFollowUp.reply, /nothing essential is missing|already have everything/i);

    // Verify sock eligibility directly (temporary diagnostic logging removed in Task 21C)
    const formalSockCheck = evaluateWarmSockEligibility({
      weather: weather12Dry,
      outfit: formalOutfit,
      outfitProfile: inspectOutfitCharacteristics(formalOutfit),
    });
    assert.equal(formalSockCheck.eligible, false);
    assert.equal(formalSockCheck.reason, 'calm_moderate_cold_formal_footwear_no_thermal_deficit');
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('14. Task 21B: missing product discovery distinction, empty weather preservation, and voice follow-up coverage', async () => {
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;

  PreferenceFeedback.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  WearHistory.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  UserProfile.findOne = () => ({ lean: async () => null });

  const makeItem = (id, overrides) => ({
    _id: id,
    userId: 'task21b-user',
    name: 'Item',
    category: 'Shirt',
    color: 'Navy',
    season: 'All-Season',
    occasionTags: ['Formal', 'Casual', 'Office'],
    style: 'Formal',
    ...overrides,
  });

  const shirt = makeItem('shirt-21b', { name: 'Crisp White Shirt', category: 'Shirt', color: 'White' });
  const trousers = makeItem('trousers-21b', { name: 'Charcoal Trousers', category: 'Trousers', color: 'Charcoal' });
  const blazer = makeItem('blazer-21b', { name: 'Navy Blazer', category: 'Blazer', color: 'Navy' });
  const oxfordShoes = makeItem('oxford-21b', { name: 'Black Leather Oxfords', category: 'Formal Shoes', color: 'Black' });
  const casualShirt = makeItem('cshirt-21b', { name: 'Olive Polo Shirt', category: 'T-shirt', color: 'Olive', style: 'Casual' });
  const jeans = makeItem('jeans-21b', { name: 'Dark Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual' });
  const sneakers = makeItem('sneakers-21b', { name: 'White Sneakers', category: 'Shoes', color: 'White', style: 'Casual' });

  const weather12Dry = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Delhi, Delhi', latitude: 28.61, longitude: 77.21 },
    targetDay: 'today',
    temperatureC: 12,
    feelsLikeC: 12,
    humidityPct: 45,
    windSpeedKmh: 5,
    precipProbPct: 0,
    uvIndex: 2,
    conditionLabel: 'Clear sky',
    summaryText: 'Delhi, Delhi: Clear sky, 12°C (feels like 12°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 12,
      feelsLikeC: 12,
      humidityPct: 45,
      windSpeedKmh: 5,
      precipProbPct: 0,
      uvIndex: 2,
    }),
  };

  try {
    // Scenario 1: No weather gaps and no genuine shopping gaps -> empty missingItems + clear explanation without "and weather" when weather absent
    const completeCasualWardrobe = [casualShirt, jeans, sneakers];
    const completeOutfitPrompt = await handleConversationalStylingTurn({
      userId: 'task21b-user',
      garments: completeCasualWardrobe,
      prompt: 'Suggest a casual outfit',
    });
    assert.ok(completeOutfitPrompt.recommendedOutfit);
    assert.deepEqual(completeOutfitPrompt.recommendedOutfit.missingItems, []);

    const completeBuyWithoutWeather = await handleConversationalStylingTurn({
      userId: 'task21b-user',
      garments: completeCasualWardrobe,
      prompt: 'What can I buy to complete this outfit?',
      previousState: completeOutfitPrompt.nextState,
    });
    assert.equal(completeBuyWithoutWeather.clarificationRequired, false);
    assert.match(completeBuyWithoutWeather.reply, /Core pieces in your outfit are covered|weather-related needs could not be verified/i);
    assert.doesNotMatch(completeBuyWithoutWeather.reply, /no additional purchase is currently needed/i);

    const weather22Mild = {
      ok: true,
      source: 'open-meteo',
      attribution: WEATHER_ATTRIBUTION,
      location: { label: 'Bengaluru, Karnataka', latitude: 12.97, longitude: 77.59 },
      targetDay: 'today',
      temperatureC: 22,
      feelsLikeC: 22,
      humidityPct: 50,
      windSpeedKmh: 8,
      precipProbPct: 0,
      uvIndex: 3,
      conditionLabel: 'Partly cloudy',
      summaryText: 'Bengaluru, Karnataka: Partly cloudy, 22°C (feels like 22°C)',
      hourlySummary: [],
      ...classifyWeatherConditions({
        temperatureC: 22,
        feelsLikeC: 22,
        humidityPct: 50,
        windSpeedKmh: 8,
        precipProbPct: 0,
        uvIndex: 3,
      }),
    };
    const verifiedCompleteBuy = await handleConversationalStylingTurn({
      userId: 'task21b-user',
      garments: completeCasualWardrobe,
      prompt: 'What can I buy to complete this outfit?',
      previousState: completeOutfitPrompt.nextState,
      liveWeather: weather22Mild,
    });
    assert.equal(verifiedCompleteBuy.clarificationRequired, false);
    assert.match(verifiedCompleteBuy.reply, /no additional purchase is currently needed/i);

    // Scenarios 2, 3, 4 & 5: Empty weather gaps preserve ordinary missing items + distinguish essential vs weather_required vs optional_weather vs styling_improvement
    const partialWardrobeNoShoes = [shirt, trousers, blazer];
    const engineResult = generateRuleBasedCandidates(partialWardrobeNoShoes, {
      occasion: 'Formal',
      season: 'Winter',
      limit: 3,
      weatherContext: weather12Dry,
    });
    const best = engineResult.outfits[0];
    assert.ok(best, 'expected formal candidate even when shoes are missing');

    const emptyWeatherAnalysis = analyzeWeatherWardrobeNeeds({
      garments: partialWardrobeNoShoes,
      outfit: best,
      weatherContext: weather12Dry,
    });
    assert.deepEqual(emptyWeatherAnalysis.missingEssentials, []);

    const mergedOrdinaryOnly = mergeWeatherMissingItems(best.missingItems, emptyWeatherAnalysis);
    assert.ok(
      mergedOrdinaryOnly.some((m) => m.slot === 'shoes' && /Formal Dress Shoes/i.test(m.label)),
      'empty weather gap array must never hide ordinary missing essentials'
    );

    const mixedEnriched = await enrichMissingItemsWithShoppingGuidance(
      [
        {
          slot: 'shoes',
          label: 'Formal Dress Shoes',
          reason: 'No suitable formal shoes found in your wardrobe.',
          priority: 'high',
        },
        {
          slot: 'accessory',
          label: 'Windproof Umbrella',
          reason: 'Rain protection for expected showers.',
          priority: 'essential',
          importance: 'essential',
          weatherGap: true,
        },
        {
          slot: 'accessory',
          label: 'Warm Knit Beanie',
          reason: 'Optional thermal headwear comfort.',
          priority: 'recommended',
          importance: 'optional',
          weatherGap: true,
        },
        {
          slot: 'accessory',
          label: 'Tie & Classic Belt / Watch',
          reason: 'Polishes a formal outfit.',
          priority: 'low',
        },
      ],
      {
        occasion: 'Formal',
        catalogFetcher: async () => ({
          integrationStatus: 'configured',
          provider: 'serpapi',
          products: [],
        }),
      }
    );

    const shoesItem = mixedEnriched.find((m) => m.label === 'Formal Dress Shoes');
    const umbrellaItem = mixedEnriched.find((m) => m.label === 'Windproof Umbrella');
    const beanieItem = mixedEnriched.find((m) => m.label === 'Warm Knit Beanie');
    const stylingItem = mixedEnriched.find((m) => /Tie & Classic Belt/i.test(m.label));

    assert.equal(shoesItem.requirementType, 'essential');
    assert.equal(shoesItem.weatherGap, false);
    assert.ok(shoesItem.searchQuery && shoesItem.searchQuery.length > 0);
    // Scenario 6: Zero product results handled truthfully without inventing products or fallback socks
    assert.equal(shoesItem.catalogIntegration.products.length, 0);
    assert.equal(shoesItem.catalogIntegration.budgetStatus, 'no_matching_products');

    assert.equal(umbrellaItem.requirementType, 'weather_required');
    assert.equal(umbrellaItem.weatherGap, true);
    assert.equal(beanieItem.requirementType, 'optional_weather');
    assert.equal(stylingItem.requirementType, 'styling_improvement');
    assert.equal(stylingItem.weatherGap, false);

    // Scenario 7: Voice follow-up "What can I buy to complete this outfit?" classifies cleanly and distinguishes tiers
    const weatherRainyUv = {
      ok: true,
      source: 'open-meteo',
      attribution: WEATHER_ATTRIBUTION,
      location: { label: 'Delhi, Delhi', latitude: 28.61, longitude: 77.21 },
      targetDay: 'today',
      temperatureC: 22,
      feelsLikeC: 22,
      humidityPct: 70,
      windSpeedKmh: 12,
      precipProbPct: 85,
      precipitationMm: 4,
      uvIndex: 7,
      conditionLabel: 'Passing rain & sun',
      summaryText: 'Delhi, Delhi: Passing rain & sun, 22°C (feels like 22°C)',
      hourlySummary: [],
      ...classifyWeatherConditions({
        temperatureC: 22,
        feelsLikeC: 22,
        humidityPct: 70,
        windSpeedKmh: 12,
        precipProbPct: 85,
        precipitationMm: 4,
        uvIndex: 7,
      }),
    };

    const mixedVoiceTurn = await handleConversationalStylingTurn({
      userId: 'task21b-user',
      garments: partialWardrobeNoShoes,
      prompt: 'What can I buy to complete this outfit?',
      previousState: {
        currentOccasion: 'Formal',
        currentSeason: 'All-Season',
        constraints: {},
        lastWeatherContext: weatherRainyUv,
        latestRecommendation: {
          ...best,
          combinationKey: 'task21b-mixed-key',
          garmentIds: partialWardrobeNoShoes.map((g) => g._id),
          missingItems: mixedEnriched,
        },
      },
      liveWeather: weatherRainyUv,
    });
    assert.equal(mixedVoiceTurn.clarificationRequired, false);
    assert.match(mixedVoiceTurn.reply, /Essential missing items: formal dress shoes/i);
    assert.match(mixedVoiceTurn.reply, /Weather-required essentials:.*windproof umbrella/i);
    assert.match(mixedVoiceTurn.reply, /Optional styling additions: tie & classic belt \/ watch/i);

    const weatherHighUv = {
      ok: true,
      source: 'open-meteo',
      attribution: WEATHER_ATTRIBUTION,
      location: { label: 'Delhi, Delhi', latitude: 28.61, longitude: 77.21 },
      targetDay: 'today',
      temperatureC: 31,
      feelsLikeC: 32,
      humidityPct: 35,
      windSpeedKmh: 8,
      precipProbPct: 0,
      precipitationMm: 0,
      uvIndex: 8,
      conditionLabel: 'Clear sky',
      summaryText: 'Delhi, Delhi: Clear sky, 31°C (feels like 32°C)',
      hourlySummary: [],
      ...classifyWeatherConditions({
        temperatureC: 31,
        feelsLikeC: 32,
        humidityPct: 35,
        windSpeedKmh: 8,
        precipProbPct: 0,
        precipitationMm: 0,
        uvIndex: 8,
      }),
    };
    const optionalWeatherVoiceTurn = await handleConversationalStylingTurn({
      userId: 'task21b-user',
      garments: [casualShirt, jeans, sneakers],
      prompt: 'What can I buy to complete this outfit?',
      previousState: {
        currentOccasion: 'Casual',
        currentSeason: 'Summer',
        constraints: {},
        lastWeatherContext: weatherHighUv,
        latestRecommendation: {
          combinationKey: 'task21b-uv-key',
          title: 'Casual UV Check',
          occasion: 'Casual',
          garmentIds: [casualShirt._id, jeans._id, sneakers._id],
          items: [
            { slot: 'top', garment: casualShirt },
            { slot: 'bottom', garment: jeans },
            { slot: 'shoes', garment: sneakers },
          ],
          missingItems: [],
        },
      },
      liveWeather: weatherHighUv,
    });
    assert.equal(optionalWeatherVoiceTurn.clarificationRequired, false);
    assert.match(optionalWeatherVoiceTurn.reply, /Optional weather additions:.*cap/i);
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('15. Task 21C: diagnostic logs removed, unavailable socks/cap preserved, honest purchase status', async () => {
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;
  PreferenceFeedback.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  WearHistory.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  UserProfile.findOne = () => ({ lean: async () => null });

  const makeItem = (id, overrides) => ({
    _id: id,
    userId: 'task21c-user',
    name: 'Item',
    category: 'T-shirt',
    color: 'Olive',
    season: 'All-Season',
    occasionTags: ['Casual'],
    style: 'Casual',
    ...overrides,
  });

  const tee = makeItem('c21-tee', { name: 'Olive Polo', category: 'T-shirt', color: 'Olive' });
  const capri = makeItem('c21-capri', { name: 'Navy Capri Trousers', category: 'Trousers', color: 'Navy' });
  const jeans = makeItem('c21-jeans', { name: 'Dark Blue Jeans', category: 'Jeans', color: 'Blue' });
  const sneakers = makeItem('c21-sneakers', { name: 'White Canvas Sneakers', category: 'Shoes', color: 'White' });
  const winterJacket = makeItem('c21-jacket', { name: 'Charcoal Winter Jacket', category: 'Jacket', color: 'Charcoal', season: 'Winter' });
  const warmSweater = makeItem('c21-sweater', { name: 'Grey Wool Sweater', category: 'Sweater', color: 'Grey', season: 'Winter' });
  const woolSocks = makeItem('c21-socks', { name: 'Merino Wool Socks', category: 'Accessory', color: 'Charcoal', season: 'Winter' });
  const baseballCap = makeItem('c21-cap', { name: 'Khaki Baseball Cap', category: 'Accessory', color: 'Khaki', season: 'Summer' });

  const veryColdWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Shimla, HP', latitude: 31.1, longitude: 77.17 },
    targetDay: 'today',
    temperatureC: 4,
    feelsLikeC: 2,
    humidityPct: 60,
    windSpeedKmh: 20,
    precipProbPct: 10,
    uvIndex: 2,
    conditionLabel: 'Cold breeze',
    summaryText: 'Shimla, HP: Cold breeze, 4°C (feels like 2°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 4,
      feelsLikeC: 2,
      humidityPct: 60,
      windSpeedKmh: 20,
      precipProbPct: 10,
      uvIndex: 2,
    }),
  };

  const mildCalmWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Bengaluru', latitude: 12.97, longitude: 77.59 },
    targetDay: 'today',
    temperatureC: 22,
    feelsLikeC: 22,
    humidityPct: 50,
    windSpeedKmh: 8,
    precipProbPct: 5,
    uvIndex: 3,
    conditionLabel: 'Partly cloudy',
    summaryText: 'Bengaluru: Partly cloudy, 22°C (feels like 22°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 22,
      feelsLikeC: 22,
      humidityPct: 50,
      windSpeedKmh: 8,
      precipProbPct: 5,
      uvIndex: 3,
    }),
  };

  const moderateUvWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Pune', latitude: 18.52, longitude: 73.85 },
    targetDay: 'today',
    temperatureC: 30,
    feelsLikeC: 31,
    humidityPct: 40,
    windSpeedKmh: 10,
    precipProbPct: 0,
    uvIndex: 7,
    conditionLabel: 'Clear sunny',
    summaryText: 'Pune: Clear sunny, 30°C (feels like 31°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 30,
      feelsLikeC: 31,
      humidityPct: 40,
      windSpeedKmh: 10,
      precipProbPct: 0,
      uvIndex: 7,
    }),
  };

  const extremeUvWeather = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Jaipur', latitude: 26.91, longitude: 75.79 },
    targetDay: 'today',
    temperatureC: 38,
    feelsLikeC: 40,
    humidityPct: 25,
    windSpeedKmh: 10,
    precipProbPct: 0,
    uvIndex: 10,
    conditionLabel: 'Extreme UV & heat',
    summaryText: 'Jaipur: Extreme UV & heat, 38°C (feels like 40°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 38,
      feelsLikeC: 40,
      humidityPct: 25,
      windSpeedKmh: 10,
      precipProbPct: 0,
      uvIndex: 10,
    }),
  };

  try {
    // 1. Required socks unavailable (4°C very cold, no socks) -> preserved past 3-item cap, required_missing, Find Products ready
    const coldBareWardrobe = [tee, jeans, sneakers];
    const coldTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: coldBareWardrobe,
      prompt: 'What should I wear today?',
      liveWeather: veryColdWeather,
    });
    const coldMissing = coldTurn.recommendedOutfit.missingItems;
    const missingSocks = coldMissing.find((m) => m.key === 'warm_socks' || /Warm Wool Socks/i.test(m.label));
    assert.ok(missingSocks, 'unavailable required socks must never be truncated or lost');
    assert.equal(missingSocks.requirementType, 'weather_required');
    assert.ok(missingSocks.searchQuery && missingSocks.catalogIntegration?.searchLinks?.length > 0);
    assert.equal(coldTurn.recommendedOutfit.purchaseStatus.status, 'required_missing');
    assert.equal(coldTurn.recommendedOutfit.purchaseStatus.hasRequiredMissing, true);

    // 2. Required cap unavailable (extreme UV 10, ordinary items owned) -> required_missing, NOT "No additional purchase needed"
    const sunnyBareTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: [tee, capri, sneakers],
      prompt: 'What should I wear today?',
      liveWeather: extremeUvWeather,
    });
    const missingReqCap = sunnyBareTurn.recommendedOutfit.missingItems.find((m) => /cap/i.test(m.label));
    assert.ok(missingReqCap, 'Capri Trousers must NEVER falsely match Breathable Sun Cap as owned');
    assert.equal(missingReqCap.requirementType, 'weather_required');
    assert.equal(sunnyBareTurn.recommendedOutfit.purchaseStatus.status, 'required_missing');

    // 3. Both required socks and winter knit cap/beanie unavailable -> BOTH represented correctly without cap/truncation
    const missingWinterCap = coldMissing.find((m) => m.key === 'cold_beanie' || /beanie/i.test(m.label));
    assert.ok(missingWinterCap && missingSocks, 'both required socks and knit cap/beanie must survive normalization together');
    // Also verify explicit request for both socks and cap without duplicates/overwrites
    const explicitBothTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: [tee, jeans, sneakers],
      prompt: 'Suggest a casual outfit with socks and cap',
      liveWeather: mildCalmWeather,
    });
    const expLabels = explicitBothTurn.recommendedOutfit.missingItems.map((m) => m.label.toLowerCase());
    assert.ok(expLabels.some((l) => /\bsocks\b/.test(l)));
    assert.ok(expLabels.some((l) => /\bcap\b/.test(l)));

    // 4 & 5. Socks and cap NOT required in calm moderate weather -> no unnecessary recommendations
    const mildAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [tee, capri, sneakers],
      outfit: { occasion: 'Casual', items: [{ slot: 'top', garment: tee }, { slot: 'bottom', garment: capri }, { slot: 'shoes', garment: sneakers }] },
      weatherContext: mildCalmWeather,
    });
    assert.equal(
      [...mildAnalysis.missingEssentials, ...mildAnalysis.missingOptional].some((m) => /sock|cap/i.test(m.label)),
      false
    );

    // 6 & 7. Required/weather items owned & no gaps under verified mild weather -> status === 'covered' (NO ADDITIONAL PURCHASE NEEDED valid)
    const mildTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: [tee, jeans, sneakers],
      prompt: 'What should I wear today?',
      liveWeather: mildCalmWeather,
    });
    assert.deepEqual(mildTurn.recommendedOutfit.missingItems, []);
    assert.equal(mildTurn.recommendedOutfit.purchaseStatus.status, 'covered');
    assert.equal(mildTurn.recommendedOutfit.purchaseStatus.headline, 'NO ADDITIONAL PURCHASE NEEDED');

    // Owned cold socks & winter cap + jacket/sweater -> no duplicate purchases
    const ownedColdAnalysis = analyzeWeatherWardrobeNeeds({
      garments: [tee, jeans, sneakers, winterJacket, warmSweater, woolSocks, baseballCap, { _id: 'c21-beanie', name: 'Black Knit Beanie', category: 'Accessory', color: 'Black', season: 'Winter' }],
      outfit: { occasion: 'Casual', items: [{ slot: 'top', garment: warmSweater }, { slot: 'outerwear', garment: winterJacket }, { slot: 'bottom', garment: jeans }, { slot: 'shoes', garment: sneakers }] },
      weatherContext: veryColdWeather,
    });
    assert.equal(
      [...ownedColdAnalysis.missingEssentials, ...ownedColdAnalysis.missingOptional].some((m) => /sock|beanie/i.test(m.label)),
      false
    );

    // 8. Required weather item unavailable while ordinary outfit items owned -> status must NOT be covered
    assert.notEqual(sunnyBareTurn.recommendedOutfit.purchaseStatus.status, 'covered');

    // 9. Optional unavailable weather item (UV 7, Breathable Sun Cap + UV Sunglasses missing; test sunglasses owned so ONLY optional sun_cap missing)
    const modUvTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: [tee, jeans, sneakers, { _id: 'c21-shades', name: 'Polarized UV Sunglasses', category: 'Accessory', color: 'Black', season: 'Summer' }],
      prompt: 'What should I wear today?',
      liveWeather: moderateUvWeather,
    });
    const optCapItem = modUvTurn.recommendedOutfit.missingItems.find((m) => /sun cap/i.test(m.label));
    assert.ok(optCapItem, 'optional unavailable sun cap at UV 7 must stay visible');
    assert.equal(optCapItem.requirementType, 'optional_weather');
    assert.equal(optCapItem.importance, 'optional');
    assert.equal(modUvTurn.recommendedOutfit.purchaseStatus.status, 'optional_available');
    assert.equal(modUvTurn.recommendedOutfit.purchaseStatus.hasRequiredMissing, false);

    // 10. Unverified weather (no live weather) -> purchaseStatus.status === 'unverified', NOT 'covered'
    const noWeatherTurn = await handleConversationalStylingTurn({
      userId: 'task21c-user',
      garments: [tee, jeans, sneakers],
      prompt: 'Suggest a casual outfit',
    });
    assert.deepEqual(noWeatherTurn.recommendedOutfit.missingItems, []);
    assert.equal(noWeatherTurn.recommendedOutfit.purchaseStatus.status, 'unverified');
    assert.equal(noWeatherTurn.recommendedOutfit.purchaseStatus.weatherVerified, false);

    // Also test unmerged safety check directly
    const safetyStatus = computeOutfitPurchaseStatus({
      missingItems: [],
      weatherGuidance: { missingEssentials: [{ label: 'Warm Wool Socks', slot: 'accessory' }], missingOptional: [] },
      weatherVerified: true,
    });
    assert.equal(safetyStatus.status, 'required_missing');

    // 12. Verify no temporary diagnostic logging remains in weatherStylingService.js
    const here = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
    const wsSource = fs.readFileSync(resolve(here, '../src/services/weatherStylingService.js'), 'utf8');
    assert.equal(/vybe:weather-audit|sockDecision|finalMissingItems|setWeatherStylingLoggerForTests/.test(wsSource), false);
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('16. Task 21D: missing-item Tap to Find Products requests route real searchQuery for socks/cap, fall back safely, and invoke backend shopping lookup', async () => {
  const originalFetch = globalThis.fetch;
  const prevProvider = process.env.SHOPPING_PROVIDER;
  const prevSerpKey = process.env.SERPAPI_API_KEY;
  process.env.SHOPPING_PROVIDER = 'serpapi';
  process.env.SERPAPI_API_KEY = 'test-serpapi-21d-key';

  resetShoppingCacheForTests();
  resetShoppingRateLimitsForTests();
  setShoppingProfileLoaderForTests(async () => ({
    budgetPreference: 'under-2000',
  }));

  const capturedQueries = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url));
    const q = parsed.searchParams.get('q') || '';
    capturedQueries.push(q);
    if (/\bsock/i.test(q)) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Jockey Men Merino Warm Wool Crew Socks',
              price: '₹599',
              extracted_price: 599,
              source: 'Amazon India',
              link: 'https://www.amazon.in/dp/B021DSOCKS',
              rating: 4.5,
              reviews: 210,
            },
          ],
        }),
      };
    }
    if (/\bcap\b/i.test(q)) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          shopping_results: [
            {
              title: 'Puma Breathable Cotton Sun Cap',
              price: '₹799',
              extracted_price: 799,
              source: 'Flipkart',
              link: 'https://www.flipkart.com/puma-sun-cap/p/itm21dcap',
              rating: 4.4,
              reviews: 95,
            },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        shopping_results: [
          {
            title: 'Van Heusen Men Formal Black Leather Derby Shoes',
            price: '₹1,899',
            extracted_price: 1899,
            source: 'Myntra',
            link: 'https://www.myntra.com/formal-shoes/p/itm21dshoe',
            rating: 4.3,
            reviews: 80,
          },
        ],
      }),
    };
  };

  const makeRes = () => ({
    statusCode: 200,
    payload: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.payload = b;
      return this;
    },
  });

  try {
    // 1. Weather-required missing socks request forwards socks searchQuery -> returns socks products
    const socksRes = makeRes();
    await searchMissingItemProducts(
      {
        userId: 'task21d-user',
        body: {
          slot: 'accessory',
          label: 'Warm Wool Socks',
          searchQuery: 'men warm wool thermal crew socks',
          occasion: 'Casual',
        },
      },
      socksRes
    );
    assert.equal(socksRes.statusCode, 200);
    assert.equal(socksRes.payload.catalogIntegration.integrationStatus, 'configured');
    assert.match(socksRes.payload.catalogIntegration.products[0].title, /Socks/i);
    assert.ok(capturedQueries.some((q) => /men warm wool thermal crew socks/i.test(q)));

    // 2. Missing cap request forwards cap searchQuery -> returns cap products without touching socks
    const capRes = makeRes();
    await searchMissingItemProducts(
      {
        userId: 'task21d-user',
        body: {
          slot: 'accessory',
          label: 'Breathable Sun Cap',
          searchQuery: 'breathable cotton sun cap',
          occasion: 'Casual',
        },
      },
      capRes
    );
    assert.equal(capRes.statusCode, 200);
    assert.match(capRes.payload.catalogIntegration.products[0].title, /\bCap\b/i);
    assert.ok(capturedQueries.some((q) => /breathable cotton sun cap/i.test(q)));

    // 3. Ordinary missing shoes with absent searchQuery -> safely falls back to category-to-query mapping
    const fallbackShoesRes = makeRes();
    await searchMissingItemProducts(
      {
        userId: 'task21d-user',
        body: {
          slot: 'shoes',
          label: 'Formal Dress Shoes',
          occasion: 'Formal',
        },
      },
      fallbackShoesRes
    );
    assert.equal(fallbackShoesRes.statusCode, 200);
    assert.match(fallbackShoesRes.payload.catalogIntegration.products[0].title, /Derby Shoes/i);

    // 4. Mismatched searchQuery for socks (e.g. "leather belt") is rejected by relevance guard and falls back to socks query
    const safeGuardResult = await fetchApprovedCatalogProducts({
      slot: 'accessory',
      label: 'Warm Wool Socks',
      searchQuery: 'genuine leather belt',
      occasion: 'Casual',
      catalogFetcher: async ({ query }) => {
        capturedQueries.push(`guard:${query}`);
        return {
          integrationStatus: 'configured',
          provider: 'serpapi',
          products: [
            {
              title: 'Jockey Men Merino Socks',
              priceInr: 499,
              formattedPrice: '₹499',
              priceAvailable: true,
              retailer: 'Amazon India',
              productUrl: 'https://www.amazon.in/dp/B0GUARD',
              urlType: 'direct_product',
              isDirectProductLink: true,
            },
          ],
        };
      },
    });
    assert.equal(safeGuardResult.products.length, 1);
    assert.equal(capturedQueries.some((q) => /guard:.*belt/i.test(q)), false);
    assert.ok(capturedQueries.some((q) => /guard:.*socks/i.test(q)));
  } finally {
    globalThis.fetch = originalFetch;
    resetShoppingProfileLoaderForTests();
    resetShoppingCacheForTests();
    resetShoppingRateLimitsForTests();
    if (prevProvider === undefined) delete process.env.SHOPPING_PROVIDER;
    else process.env.SHOPPING_PROVIDER = prevProvider;
    if (prevSerpKey === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevSerpKey;
  }
});

test('17. Task 21E: authoritative backend state reconciles weatherGuidance + missingItems across conversational advice turns and prevents false covered contradictions', async () => {
  const origFeedbackFind = PreferenceFeedback.find;
  const origWearFind = WearHistory.find;
  const origProfileFind = UserProfile.findOne;
  PreferenceFeedback.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  WearHistory.find = () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  });
  UserProfile.findOne = () => ({ lean: async () => null });

  const shirt = { _id: 'e21-top', name: 'Olive Polo', category: 'T-shirt', color: 'Olive', season: 'All-Season', occasionTags: ['Casual'], style: 'Casual' };
  const jeans = { _id: 'e21-btm', name: 'Blue Jeans', category: 'Jeans', color: 'Blue', season: 'All-Season', occasionTags: ['Casual'], style: 'Casual' };
  const sneakers = { _id: 'e21-shoe', name: 'White Sneakers', category: 'Shoes', color: 'White', season: 'All-Season', occasionTags: ['Casual'], style: 'Casual' };
  const bareWardrobe = [shirt, jeans, sneakers];

  const weather4C = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Shimla, HP', latitude: 31.1, longitude: 77.17 },
    targetDay: 'today',
    temperatureC: 4,
    feelsLikeC: 2,
    humidityPct: 60,
    windSpeedKmh: 20,
    precipProbPct: 10,
    uvIndex: 2,
    conditionLabel: 'Cold breeze',
    summaryText: 'Shimla, HP: Cold breeze, 4°C (feels like 2°C)',
    hourlySummary: [],
    ...classifyWeatherConditions({
      temperatureC: 4,
      feelsLikeC: 2,
      humidityPct: 60,
      windSpeedKmh: 20,
      precipProbPct: 10,
      uvIndex: 2,
    }),
  };

  try {
    // Contradiction check: empty normalized missingItems + unmerged weatherGuidance must NEVER return covered
    const reconciled = resolveAuthoritativeOutfitPurchaseState({
      missingItems: [],
      weatherGuidance: {
        missingEssentials: [
          {
            key: 'warm_socks',
            slot: 'accessory',
            label: 'Warm Wool Socks',
            reason: 'Cold weather.',
            priority: 'high',
            importance: 'essential',
          },
        ],
        missingOptional: [],
      },
      weatherVerified: true,
    });
    assert.equal(reconciled.purchaseStatus.status, 'required_missing');
    assert.equal(reconciled.shouldRenderCta, true);
    assert.equal(reconciled.authoritativeMissingItems.length, 1);
    assert.equal(reconciled.authoritativeMissingItems[0].requirementType, 'weather_required');

    // Duplicate across both sources deduplicates without losing higher priority
    const deduped = resolveAuthoritativeOutfitPurchaseState({
      missingItems: [
        {
          key: 'warm_socks',
          slot: 'accessory',
          label: 'Warm Wool Socks',
          reason: 'Cold weather.',
          priority: 'high',
          importance: 'essential',
          weatherGap: true,
        },
      ],
      weatherGuidance: {
        missingEssentials: [
          {
            key: 'warm_socks',
            slot: 'accessory',
            label: 'Warm Wool Socks',
            reason: 'Cold weather.',
            priority: 'high',
            importance: 'essential',
          },
        ],
        missingOptional: [],
      },
      weatherVerified: true,
    });
    assert.equal(deduped.authoritativeMissingItems.length, 1);
    assert.equal(deduped.purchaseStatus.status, 'required_missing');

    // Conversational advice follow-up after 4°C recommendation retains weatherGuidance, missingItems, and required_missing status
    const turn1 = await handleConversationalStylingTurn({
      userId: 'task21e-user',
      garments: bareWardrobe,
      prompt: 'What should I wear today?',
      liveWeather: weather4C,
    });
    assert.equal(turn1.recommendedOutfit.purchaseStatus.status, 'required_missing');
    assert.ok(turn1.recommendedOutfit.weatherGuidance);

    const adviceFollowUp = await handleConversationalStylingTurn({
      userId: 'task21e-user',
      garments: bareWardrobe,
      prompt: 'Is this the best available?',
      previousState: turn1.nextState,
      liveWeather: weather4C,
    });
    assert.ok(adviceFollowUp.recommendedOutfit);
    assert.ok(adviceFollowUp.recommendedOutfit.weatherGuidance);
    assert.equal(adviceFollowUp.recommendedOutfit.purchaseStatus.status, 'required_missing');
    assert.ok(adviceFollowUp.recommendedOutfit.missingItems.some((m) => /Warm Wool Socks/i.test(m.label)));
  } finally {
    PreferenceFeedback.find = origFeedbackFind;
    WearHistory.find = origWearFind;
    UserProfile.findOne = origProfileFind;
  }
});

test('18. Task 21F: exact screenshot scenario audit — prefers paired outfit item ID, verifies optional hoodie, keeps honest covered at calm 11-17C, and surfaces genuinely missing items under cold/UV', async () => {
  const orangeBlueJacket = {
    _id: 'garment-orange-blue-jacket',
    name: 'Orange Blue Jacket',
    category: 'Jacket',
    color: 'Orange Blue',
    season: 'Winter',
    style: 'Casual',
  };
  const blueJacket = {
    _id: 'garment-blue-jacket',
    name: 'Blue jacket',
    category: 'Jacket',
    color: 'Blue',
    season: 'Winter',
    style: 'Casual',
  };
  const brownHoodie = {
    _id: 'garment-brown-hoodie',
    name: 'Brown Washed Hoodie',
    category: 'Hoodie',
    color: 'Brown',
    season: 'Winter',
    style: 'Casual',
  };
  const whiteTshirt = {
    _id: 'garment-white-tshirt',
    name: 'White T-shirt',
    category: 'T-shirt',
    color: 'White',
    season: 'Summer',
    style: 'Casual',
  };
  const greyTrackpants = {
    _id: 'garment-grey-trackpants',
    name: 'Grey baggy track pants',
    category: 'Trackpants',
    color: 'Grey',
    season: 'All-Season',
    style: 'Casual',
  };
  const sneakers = {
    _id: 'garment-sneakers',
    name: 'White Black Sneakers',
    category: 'Shoes',
    color: 'White',
    season: 'All-Season',
    style: 'Casual',
  };

  const wardrobe = [
    orangeBlueJacket,
    whiteTshirt,
    greyTrackpants,
    blueJacket,
    sneakers,
    brownHoodie,
  ];

  const screenshotOutfit = {
    combinationKey: 'screenshot-combo-21f',
    title: 'White T-shirt, Grey baggy track pants & Blue jacket',
    occasion: 'Casual',
    items: [
      { slot: 'top', garment: whiteTshirt },
      { slot: 'bottom', garment: greyTrackpants },
      { slot: 'outerwear', garment: blueJacket },
      { slot: 'shoes', garment: sneakers },
    ],
  };

  const weather11to17 = {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Jammu, Jammu and Kashmir', latitude: 32.73, longitude: 74.87 },
    targetDay: 'today',
    temperatureC: 14,
    feelsLikeC: 13.7,
    humidityPct: 60,
    windSpeedKmh: 3,
    precipProbPct: 0,
    uvIndex: 3,
    conditionLabel: 'Mainly clear',
    summaryText: 'Jammu, Jammu and Kashmir: 14°C (feels like 14°C), mainly clear',
    hourlySummary: [
      { period: 'Morning', hourLabel: '09:00', temperatureC: 12, feelsLikeC: 11, precipProbPct: 0, uvIndex: 1.3, conditionLabel: 'Clear sky', flags: { isRainy: false, isHighUv: false } },
      { period: 'Afternoon', hourLabel: '14:00', temperatureC: 18, feelsLikeC: 17, precipProbPct: 0, uvIndex: 2.5, conditionLabel: 'Overcast', flags: { isRainy: false, isHighUv: false } },
    ],
    ...classifyWeatherConditions({
      temperatureC: 14,
      feelsLikeC: 13.7,
      humidityPct: 60,
      windSpeedKmh: 3,
      precipProbPct: 0,
      uvIndex: 3,
    }),
  };

  // 1. Screenshot conditions (11°C -> 17°C calm, low UV): prefers paired Blue jacket ID, confirms optional hoodie, honest covered
  const screenshotWg = analyzeWeatherWardrobeNeeds({
    garments: wardrobe,
    outfit: screenshotOutfit,
    weatherContext: weather11to17,
  });
  const ownedOuter = screenshotWg.ownedAdditions.find((a) => a.key === 'outer_coat_or_jacket');
  const ownedMid = screenshotWg.ownedAdditions.find((a) => a.key === 'warm_mid_layer');

  assert.equal(ownedOuter.garment._id, blueJacket._id);
  assert.equal(ownedOuter.garment.name, 'Blue jacket');
  assert.equal(ownedOuter.alreadyInOutfit, true);
  assert.equal(ownedOuter.importance, 'essential');

  assert.equal(ownedMid.garment._id, brownHoodie._id);
  assert.equal(ownedMid.importance, 'optional');
  assert.equal(ownedMid.alreadyInOutfit, false);

  assert.deepEqual(screenshotWg.missingEssentials, []);
  assert.deepEqual(screenshotWg.missingOptional, []);

  const coveredState = resolveAuthoritativeOutfitPurchaseState({
    missingItems: mergeWeatherMissingItems([], screenshotWg),
    weatherGuidance: screenshotWg,
    weatherVerified: true,
    occasion: 'Casual',
  });
  assert.equal(coveredState.purchaseStatus.status, 'covered');
  assert.equal(coveredState.shouldRenderCta, false);

  // 2. Same wardrobe in freezing cold (4°C) or high-UV (UV 10) surfaces genuinely missing unowned socks/cap with CTA active
  const veryColdWeather = {
    ...weather11to17,
    temperatureC: 4,
    feelsLikeC: 2,
    windSpeedKmh: 20,
    ...classifyWeatherConditions({
      temperatureC: 4,
      feelsLikeC: 2,
      humidityPct: 60,
      windSpeedKmh: 20,
      precipProbPct: 0,
      uvIndex: 2,
    }),
  };
  const coldWg = analyzeWeatherWardrobeNeeds({
    garments: wardrobe,
    outfit: screenshotOutfit,
    weatherContext: veryColdWeather,
  });
  const coldState = resolveAuthoritativeOutfitPurchaseState({
    missingItems: mergeWeatherMissingItems([], coldWg),
    weatherGuidance: coldWg,
    weatherVerified: true,
    occasion: 'Casual',
  });
  assert.equal(coldState.purchaseStatus.status, 'required_missing');
  assert.equal(coldState.shouldRenderCta, true);
  assert.ok(coldState.authoritativeMissingItems.some((m) => /Warm Wool Socks/i.test(m.label) && m.searchQuery));

  const extremeUvWeather = {
    ...weather11to17,
    temperatureC: 38,
    feelsLikeC: 40,
    uvIndex: 10,
    ...classifyWeatherConditions({
      temperatureC: 38,
      feelsLikeC: 40,
      humidityPct: 25,
      windSpeedKmh: 10,
      precipProbPct: 0,
      uvIndex: 10,
    }),
  };
  const uvWg = analyzeWeatherWardrobeNeeds({
    garments: wardrobe,
    outfit: screenshotOutfit,
    weatherContext: extremeUvWeather,
  });
  const uvState = resolveAuthoritativeOutfitPurchaseState({
    missingItems: mergeWeatherMissingItems([], uvWg),
    weatherGuidance: uvWg,
    weatherVerified: true,
    occasion: 'Casual',
  });
  assert.equal(uvState.purchaseStatus.status, 'required_missing');
  assert.equal(uvState.shouldRenderCta, true);
  assert.ok(uvState.authoritativeMissingItems.some((m) => /Sun Cap/i.test(m.label) && m.searchQuery));
});

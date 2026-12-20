import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatWeatherBannerSummary,
  getPublishedProfileLocationSnapshot,
  publishProfileDefaultLocation,
  requestBrowserOrRuntimeLocation,
  resetLocationSyncForTests,
  resolveCityFromWeatherResult,
  resolveWeatherLocationFlow,
} from '../src/utils/weatherLocation.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const vybeApiSource = readFileSync(
  resolve(__dirname, '../src/services/vybeApi.ts'),
  'utf8'
);
const outfitsScreenSource = readFileSync(
  resolve(__dirname, '../src/app/(tabs)/outfits.tsx'),
  'utf8'
);
const assistantComposerSource = readFileSync(
  resolve(__dirname, '../src/components/vybe/OutfitsAssistantComposer.tsx'),
  'utf8'
);
const profileScreenSource = readFileSync(
  resolve(__dirname, '../src/app/account-settings.tsx'),
  'utf8'
);
const outfitCardSource = readFileSync(
  resolve(__dirname, '../src/components/vybe/OutfitRecommendationCard.tsx'),
  'utf8'
);

test('1. Geolocation helper falls back gracefully when browser/runtime geolocation is unsupported or denied', async () => {
  const unsupported = await requestBrowserOrRuntimeLocation({ timeoutMs: 200 });
  assert.equal(unsupported.available, false);
  assert.equal(unsupported.source, 'none');

  const summary = formatWeatherBannerSummary({
    ok: true,
    source: 'open-meteo',
    attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
    location: { label: 'Bengaluru, Karnataka', latitude: 12.97, longitude: 77.59 },
    targetDay: 'today',
    temperatureC: 24.4,
    feelsLikeC: 26.2,
    humidityPct: 78,
    windSpeedKmh: 22,
    precipProbPct: 60,
    precipitationMm: 1.2,
    uvIndex: 7,
    conditionLabel: 'Slight rain',
    summaryText: 'Bengaluru, Karnataka: 24°C',
    tempBand: 'warm',
    inferredSeason: 'Monsoon',
    conditionTags: ['warm', 'rainy', 'windy', 'humid', 'high UV'],
  });

  assert.match(summary, /24°C \(feels 26°C\)/);
  assert.match(summary, /60% rain/);
  assert.match(summary, /22 km\/h wind/);
  assert.match(summary, /78% humidity/);
  assert.match(summary, /UV 7/);
  assert.equal(formatWeatherBannerSummary(null), '');
});

test('2. Weather API, AI Stylist & Voice Chat wiring, Profile fallback city, and OutfitRecommendationCard weather gap sections exist cleanly', () => {
  assert.match(vybeApiSource, /getCurrentWeather:/);
  assert.match(vybeApiSource, /\/api\/weather\/current/);
  assert.match(vybeApiSource, /recommendOutfits:[\s\S]*?weatherParams/);
  assert.match(vybeApiSource, /createConversation:[\s\S]*?location\?: string \| null/);
  assert.match(vybeApiSource, /sendConversationMessage:[\s\S]*?location\?: string \| null/);

  // Voice assistant passes askAssistantRef -> handleAskAssistant which sends active weather location payload
  assert.match(outfitsScreenSource, /refreshLiveWeather/);
  assert.match(outfitsScreenSource, /weatherLocationInput/);
  assert.match(outfitsScreenSource, /weatherPayload/);
  assert.match(outfitsScreenSource, /Open-Meteo\.com/);
  assert.match(assistantComposerSource, /What should I wear today\?/);
  assert.match(outfitsScreenSource, /askAssistantRef\.current\(transcript\)/);

  // Profile preserves Default Weather City fallback without new native packages
  assert.match(profileScreenSource, /defaultLocation/);
  assert.match(profileScreenSource, /DEFAULT WEATHER CITY \(FALLBACK\)/);

  // Outfit card displays owned wardrobe additions separately from missing essentials & optional gaps
  assert.match(outfitCardSource, /WEATHER LAYERS &amp; ACCESSORIES/);
  assert.match(outfitCardSource, /IN YOUR WARDROBE/);
  assert.match(outfitCardSource, /MISSING ESSENTIALS/);
  assert.match(outfitCardSource, /OPTIONAL ADDITIONS/);
});

const makeSampleWeather = (label, { city = null, reverseGeocoded = false, temp = 24 } = {}) => ({
  ok: true,
  source: 'open-meteo',
  attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
  location: {
    label,
    city,
    reverseGeocoded,
    latitude: 12.97,
    longitude: 77.59,
  },
  targetDay: 'today',
  temperatureC: temp,
  feelsLikeC: temp + 1,
  humidityPct: 68,
  windSpeedKmh: 12,
  precipProbPct: 10,
  precipitationMm: 0,
  uvIndex: 5,
  conditionLabel: 'Mainly clear',
  summaryText: `${label}: ${temp}°C`,
  tempBand: 'warm',
  inferredSeason: 'All-Season',
  conditionTags: ['warm'],
});

const INITIAL_FLOW_STATE = {
  activeLocation: '',
  savedDefaultLocation: '',
  coords: { lat: null, lon: null },
  manualCitySelected: false,
  permissionDenied: false,
  hasAttemptedStartupDetect: false,
};

test('3. First-time user with no saved city auto-detects once when permission granted, reverse geocodes, and saves defaultLocation', async () => {
  let geoCalls = 0;
  const savedUpdates = [];
  const fetchedQueries = [];

  const outcome = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: INITIAL_FLOW_STATE,
    detectGps: async () => {
      geoCalls += 1;
      return { available: true, lat: 12.9716, lon: 77.5946, source: 'gps', permissionState: 'granted' };
    },
    fetchWeather: async (params) => {
      fetchedQueries.push(params);
      return {
        available: true,
        weather: makeSampleWeather('Bengaluru, Karnataka', {
          city: 'Bengaluru',
          reverseGeocoded: true,
          temp: 25,
        }),
      };
    },
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });

  assert.equal(geoCalls, 1);
  assert.equal(outcome.permissionPrompted, true);
  assert.equal(outcome.weatherResolved, true);
  assert.equal(outcome.savedCityUpdated, true);
  assert.deepEqual(savedUpdates, ['Bengaluru, Karnataka']);
  assert.equal(outcome.nextState.savedDefaultLocation, 'Bengaluru, Karnataka');
  assert.equal(outcome.nextState.activeLocation, 'Bengaluru, Karnataka');
  assert.equal(fetchedQueries[0].lat, 12.9716);
  assert.equal(fetchedQueries[0].lon, 77.5946);
  assert.equal(outcome.statusNote, null);
});

test('4. Permission denied retains manual entry without repeat prompts, and reverse-geocode failure gives manual fallback without saving generic label', async () => {
  let geoCalls = 0;
  const savedUpdates = [];

  // Permission denied on first startup -> records denial and retains manual entry
  const deniedOutcome = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: INITIAL_FLOW_STATE,
    detectGps: async () => {
      geoCalls += 1;
      return {
        available: false,
        lat: null,
        lon: null,
        source: 'none',
        errorCode: 'permission_denied',
        permissionState: 'denied',
      };
    },
    fetchWeather: async () => ({ available: false, weather: null }),
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });

  assert.equal(geoCalls, 1);
  assert.equal(deniedOutcome.nextState.permissionDenied, true);
  assert.equal(deniedOutcome.nextState.hasAttemptedStartupDetect, true);
  assert.match(deniedOutcome.statusNote || '', /permission denied|manually/i);
  assert.equal(savedUpdates.length, 0);

  // Subsequent startup visit does NOT re-prompt for location permission
  const secondStartup = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: deniedOutcome.nextState,
    detectGps: async () => {
      geoCalls += 1;
      return { available: true, lat: 12.9, lon: 77.6, source: 'gps' };
    },
    fetchWeather: async () => ({ available: false, weather: null }),
  });
  assert.equal(geoCalls, 1);
  assert.equal(secondStartup.permissionPrompted, false);

  // Reverse geocoding failure -> weather works via coordinates, generic 'Current Location' is NOT persisted as defaultLocation
  assert.equal(resolveCityFromWeatherResult(makeSampleWeather('Current Location')), null);
  const reverseFailOutcome = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: INITIAL_FLOW_STATE,
    detectGps: async () => ({ available: true, lat: 12.97, lon: 77.59, source: 'gps' }),
    fetchWeather: async () => ({
      available: true,
      weather: makeSampleWeather('Current Location', { reverseGeocoded: false, temp: 27 }),
    }),
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });
  assert.equal(reverseFailOutcome.weatherResolved, true);
  assert.equal(reverseFailOutcome.savedCityUpdated, false);
  assert.equal(savedUpdates.length, 0);
  assert.match(reverseFailOutcome.statusNote || '', /could not identify the city|enter a city/i);
});

test('5. Subsequent reopen with previously saved city reuses defaultLocation without prompting or calling GPS', async () => {
  let geoCalls = 0;
  const weatherQueries = [];

  const reopenOutcome = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: {
      ...INITIAL_FLOW_STATE,
      savedDefaultLocation: 'Bengaluru, Karnataka',
    },
    detectGps: async () => {
      geoCalls += 1;
      return { available: true, lat: 19.07, lon: 72.87, source: 'gps' };
    },
    fetchWeather: async (params) => {
      weatherQueries.push(params);
      return {
        available: true,
        weather: makeSampleWeather('Bengaluru, Karnataka', { temp: 23 }),
      };
    },
  });

  assert.equal(geoCalls, 0);
  assert.equal(reopenOutcome.permissionPrompted, false);
  assert.equal(reopenOutcome.weatherResolved, true);
  assert.equal(reopenOutcome.nextState.activeLocation, 'Bengaluru, Karnataka');
  assert.deepEqual(weatherQueries, [{ lat: null, lon: null, location: 'Bengaluru, Karnataka' }]);
});

test('6. Manually selected city remains unchanged across focus reloads and declined GPS overwrite confirmation', async () => {
  let geoCalls = 0;
  const savedUpdates = [];

  // User manually checks Mumbai (when Pune was already saved) -> keeps Mumbai as active manual override
  const manualOutcome = await resolveWeatherLocationFlow({
    mode: 'manual',
    manualCity: 'Mumbai',
    state: {
      ...INITIAL_FLOW_STATE,
      savedDefaultLocation: 'Pune, Maharashtra',
      activeLocation: 'Pune, Maharashtra',
    },
    fetchWeather: async () => ({
      available: true,
      weather: makeSampleWeather('Mumbai, Maharashtra', { temp: 31 }),
    }),
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });
  assert.equal(manualOutcome.nextState.manualCitySelected, true);
  assert.equal(manualOutcome.nextState.activeLocation, 'Mumbai, Maharashtra');
  assert.equal(savedUpdates.length, 0);

  // Subsequent startup/focus never overwrites manual choice with GPS
  const focusOutcome = await resolveWeatherLocationFlow({
    mode: 'startup',
    state: manualOutcome.nextState,
    detectGps: async () => {
      geoCalls += 1;
      return { available: true, lat: 18.52, lon: 73.85, source: 'gps' };
    },
    fetchWeather: async (params) => ({
      available: true,
      weather: makeSampleWeather(params.location || 'Mumbai, Maharashtra', { temp: 31 }),
    }),
  });
  assert.equal(geoCalls, 0);
  assert.equal(focusOutcome.nextState.activeLocation, 'Mumbai, Maharashtra');

  // Explicit Detect GPS redetection prompts consent before overwriting manual city; declining leaves manual city intact
  let confirmCalls = 0;
  const declinedRedetect = await resolveWeatherLocationFlow({
    mode: 'redetect',
    state: focusOutcome.nextState,
    detectGps: async () => ({ available: true, lat: 18.52, lon: 73.85, source: 'gps' }),
    fetchWeather: async ({ location }) => ({
      available: true,
      weather: makeSampleWeather(location || 'Pune, Maharashtra', { city: 'Pune', reverseGeocoded: true }),
    }),
    confirmOverwrite: async (curr, detected) => {
      confirmCalls += 1;
      assert.equal(curr, 'Mumbai, Maharashtra');
      assert.equal(detected, 'Pune, Maharashtra');
      return false;
    },
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });
  assert.equal(confirmCalls, 1);
  assert.equal(declinedRedetect.savedCityUpdated, false);
  assert.equal(declinedRedetect.nextState.activeLocation, 'Mumbai, Maharashtra');
  assert.equal(savedUpdates.length, 0);
});

test('7. Location refresh updates saved city when consented, falls back to saved city on GPS outage, and Voice Assistant & Profile wiring stay synced', async () => {
  resetLocationSyncForTests();
  const savedUpdates = [];

  // Consented redetect updates savedDefaultLocation & activeLocation
  const updatedOutcome = await resolveWeatherLocationFlow({
    mode: 'redetect',
    state: {
      ...INITIAL_FLOW_STATE,
      savedDefaultLocation: 'Bengaluru, Karnataka',
      activeLocation: 'Bengaluru, Karnataka',
    },
    detectGps: async () => ({ available: true, lat: 18.5204, lon: 73.8567, source: 'gps' }),
    fetchWeather: async () => ({
      available: true,
      weather: makeSampleWeather('Pune, Maharashtra', { city: 'Pune', reverseGeocoded: true, temp: 26 }),
    }),
    saveDefaultLocation: async (city) => {
      savedUpdates.push(city);
    },
  });
  assert.equal(updatedOutcome.savedCityUpdated, true);
  assert.deepEqual(savedUpdates, ['Pune, Maharashtra']);
  assert.equal(updatedOutcome.nextState.savedDefaultLocation, 'Pune, Maharashtra');
  assert.equal(updatedOutcome.nextState.activeLocation, 'Pune, Maharashtra');

  // When GPS is unavailable on redetect, keeps saved city cleanly
  const gpsOutageOutcome = await resolveWeatherLocationFlow({
    mode: 'redetect',
    state: updatedOutcome.nextState,
    detectGps: async () => ({
      available: false,
      lat: null,
      lon: null,
      source: 'none',
      errorCode: 'unavailable',
    }),
    fetchWeather: async (params) => ({
      available: true,
      weather: makeSampleWeather(params.location || 'Pune, Maharashtra'),
    }),
  });
  assert.equal(gpsOutageOutcome.usedFallbackToSavedCity, true);
  assert.equal(gpsOutageOutcome.weatherResolved, true);
  assert.match(gpsOutageOutcome.statusNote || '', /Using Pune, Maharashtra/i);

  // Profile->Outfits lightweight location sync avoids unnecessary getProfile() calls
  publishProfileDefaultLocation('Hyderabad, Telangana');
  assert.deepEqual(getPublishedProfileLocationSnapshot(), {
    version: 1,
    defaultLocation: 'Hyderabad, Telangana',
  });

  // Frontend screen wiring confirms Voice Assistant, Startup mode, Detect GPS, and Profile Detect City
  assert.match(outfitsScreenSource, /resolveWeatherLocationFlow/);
  assert.match(outfitsScreenSource, /refreshLiveWeather\(\{\s*locationMode:\s*'startup'\s*\}\)/);
  assert.match(outfitsScreenSource, /locationMode:\s*'redetect'/);
  assert.match(outfitsScreenSource, /weatherLocationFlowRef\.current\.savedDefaultLocation/);
  assert.match(profileScreenSource, /Detect Current City/);
  assert.match(profileScreenSource, /publishProfileDefaultLocation/);
});

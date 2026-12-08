/**
 * VYBE Live Weather Service (Open-Meteo)
 *
 * Uses Open-Meteo Forecast and Geocoding APIs (free for non-commercial academic use;
 * attribution: "Weather data by Open-Meteo.com (CC BY 4.0)").
 * Fails gracefully with structured fallback metadata when location or network is unavailable.
 */

export const WEATHER_ATTRIBUTION = 'Weather data by Open-Meteo.com (CC BY 4.0)';
export const DEFAULT_WEATHER_TIMEOUT_MS = 6000;
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

const weatherCache = new Map();
const reverseGeocodeCache = new Map();
let testWeatherClient = null;

export const setWeatherFetchClientForTests = (client) => {
  testWeatherClient = client || null;
};

export const resetWeatherFetchClientForTests = () => {
  testWeatherClient = null;
};

export const clearWeatherCacheForTests = () => {
  weatherCache.clear();
  reverseGeocodeCache.clear();
};

const WMO_WEATHER_LABELS = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Heavy showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with hail',
  99: 'Severe thunderstorm',
};

const TIME_OF_DAY_DEFAULT_HOUR = {
  morning: 9,
  afternoon: 14,
  evening: 19,
  night: 21,
};

export const parseValidCoordinate = (val, min, max) => {
  if (val === undefined || val === null || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
};

export const parseDepartureHour = (rawHour, timeOfDay = null) => {
  if (rawHour !== undefined && rawHour !== null && rawHour !== '') {
    if (typeof rawHour === 'number' && Number.isFinite(rawHour)) {
      return Math.min(23, Math.max(0, Math.floor(rawHour)));
    }
    const str = String(rawHour).trim();
    const match = /^(\d{1,2})(?::\d{2})?(?:\s*(am|pm))?$/i.exec(str);
    if (match) {
      let hr = Number(match[1]);
      const meridiem = match[2]?.toLowerCase();
      if (meridiem === 'pm' && hr < 12) hr += 12;
      if (meridiem === 'am' && hr === 12) hr = 0;
      if (Number.isFinite(hr) && hr >= 0 && hr <= 23) return hr;
    }
  }
  const cleanTod = typeof timeOfDay === 'string' ? timeOfDay.trim().toLowerCase() : '';
  return TIME_OF_DAY_DEFAULT_HOUR[cleanTod] ?? null;
};

export const describeWmoWeatherCode = (code) => {
  const numeric = Number(code);
  return WMO_WEATHER_LABELS[numeric] || 'Mixed conditions';
};

export const isRainyWeatherCode = (code) => {
  const numeric = Number(code);
  return (
    (numeric >= 51 && numeric <= 67) ||
    (numeric >= 80 && numeric <= 82) ||
    (numeric >= 95 && numeric <= 99)
  );
};

export const classifyWeatherConditions = ({
  temperatureC,
  feelsLikeC,
  humidityPct = null,
  windSpeedKmh = null,
  precipProbPct = null,
  precipitationMm = null,
  uvIndex = null,
  weatherCode = null,
}) => {
  const effectiveTemp =
    typeof feelsLikeC === 'number' && Number.isFinite(feelsLikeC)
      ? feelsLikeC
      : Number(temperatureC);

  const isVeryCold = Number.isFinite(effectiveTemp) && effectiveTemp <= 8;
  const isCold = Number.isFinite(effectiveTemp) && effectiveTemp > 8 && effectiveTemp <= 16;
  const isCool = Number.isFinite(effectiveTemp) && effectiveTemp > 16 && effectiveTemp <= 21;
  const isWarm = Number.isFinite(effectiveTemp) && effectiveTemp > 21 && effectiveTemp <= 28;
  const isHot = Number.isFinite(effectiveTemp) && effectiveTemp > 28;

  const isHumid =
    typeof humidityPct === 'number' &&
    humidityPct >= 70 &&
    (!Number.isFinite(effectiveTemp) || effectiveTemp >= 23);
  const isWindy = typeof windSpeedKmh === 'number' && windSpeedKmh >= 22;
  const isRainy =
    (typeof precipProbPct === 'number' && precipProbPct >= 45) ||
    (typeof precipitationMm === 'number' && precipitationMm >= 0.3) ||
    isRainyWeatherCode(weatherCode);
  const isHighUv = typeof uvIndex === 'number' && uvIndex >= 6;

  let tempBand = 'warm';
  if (isVeryCold) tempBand = 'very_cold';
  else if (isCold) tempBand = 'cold';
  else if (isCool) tempBand = 'cool';
  else if (isHot) tempBand = 'hot';

  let inferredSeason = 'All-Season';
  if (isVeryCold || isCold) inferredSeason = 'Winter';
  else if (isRainy) inferredSeason = 'Monsoon';
  else if (isHot || (isWarm && isHighUv)) inferredSeason = 'Summer';

  const conditionTags = [];
  if (isVeryCold) conditionTags.push('very cold');
  else if (isCold) conditionTags.push('cold');
  else if (isCool) conditionTags.push('cool');
  else if (isWarm) conditionTags.push('warm');
  else if (isHot) conditionTags.push('hot');

  if (isRainy) conditionTags.push('rainy');
  if (isWindy) conditionTags.push('windy');
  if (isHumid) conditionTags.push('humid');
  if (isHighUv) conditionTags.push('high UV');

  return {
    tempBand,
    inferredSeason,
    conditionTags,
    flags: {
      isVeryCold,
      isCold,
      isCool,
      isWarm,
      isHot,
      isHumid,
      isWindy,
      isRainy,
      isHighUv,
    },
  };
};

const fetchJsonWithTimeout = async (url, { timeoutMs = DEFAULT_WEATHER_TIMEOUT_MS, fetchFn = null } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const activeFetch = fetchFn || globalThis.fetch;

  try {
    const response = await activeFetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response || !response.ok) {
      const err = new Error(`Weather upstream HTTP ${response?.status || 'error'}`);
      err.code = 'WEATHER_UPSTREAM_ERROR';
      err.status = response?.status || 502;
      throw err;
    }
    return await response.json();
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      const timeoutErr = new Error('Live weather lookup timed out.');
      timeoutErr.code = 'WEATHER_TIMEOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

export const geocodeLocationName = async (locationName, options = {}) => {
  const cleanName = String(locationName || '').trim();
  if (!cleanName) return null;

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    cleanName
  )}&count=1&language=en&format=json`;
  const payload = await fetchJsonWithTimeout(url, options);
  const first = Array.isArray(payload?.results) ? payload.results[0] : null;
  if (!first || !Number.isFinite(Number(first.latitude)) || !Number.isFinite(Number(first.longitude))) {
    return null;
  }

  const labelParts = [first.name, first.admin1, first.country].filter(Boolean);
  return {
    latitude: Number(first.latitude),
    longitude: Number(first.longitude),
    label: labelParts.slice(0, 2).join(', ') || cleanName,
  };
};

const formatReverseGeocodedLabel = (cityRaw, regionRaw, countryRaw) => {
  const parts = [];
  for (const candidate of [cityRaw, regionRaw, countryRaw]) {
    const clean = typeof candidate === 'string' ? candidate.trim() : '';
    if (!clean) continue;
    if (!parts.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      parts.push(clean);
    }
  }
  return parts.slice(0, 2).join(', ');
};

/**
 * Resolves device coordinates (latitude, longitude) to a human-readable city label
 * using keyless public reverse geocoding (BigDataCloud primary, Nominatim fallback).
 * Fails softly returning null so weather lookups never fail when reverse geocoding is down.
 */
export const reverseGeocodeCoordinates = async (
  latitude,
  longitude,
  { timeoutMs = 3500, fetchFn = null } = {}
) => {
  const lat = parseValidCoordinate(latitude, -90, 90);
  const lon = parseValidCoordinate(longitude, -180, 180);
  if (lat === null || lon === null) return null;

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = reverseGeocodeCache.get(cacheKey);
  const now = Date.now();
  if (!fetchFn && cached && now - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return cached.value;
  }

  // Primary: BigDataCloud client reverse geocode (keyless, fast city/locality lookup)
  try {
    const bdcUrl =
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}` +
      `&longitude=${lon}&localityLanguage=en`;
    const payload = await fetchJsonWithTimeout(bdcUrl, { timeoutMs, fetchFn });
    const city =
      payload?.city ||
      payload?.locality ||
      payload?.localityInfo?.administrative?.[2]?.name ||
      null;
    const region = payload?.principalSubdivision || null;
    const country = payload?.countryName || null;
    const label = formatReverseGeocodedLabel(city, region, country);
    if (label) {
      const result = {
        label,
        city: typeof city === 'string' && city.trim() ? city.trim() : label.split(',')[0].trim(),
        region: typeof region === 'string' && region.trim() ? region.trim() : null,
        latitude: lat,
        longitude: lon,
      };
      if (!fetchFn) {
        reverseGeocodeCache.set(cacheKey, { fetchedAt: now, value: result });
      }
      return result;
    }
  } catch {
    // Fall through cleanly to Nominatim backup
  }

  // Secondary fallback: OpenStreetMap Nominatim reverse endpoint
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const activeFetch = fetchFn || globalThis.fetch;
    try {
      const nomUrl =
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`;
      const response = await activeFetch(nomUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'VYBE-AI-Wardrobe/1.0 (academic-stylist)',
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
      if (response && response.ok) {
        const nom = await response.json();
        const addr = nom?.address || {};
        const city =
          addr.city || addr.town || addr.village || addr.state_district || addr.county || null;
        const region = addr.state || null;
        const country = addr.country || null;
        const label = formatReverseGeocodedLabel(city, region, country);
        if (label) {
          const result = {
            label,
            city: typeof city === 'string' && city.trim() ? city.trim() : label.split(',')[0].trim(),
            region: typeof region === 'string' && region.trim() ? region.trim() : null,
            latitude: lat,
            longitude: lon,
          };
          if (!fetchFn) {
            reverseGeocodeCache.set(cacheKey, { fetchedAt: now, value: result });
          }
          return result;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Graceful null fallback when both providers are unreachable
  }

  return null;
};

const extractHourlyPoint = (hourly, index) => {
  if (!hourly || index < 0 || !Array.isArray(hourly.time) || index >= hourly.time.length) {
    return null;
  }
  return {
    time: hourly.time[index],
    temperatureC:
      typeof hourly.temperature_2m?.[index] === 'number'
        ? Number(hourly.temperature_2m[index].toFixed(1))
        : null,
    feelsLikeC:
      typeof hourly.apparent_temperature?.[index] === 'number'
        ? Number(hourly.apparent_temperature[index].toFixed(1))
        : null,
    humidityPct:
      typeof hourly.relative_humidity_2m?.[index] === 'number'
        ? Math.round(hourly.relative_humidity_2m[index])
        : null,
    precipProbPct:
      typeof hourly.precipitation_probability?.[index] === 'number'
        ? Math.round(hourly.precipitation_probability[index])
        : null,
    precipitationMm:
      typeof hourly.precipitation?.[index] === 'number'
        ? Number(hourly.precipitation[index].toFixed(2))
        : null,
    windSpeedKmh:
      typeof hourly.wind_speed_10m?.[index] === 'number'
        ? Math.round(hourly.wind_speed_10m[index])
        : null,
    uvIndex:
      typeof hourly.uv_index?.[index] === 'number'
        ? Number(hourly.uv_index[index].toFixed(1))
        : null,
    weatherCode:
      typeof hourly.weather_code?.[index] === 'number'
        ? Math.round(hourly.weather_code[index])
        : null,
  };
};

const selectForecastWindow = (forecastJson, { targetDay = 'today', departureHour = null } = {}) => {
  const hourly = forecastJson?.hourly || null;
  const current = forecastJson?.current || null;
  const times = Array.isArray(hourly?.time) ? hourly.time : [];

  const distinctDates = [];
  for (const ts of times) {
    const dayStr = String(ts || '').slice(0, 10);
    if (dayStr && !distinctDates.includes(dayStr)) {
      distinctDates.push(dayStr);
    }
  }

  const targetDateStr =
    targetDay === 'tomorrow' && distinctDates.length > 1
      ? distinctDates[1]
      : distinctDates[0] || String(current?.time || '').slice(0, 10);

  const dayIndices = times
    .map((ts, idx) => ({ ts: String(ts || ''), idx }))
    .filter(({ ts }) => !targetDateStr || ts.startsWith(targetDateStr));

  let activePoint = null;
  if (targetDay === 'tomorrow' || departureHour !== null) {
    const desiredHour = departureHour ?? 10;
    let bestMatch = null;
    let bestDiff = Infinity;
    for (const entry of dayIndices) {
      const hr = Number(entry.ts.slice(11, 13));
      if (!Number.isFinite(hr)) continue;
      const diff = Math.abs(hr - desiredHour);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestMatch = entry.idx;
      }
    }
    if (bestMatch !== null) {
      activePoint = extractHourlyPoint(hourly, bestMatch);
    }
  }

  if (!activePoint && current && typeof current.temperature_2m === 'number') {
    const currentIdx = times.findIndex(
      (t) => String(t).slice(0, 13) === String(current.time || '').slice(0, 13)
    );
    const matchingHourly = currentIdx >= 0 ? extractHourlyPoint(hourly, currentIdx) : null;
    activePoint = {
      time: current.time || matchingHourly?.time || null,
      temperatureC: Number(current.temperature_2m.toFixed(1)),
      feelsLikeC:
        typeof current.apparent_temperature === 'number'
          ? Number(current.apparent_temperature.toFixed(1))
          : matchingHourly?.feelsLikeC ?? Number(current.temperature_2m.toFixed(1)),
      humidityPct:
        typeof current.relative_humidity_2m === 'number'
          ? Math.round(current.relative_humidity_2m)
          : matchingHourly?.humidityPct ?? null,
      precipProbPct:
        typeof current.precipitation_probability === 'number'
          ? Math.round(current.precipitation_probability)
          : matchingHourly?.precipProbPct ?? null,
      precipitationMm:
        typeof current.precipitation === 'number'
          ? Number(current.precipitation.toFixed(2))
          : matchingHourly?.precipitationMm ?? null,
      windSpeedKmh:
        typeof current.wind_speed_10m === 'number'
          ? Math.round(current.wind_speed_10m)
          : matchingHourly?.windSpeedKmh ?? null,
      uvIndex:
        typeof current.uv_index === 'number'
          ? Number(current.uv_index.toFixed(1))
          : matchingHourly?.uvIndex ?? null,
      weatherCode:
        typeof current.weather_code === 'number'
          ? Math.round(current.weather_code)
          : matchingHourly?.weatherCode ?? null,
    };
  }

  if (!activePoint && dayIndices.length > 0) {
    activePoint = extractHourlyPoint(hourly, dayIndices[0].idx);
  }

  const pickPeriodPoint = (label, targetHr) => {
    let bestIdx = null;
    let bestDiff = Infinity;
    for (const entry of dayIndices) {
      const hr = Number(entry.ts.slice(11, 13));
      if (!Number.isFinite(hr)) continue;
      const diff = Math.abs(hr - targetHr);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = entry.idx;
      }
    }
    const pt = bestIdx !== null ? extractHourlyPoint(hourly, bestIdx) : null;
    if (!pt) return null;
    const classified = classifyWeatherConditions(pt);
    return {
      period: label,
      hourLabel: pt.time ? pt.time.slice(11, 16) : `${String(targetHr).padStart(2, '0')}:00`,
      ...pt,
      tempBand: classified.tempBand,
      conditionLabel: describeWmoWeatherCode(pt.weatherCode),
      flags: classified.flags,
    };
  };

  const hourlySummary = [
    pickPeriodPoint('Morning', 9),
    pickPeriodPoint('Afternoon', 14),
    pickPeriodPoint('Evening', 19),
  ].filter(Boolean);

  return {
    activePoint,
    hourlySummary,
    targetDateStr,
  };
};

export const normalizeOpenMeteoForecast = (
  forecastJson,
  {
    locationLabel = 'Current Location',
    locationCity = null,
    reverseGeocoded = false,
    latitude = null,
    longitude = null,
    targetDay = 'today',
    departureHour = null,
    timeOfDay = null,
  } = {}
) => {
  const { activePoint, hourlySummary, targetDateStr } = selectForecastWindow(forecastJson, {
    targetDay,
    departureHour: parseDepartureHour(departureHour, timeOfDay),
  });

  if (!activePoint || typeof activePoint.temperatureC !== 'number') {
    return null;
  }

  const classified = classifyWeatherConditions(activePoint);
  const conditionLabel = describeWmoWeatherCode(activePoint.weatherCode);
  const summaryParts = [
    `${locationLabel}: ${Math.round(activePoint.temperatureC)}°C (feels like ${Math.round(
      activePoint.feelsLikeC ?? activePoint.temperatureC
    )}°C), ${conditionLabel.toLowerCase()}`,
  ];
  if (typeof activePoint.precipProbPct === 'number' && activePoint.precipProbPct >= 20) {
    summaryParts.push(`${activePoint.precipProbPct}% rain chance`);
  }
  if (typeof activePoint.windSpeedKmh === 'number' && activePoint.windSpeedKmh >= 15) {
    summaryParts.push(`${activePoint.windSpeedKmh} km/h wind`);
  }

  return {
    ok: true,
    source: 'open-meteo',
    attribution: WEATHER_ATTRIBUTION,
    location: {
      label: locationLabel,
      city: locationCity,
      reverseGeocoded: Boolean(reverseGeocoded),
      latitude,
      longitude,
    },
    targetDay,
    targetDate: targetDateStr || null,
    departureHour: parseDepartureHour(departureHour, timeOfDay),
    time: activePoint.time || null,
    temperatureC: activePoint.temperatureC,
    feelsLikeC: activePoint.feelsLikeC ?? activePoint.temperatureC,
    humidityPct: activePoint.humidityPct,
    windSpeedKmh: activePoint.windSpeedKmh,
    precipProbPct: activePoint.precipProbPct,
    precipitationMm: activePoint.precipitationMm,
    uvIndex: activePoint.uvIndex,
    weatherCode: activePoint.weatherCode,
    conditionLabel,
    summaryText: summaryParts.join(', '),
    tempBand: classified.tempBand,
    inferredSeason: classified.inferredSeason,
    conditionTags: classified.conditionTags,
    flags: classified.flags,
    hourlySummary,
  };
};

/**
 * Fetches live current weather + 48h hourly forecast from Open-Meteo for either
 * device coordinates or a manual location string. Never throws on missing input or API outages.
 */
export const fetchWeatherContext = async ({
  latitude = null,
  longitude = null,
  locationName = null,
  targetDay = 'today',
  departureHour = null,
  timeOfDay = null,
  timeoutMs = DEFAULT_WEATHER_TIMEOUT_MS,
  clientOverride = null,
} = {}) => {
  const fetchFn = clientOverride || testWeatherClient || null;

  try {
    let resolvedLat = parseValidCoordinate(latitude, -90, 90);
    let resolvedLon = parseValidCoordinate(longitude, -180, 180);
    let resolvedLabel =
      typeof locationName === 'string' && locationName.trim()
        ? locationName.trim()
        : 'Current Location';
    let resolvedCity =
      typeof locationName === 'string' && locationName.trim()
        ? locationName.split(',')[0].trim()
        : null;
    let reverseGeocoded = false;

    if (resolvedLat === null || resolvedLon === null) {
      if (!locationName || !String(locationName).trim()) {
        return {
          ok: false,
          code: 'LOCATION_UNAVAILABLE',
          message:
            'Location permission or a city name is needed for live weather. Using your wardrobe preferences instead.',
          attribution: WEATHER_ATTRIBUTION,
        };
      }

      const geo = await geocodeLocationName(locationName, { timeoutMs, fetchFn });
      if (!geo) {
        return {
          ok: false,
          code: 'LOCATION_NOT_FOUND',
          message: `Could not find weather coordinates for "${String(locationName).trim()}". Showing wardrobe-based styling instead.`,
          attribution: WEATHER_ATTRIBUTION,
        };
      }
      resolvedLat = geo.latitude;
      resolvedLon = geo.longitude;
      resolvedLabel = geo.label;
      resolvedCity = geo.label.split(',')[0].trim();
    } else if (!locationName || !String(locationName).trim()) {
      const reverseGeo = await reverseGeocodeCoordinates(resolvedLat, resolvedLon, {
        timeoutMs: Math.min(timeoutMs, 3500),
        fetchFn,
      });
      if (reverseGeo?.label) {
        resolvedLabel = reverseGeo.label;
        resolvedCity = reverseGeo.city || reverseGeo.label.split(',')[0].trim();
        reverseGeocoded = true;
      }
    }

    const cacheKey = `${resolvedLat.toFixed(2)},${resolvedLon.toFixed(2)}`;
    const now = Date.now();
    let forecastJson = null;

    const cached = weatherCache.get(cacheKey);
    if (!fetchFn && cached && now - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
      forecastJson = cached.data;
    } else {
      const forecastUrl =
        `https://api.open-meteo.com/v1/forecast?latitude=${resolvedLat}&longitude=${resolvedLon}` +
        '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,uv_index,weather_code' +
        '&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,wind_speed_10m,uv_index,weather_code' +
        '&forecast_days=2&timezone=auto';
      forecastJson = await fetchJsonWithTimeout(forecastUrl, { timeoutMs, fetchFn });
      if (!fetchFn && forecastJson && forecastJson.hourly) {
        weatherCache.set(cacheKey, { fetchedAt: now, data: forecastJson });
      }
    }

    const normalized = normalizeOpenMeteoForecast(forecastJson, {
      locationLabel: resolvedLabel,
      locationCity: resolvedCity,
      reverseGeocoded,
      latitude: resolvedLat,
      longitude: resolvedLon,
      targetDay: targetDay === 'tomorrow' ? 'tomorrow' : 'today',
      departureHour,
      timeOfDay,
    });

    if (!normalized) {
      return {
        ok: false,
        code: 'WEATHER_INVALID_RESPONSE',
        message: 'Live weather forecast was unavailable. Showing wardrobe-based recommendations instead.',
        attribution: WEATHER_ATTRIBUTION,
      };
    }

    return normalized;
  } catch (err) {
    return {
      ok: false,
      code: err?.code === 'WEATHER_TIMEOUT' ? 'WEATHER_TIMEOUT' : 'WEATHER_UNAVAILABLE',
      message:
        err?.code === 'WEATHER_TIMEOUT'
          ? 'Weather service timed out. Showing wardrobe-based recommendations instead.'
          : 'Live weather could not be reached right now. Showing wardrobe-based recommendations instead.',
      attribution: WEATHER_ATTRIBUTION,
    };
  }
};

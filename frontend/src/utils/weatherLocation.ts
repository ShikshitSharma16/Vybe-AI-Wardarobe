import type { WeatherContextSummary } from '../types/vybe';

export type LocationPermissionState =
  | 'granted'
  | 'denied'
  | 'prompt'
  | 'unknown';

export interface DeviceLocationResult {
  available: boolean;
  lat: number | null;
  lon: number | null;
  source: 'gps' | 'manual' | 'none';
  errorCode?: 'permission_denied' | 'timeout' | 'unsupported' | 'unavailable';
  permissionState?: LocationPermissionState;
}

export interface WeatherLookupApiResult {
  available: boolean;
  weather: WeatherContextSummary | null;
  fallbackCode?: string;
  message?: string;
}

export interface WeatherLocationFlowState {
  activeLocation: string;
  savedDefaultLocation: string;
  coords: { lat: number | null; lon: number | null };
  manualCitySelected: boolean;
  permissionDenied: boolean;
  hasAttemptedStartupDetect: boolean;
}

export interface WeatherLocationFlowOutcome {
  nextState: WeatherLocationFlowState;
  weather: WeatherContextSummary | null;
  weatherResolved: boolean;
  statusNote: string | null;
  savedCityUpdated: boolean;
  permissionPrompted: boolean;
  usedFallbackToSavedCity: boolean;
}

let publishedProfileLocationVersion = 0;
let publishedProfileDefaultLocation = '';

/**
 * Lightweight in-memory sync between Profile and Outfits tabs so changes to
 * Default Weather City are reflected immediately without extra GET /api/profile calls.
 */
export const publishProfileDefaultLocation = (city: string): void => {
  publishedProfileDefaultLocation = String(city || '').trim();
  publishedProfileLocationVersion += 1;
};

export const getPublishedProfileLocationSnapshot = (): {
  version: number;
  defaultLocation: string;
} => ({
  version: publishedProfileLocationVersion,
  defaultLocation: publishedProfileDefaultLocation,
});

export const resetLocationSyncForTests = (): void => {
  publishedProfileLocationVersion = 0;
  publishedProfileDefaultLocation = '';
};

export const getLocationPermissionStatus =
  async (): Promise<LocationPermissionState> => {
    try {
      const permissions =
        typeof globalThis !== 'undefined' &&
        'navigator' in globalThis &&
        (globalThis.navigator as { permissions?: { query?: Function } })
          ?.permissions;
      if (!permissions || typeof permissions.query !== 'function') {
        return 'unknown';
      }
      const status = await permissions.query({ name: 'geolocation' });
      const state = status?.state;
      if (state === 'granted' || state === 'denied' || state === 'prompt') {
        return state;
      }
      return 'unknown';
    } catch {
      return 'unknown';
    }
  };

/**
 * Attempts single-shot foreground device geolocation via navigator.geolocation when supported
 * without introducing native dependencies or background location tracking.
 */
export const requestBrowserOrRuntimeLocation = async ({
  timeoutMs = 5000,
  skipIfPermissionDenied = false,
}: {
  timeoutMs?: number;
  skipIfPermissionDenied?: boolean;
} = {}): Promise<DeviceLocationResult> => {
  const geo =
    typeof globalThis !== 'undefined' &&
    'navigator' in globalThis &&
    globalThis.navigator?.geolocation
      ? globalThis.navigator.geolocation
      : null;

  if (!geo || typeof geo.getCurrentPosition !== 'function') {
    return {
      available: false,
      lat: null,
      lon: null,
      source: 'none',
      errorCode: 'unsupported',
      permissionState: 'unknown',
    };
  }

  const permissionState = await getLocationPermissionStatus();
  if (skipIfPermissionDenied && permissionState === 'denied') {
    return {
      available: false,
      lat: null,
      lon: null,
      source: 'none',
      errorCode: 'permission_denied',
      permissionState: 'denied',
    };
  }

  return new Promise((resolve) => {
    geo.getCurrentPosition(
      (pos) => {
        const lat = Number(pos?.coords?.latitude);
        const lon = Number(pos?.coords?.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          resolve({
            available: true,
            lat,
            lon,
            source: 'gps',
            permissionState:
              permissionState === 'unknown' ? 'granted' : permissionState,
          });
        } else {
          resolve({
            available: false,
            lat: null,
            lon: null,
            source: 'none',
            errorCode: 'unavailable',
            permissionState,
          });
        }
      },
      (err) => {
        const code =
          err?.code === 1
            ? 'permission_denied'
            : err?.code === 3
              ? 'timeout'
              : 'unavailable';
        resolve({
          available: false,
          lat: null,
          lon: null,
          source: 'none',
          errorCode: code,
          permissionState: code === 'permission_denied' ? 'denied' : permissionState,
        });
      },
      {
        enableHighAccuracy: false,
        timeout: timeoutMs,
        maximumAge: 5 * 60 * 1000,
      }
    );
  });
};

export const resolveCityFromWeatherResult = (
  weather: WeatherContextSummary | null | undefined
): string | null => {
  const rawLabel =
    typeof weather?.location?.label === 'string'
      ? weather.location.label.trim()
      : '';
  if (!rawLabel || /^current location$/i.test(rawLabel)) {
    const rawCity =
      typeof weather?.location?.city === 'string'
        ? weather.location.city.trim()
        : '';
    return rawCity && !/^current location$/i.test(rawCity) ? rawCity : null;
  }
  return rawLabel;
};

export const shouldAutoDetectOnStartup = (
  state: Pick<
    WeatherLocationFlowState,
    | 'savedDefaultLocation'
    | 'activeLocation'
    | 'manualCitySelected'
    | 'permissionDenied'
    | 'hasAttemptedStartupDetect'
  >
): boolean => {
  if (state.hasAttemptedStartupDetect) return false;
  if (state.permissionDenied) return false;
  if (state.manualCitySelected) return false;
  if (state.savedDefaultLocation.trim()) return false;
  if (state.activeLocation.trim()) return false;
  return true;
};

/**
 * Coordinates automatic startup city detection, saved default city reuse,
 * manual city selection, and explicit GPS redetection while avoiding repeated
 * permission prompts, unnecessary profile API calls, and silent manual overwrites.
 */
export const resolveWeatherLocationFlow = async ({
  mode,
  state,
  manualCity,
  detectGps = () =>
    requestBrowserOrRuntimeLocation({ skipIfPermissionDenied: mode === 'startup' }),
  fetchWeather,
  saveDefaultLocation,
  confirmOverwrite,
}: {
  mode: 'startup' | 'refresh' | 'redetect' | 'manual';
  state: WeatherLocationFlowState;
  manualCity?: string;
  detectGps?: () => Promise<DeviceLocationResult>;
  fetchWeather: (params: {
    lat?: number | null;
    lon?: number | null;
    location?: string | null;
  }) => Promise<WeatherLookupApiResult>;
  saveDefaultLocation?: (city: string) => Promise<void>;
  confirmOverwrite?: (currentCity: string, detectedCity: string) => Promise<boolean>;
}): Promise<WeatherLocationFlowOutcome> => {
  let nextState: WeatherLocationFlowState = {
    ...state,
    coords: { ...state.coords },
  };
  let savedCityUpdated = false;

  // 1. Explicit manual city entry (Check City)
  if (mode === 'manual') {
    const cleanManual = String(manualCity ?? nextState.activeLocation ?? '').trim();
    nextState.coords = { lat: null, lon: null };
    nextState.activeLocation = cleanManual;
    nextState.manualCitySelected = Boolean(cleanManual);

    if (!cleanManual) {
      return {
        nextState,
        weather: null,
        weatherResolved: false,
        statusNote: 'Enter a city name or tap Detect GPS to load local weather.',
        savedCityUpdated: false,
        permissionPrompted: false,
        usedFallbackToSavedCity: false,
      };
    }

    const res = await fetchWeather({ lat: null, lon: null, location: cleanManual });
    if (res.available && res.weather) {
      const resolvedManual = resolveCityFromWeatherResult(res.weather) || cleanManual;
      nextState.activeLocation = resolvedManual;
      // Persist first-time manual fallback city cleanly so permission-denied users don't re-type it
      if (!nextState.savedDefaultLocation.trim() && saveDefaultLocation) {
        await saveDefaultLocation(resolvedManual).catch(() => {});
        nextState.savedDefaultLocation = resolvedManual;
        savedCityUpdated = true;
      }
      return {
        nextState,
        weather: res.weather,
        weatherResolved: true,
        statusNote: null,
        savedCityUpdated,
        permissionPrompted: false,
        usedFallbackToSavedCity: false,
      };
    }

    return {
      nextState,
      weather: null,
      weatherResolved: false,
      statusNote:
        res.message ||
        `Could not find "${cleanManual}". Check spelling or enter another city.`,
      savedCityUpdated: false,
      permissionPrompted: false,
      usedFallbackToSavedCity: false,
    };
  }

  // 2. Explicit user redetect / Detect GPS button
  if (mode === 'redetect') {
    nextState.hasAttemptedStartupDetect = true;
    const geo = await detectGps();

    if (!geo.available || geo.lat === null || geo.lon === null) {
      const fallbackCity =
        nextState.activeLocation.trim() || nextState.savedDefaultLocation.trim();

      if (geo.errorCode === 'permission_denied') {
        nextState.permissionDenied = true;
      }

      if (fallbackCity) {
        const res = await fetchWeather({ lat: null, lon: null, location: fallbackCity });
        return {
          nextState,
          weather: res.available ? res.weather : null,
          weatherResolved: Boolean(res.available && res.weather),
          statusNote:
            geo.errorCode === 'permission_denied'
              ? `Location permission denied. Using ${fallbackCity}.`
              : `GPS location is unavailable right now. Using ${fallbackCity}.`,
          savedCityUpdated: false,
          permissionPrompted: true,
          usedFallbackToSavedCity: true,
        };
      }

      return {
        nextState,
        weather: null,
        weatherResolved: false,
        statusNote:
          geo.errorCode === 'permission_denied'
            ? 'Location permission denied. Enter your city below — wardrobe styling remains available.'
            : 'GPS location is unavailable right now. Enter your city manually below.',
        savedCityUpdated: false,
        permissionPrompted: true,
        usedFallbackToSavedCity: false,
      };
    }

    nextState.permissionDenied = false;
    nextState.coords = { lat: geo.lat, lon: geo.lon };
    const res = await fetchWeather({ lat: geo.lat, lon: geo.lon, location: null });

    if (res.available && res.weather) {
      const detectedCity = resolveCityFromWeatherResult(res.weather);
      if (detectedCity) {
        const currentCity =
          nextState.activeLocation.trim() || nextState.savedDefaultLocation.trim();
        const differsFromManual =
          nextState.manualCitySelected &&
          currentCity &&
          currentCity.toLowerCase() !== detectedCity.toLowerCase();

        let shouldApplyDetected = true;
        if (differsFromManual && confirmOverwrite) {
          shouldApplyDetected = await confirmOverwrite(currentCity, detectedCity);
        }

        if (!shouldApplyDetected) {
          const keptCityRes = await fetchWeather({
            lat: null,
            lon: null,
            location: currentCity,
          });
          nextState.coords = { lat: null, lon: null };
          return {
            nextState,
            weather: keptCityRes.available ? keptCityRes.weather : null,
            weatherResolved: Boolean(keptCityRes.available && keptCityRes.weather),
            statusNote: `Kept your selected city (${currentCity}).`,
            savedCityUpdated: false,
            permissionPrompted: true,
            usedFallbackToSavedCity: false,
          };
        }

        nextState.activeLocation = detectedCity;
        nextState.manualCitySelected = false;
        if (
          saveDefaultLocation &&
          nextState.savedDefaultLocation.trim().toLowerCase() !==
            detectedCity.toLowerCase()
        ) {
          await saveDefaultLocation(detectedCity).catch(() => {});
          nextState.savedDefaultLocation = detectedCity;
          savedCityUpdated = true;
        }
        return {
          nextState,
          weather: res.weather,
          weatherResolved: true,
          statusNote: null,
          savedCityUpdated,
          permissionPrompted: true,
          usedFallbackToSavedCity: false,
        };
      }

      // GPS weather succeeded, but reverse geocoding failed -> keep weather + offer manual fallback
      return {
        nextState,
        weather: res.weather,
        weatherResolved: true,
        statusNote:
          'Detected weather for your area, but could not identify the city name. Enter a city below if you want to save it.',
        savedCityUpdated: false,
        permissionPrompted: true,
        usedFallbackToSavedCity: false,
      };
    }

    return {
      nextState,
      weather: null,
      weatherResolved: false,
      statusNote:
        res.message ||
        'Live weather could not be loaded. Enter a city manually below.',
      savedCityUpdated: false,
      permissionPrompted: true,
      usedFallbackToSavedCity: false,
    };
  }

  // 3. Automatic startup OR passive Refresh -> never overwrite saved/manual city, never loop prompts
  const preferredCity =
    nextState.activeLocation.trim() || nextState.savedDefaultLocation.trim();

  if (preferredCity) {
    nextState.activeLocation = preferredCity;
    const res = await fetchWeather({ lat: null, lon: null, location: preferredCity });
    return {
      nextState,
      weather: res.available ? res.weather : null,
      weatherResolved: Boolean(res.available && res.weather),
      statusNote: res.available
        ? null
        : res.message ||
          `Could not refresh weather for ${preferredCity}. You can retry or update your city.`,
      savedCityUpdated: false,
      permissionPrompted: false,
      usedFallbackToSavedCity: false,
    };
  }

  // First-time user with no saved city: detect once if startup has not yet attempted or been denied
  if (mode === 'startup' && shouldAutoDetectOnStartup(nextState)) {
    nextState.hasAttemptedStartupDetect = true;
    const geo = await detectGps();

    if (!geo.available || geo.lat === null || geo.lon === null) {
      if (geo.errorCode === 'permission_denied') {
        nextState.permissionDenied = true;
      }
      return {
        nextState,
        weather: null,
        weatherResolved: false,
        statusNote:
          geo.errorCode === 'permission_denied'
            ? 'Location permission denied. Enter your city manually below — all styling features remain active.'
            : 'Location is unavailable automatically. Enter your city below or set Default Weather City in Profile.',
        savedCityUpdated: false,
        permissionPrompted: true,
        usedFallbackToSavedCity: false,
      };
    }

    nextState.coords = { lat: geo.lat, lon: geo.lon };
    const res = await fetchWeather({ lat: geo.lat, lon: geo.lon, location: null });
    if (res.available && res.weather) {
      const detectedCity = resolveCityFromWeatherResult(res.weather);
      if (detectedCity) {
        nextState.activeLocation = detectedCity;
        if (saveDefaultLocation) {
          await saveDefaultLocation(detectedCity).catch(() => {});
          nextState.savedDefaultLocation = detectedCity;
          savedCityUpdated = true;
        }
        return {
          nextState,
          weather: res.weather,
          weatherResolved: true,
          statusNote: null,
          savedCityUpdated,
          permissionPrompted: true,
          usedFallbackToSavedCity: false,
        };
      }

      return {
        nextState,
        weather: res.weather,
        weatherResolved: true,
        statusNote:
          'Detected weather for your area, but could not identify the city name. Enter a city below if you want to save it.',
        savedCityUpdated: false,
        permissionPrompted: true,
        usedFallbackToSavedCity: false,
      };
    }

    return {
      nextState,
      weather: null,
      weatherResolved: false,
      statusNote:
        res.message ||
        'Live weather unavailable right now. Enter a city manually below.',
      savedCityUpdated: false,
      permissionPrompted: true,
      usedFallbackToSavedCity: false,
    };
  }

  return {
    nextState,
    weather: null,
    weatherResolved: false,
    statusNote:
      nextState.permissionDenied
        ? 'Location permission denied. Enter your city manually below — all styling features remain active.'
        : 'Enter your city below or tap Detect GPS to load live weather.',
    savedCityUpdated: false,
    permissionPrompted: false,
    usedFallbackToSavedCity: false,
  };
};

export const formatWeatherBannerSummary = (
  weather: WeatherContextSummary | null | undefined
): string => {
  if (!weather) return '';
  const temp = Math.round(weather.temperatureC);
  const feels = Math.round(weather.feelsLikeC ?? weather.temperatureC);
  const parts = [`${temp}°C (feels ${feels}°C)`, weather.conditionLabel];
  if (typeof weather.precipProbPct === 'number' && weather.precipProbPct >= 25) {
    parts.push(`${weather.precipProbPct}% rain`);
  }
  if (typeof weather.windSpeedKmh === 'number' && weather.windSpeedKmh >= 18) {
    parts.push(`${weather.windSpeedKmh} km/h wind`);
  }
  if (typeof weather.humidityPct === 'number' && weather.humidityPct >= 70) {
    parts.push(`${weather.humidityPct}% humidity`);
  }
  if (typeof weather.uvIndex === 'number' && weather.uvIndex >= 6) {
    parts.push(`UV ${weather.uvIndex}`);
  }
  return parts.join(' · ');
};

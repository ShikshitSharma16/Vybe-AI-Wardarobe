import { Router } from 'express';
import { getOrCreateUserProfile } from '../services/personalizationService.js';
import { fetchWeatherContext } from '../services/weatherService.js';

const router = Router();

router.get('/current', async (req, res) => {
  try {
    const rawLocation =
      typeof req.query.location === 'string' ? req.query.location.trim() : '';
    let locationName = rawLocation;

    const hasCoords =
      req.query.lat !== undefined &&
      req.query.lon !== undefined &&
      req.query.lat !== '' &&
      req.query.lon !== '';

    if (!hasCoords && !locationName && req.userId) {
      const profile = await getOrCreateUserProfile(req.userId).catch(() => null);
      if (profile?.defaultLocation) {
        locationName = String(profile.defaultLocation).trim();
      }
    }

    const weather = await fetchWeatherContext({
      latitude: req.query.lat,
      longitude: req.query.lon,
      locationName: locationName || null,
      targetDay: req.query.targetDay === 'tomorrow' ? 'tomorrow' : 'today',
      departureHour: req.query.departureHour ?? null,
      timeOfDay: req.query.timeOfDay ?? null,
    });

    if (!weather.ok) {
      return res.status(200).json({
        success: true,
        available: false,
        weather: null,
        fallbackCode: weather.code,
        message: weather.message,
        attribution: weather.attribution,
      });
    }

    return res.json({
      success: true,
      available: true,
      weather,
    });
  } catch (error) {
    console.error('Weather route error:', error);
    return res.status(200).json({
      success: true,
      available: false,
      weather: null,
      fallbackCode: 'WEATHER_UNAVAILABLE',
      message: 'Live weather is unavailable right now. Using your wardrobe preferences instead.',
    });
  }
});

export default router;

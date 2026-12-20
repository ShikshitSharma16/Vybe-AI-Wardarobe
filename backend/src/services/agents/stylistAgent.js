import {
  handleConversationalStylingTurn,
  handleStylingAssistantRequest,
} from '../assistantService.js';
import { enrichOutfitWithStylistIntelligence } from '../stylistIntelligenceService.js';
import { analyzeWeatherWardrobeNeeds, mergeWeatherMissingItems } from '../weatherStylingService.js';
import { fetchWeatherContext } from '../weatherService.js';

/**
 * AI Stylist Specialist Agent
 *
 * Reuses VYBE's deterministic recommendation engine, personalization,
 * conversational assistant, weather styling, and Feature 1 stylist
 * intelligence (fabric, accessories, fragrance).
 */
export const runStylistAgent = async (
  ctx,
  { wardrobeInsights = null, deps = {} } = {}
) => {
  const fetchWeatherFn = deps.fetchWeatherContext || fetchWeatherContext;
  const conversationalTurnFn =
    deps.handleConversationalStylingTurn || handleConversationalStylingTurn;
  const stylingRequestFn =
    deps.handleStylingAssistantRequest || handleStylingAssistantRequest;
  const analyzeWeatherNeedsFn =
    deps.analyzeWeatherWardrobeNeeds || analyzeWeatherWardrobeNeeds;
  const mergeWeatherItemsFn =
    deps.mergeWeatherMissingItems || mergeWeatherMissingItems;
  const enrichIntelligenceFn =
    deps.enrichOutfitWithStylistIntelligence || enrichOutfitWithStylistIntelligence;

  const safeWardrobeInsights =
    wardrobeInsights && typeof wardrobeInsights === 'object'
      ? wardrobeInsights
      : null;

  const garments = Array.isArray(ctx?.wardrobeSnapshot?.garments)
    ? ctx.wardrobeSnapshot.garments
    : [];
  const profile = ctx?.profileSnapshot || null;
  const prompt = String(ctx?.prompt || '').trim();

  // Resolve weather context if coordinates or location exist
  let liveWeather = ctx?.weatherContext || null;
  const hasCoords =
    typeof ctx?.lat === 'number' &&
    Number.isFinite(ctx.lat) &&
    typeof ctx?.lon === 'number' &&
    Number.isFinite(ctx.lon);
  if (!liveWeather && (hasCoords || ctx?.location || profile?.defaultLocation)) {
    try {
      liveWeather = await fetchWeatherFn({
        lat: hasCoords ? ctx.lat : undefined,
        lon: hasCoords ? ctx.lon : undefined,
        locationName: ctx?.location || profile?.defaultLocation || undefined,
        departureHour: ctx?.departureHour ?? undefined,
        targetDay: ctx?.targetDay || 'today',
      });
    } catch {
      liveWeather = null;
    }
  }

  let assistantRes;
  if (ctx?.conversationDoc) {
    assistantRes = await conversationalTurnFn({
      userId: ctx.userId,
      garments,
      prompt,
      explicitOccasion: ctx?.occasion ?? null,
      previousState: ctx.conversationDoc,
      profile,
      liveWeather,
      wearHistorySummary: ctx?.wardrobeSnapshot?.wearHistory || [],
    });
  } else {
    assistantRes = await stylingRequestFn({
      userId: ctx.userId,
      garments,
      prompt,
      occasion: ctx?.occasion ?? null,
      profile,
      liveWeather,
      wearHistorySummary: ctx?.wardrobeSnapshot?.wearHistory || [],
    });
  }

  let recommendedOutfit = assistantRes?.recommendedOutfit || null;
  const seasonHint =
    assistantRes?.nextState?.currentSeason ||
    assistantRes?.intent?.seasonHint ||
    'All-Season';

  if (recommendedOutfit && liveWeather) {
    const rawWeatherNeeds = analyzeWeatherNeedsFn({
      garments,
      outfit: recommendedOutfit,
      weatherContext: liveWeather,
    });

    if (rawWeatherNeeds && typeof rawWeatherNeeds === 'object') {
      const normalizedWeatherNeeds = {
        ...rawWeatherNeeds,
        missingEssentials: Array.isArray(rawWeatherNeeds.missingEssentials)
          ? rawWeatherNeeds.missingEssentials
          : Array.isArray(rawWeatherNeeds.missingAdditions)
            ? rawWeatherNeeds.missingAdditions
            : [],
        missingOptional: Array.isArray(rawWeatherNeeds.missingOptional)
          ? rawWeatherNeeds.missingOptional
          : [],
        ownedAdditions: Array.isArray(rawWeatherNeeds.ownedAdditions)
          ? rawWeatherNeeds.ownedAdditions
          : [],
      };

      const existingMissing = Array.isArray(recommendedOutfit.missingItems)
        ? recommendedOutfit.missingItems
        : [];
      const mergedMissing = mergeWeatherItemsFn(
        existingMissing,
        normalizedWeatherNeeds
      );
      recommendedOutfit = {
        ...recommendedOutfit,
        missingItems: Array.isArray(mergedMissing) ? mergedMissing : existingMissing,
        weatherGuidance: {
          ...normalizedWeatherNeeds,
          summary: liveWeather.conditionLabel || liveWeather.summaryText || null,
        },
      };
    }
  }

  if (recommendedOutfit) {
    const enriched = enrichIntelligenceFn({
      outfit: recommendedOutfit,
      allGarments: garments,
      profile,
      weatherContext: liveWeather?.ok ? liveWeather : null,
      season: seasonHint,
    });
    if (enriched && typeof enriched === 'object') {
      recommendedOutfit = enriched;
    }
  }

  const rawAlternatives = Array.isArray(assistantRes?.alternatives)
    ? assistantRes.alternatives
    : [];
  const enrichedAlternatives = rawAlternatives.map((alt) => {
    if (!alt || typeof alt !== 'object') return alt;
    const enrichedAlt = enrichIntelligenceFn({
      outfit: alt,
      allGarments: garments,
      profile,
      weatherContext: liveWeather?.ok ? liveWeather : null,
      season: seasonHint,
    });
    return enrichedAlt && typeof enrichedAlt === 'object' ? enrichedAlt : alt;
  });

  // Merge missing items from Wardrobe Agent if outfit has none listed yet
  const outfitMissing = Array.isArray(recommendedOutfit?.missingItems)
    ? recommendedOutfit.missingItems
    : [];
  const wardrobeGaps = Array.isArray(safeWardrobeInsights?.missingEssentials)
    ? safeWardrobeInsights.missingEssentials
    : Array.isArray(safeWardrobeInsights?.missingAdditions)
      ? safeWardrobeInsights.missingAdditions
      : [];

  return {
    agent: 'stylist',
    ok: true,
    reply:
      assistantRes?.reply ||
      'Here is a tailored outfit suggestion based on your wardrobe.',
    intent: assistantRes?.intent || null,
    outfit: recommendedOutfit,
    alternatives: enrichedAlternatives,
    weather: liveWeather?.ok ? liveWeather : null,
    weatherFallback:
      liveWeather && !liveWeather.ok
        ? {
            code: liveWeather.fallbackCode || 'WEATHER_UNAVAILABLE',
            message:
              liveWeather.message ||
              'Live weather could not be loaded for this request.',
          }
        : null,
    missingItemsForShopping:
      outfitMissing.length > 0 ? outfitMissing : wardrobeGaps,
    clarificationRequired: Boolean(assistantRes?.clarificationRequired),
    clarificationOptions: assistantRes?.clarificationOptions || [],
    nextState: assistantRes?.nextState || null,
    conversationUpdate: assistantRes?.conversationUpdate || null,
  };
};

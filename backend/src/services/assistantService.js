import {
  SUPPORTED_OCCASIONS,
  diversifyRankedCandidates,
  extractColorTokens,
  generateRuleBasedCandidates,
  getAccessoryKind,
  getGarmentRole,
  isFormalShoe,
  normalizeText,
  resolveEffectiveCategory,
} from './recommendationEngine.js';
import {
  applyPersonalizationToCandidates,
  getCandidateCombinationKey,
  normalizeCombinationKey,
  personalizeOutfitCandidates,
} from './personalizationService.js';
import {
  computeOutfitPurchaseStatus,
  enrichMissingItemsWithShoppingGuidance,
  resolveAuthoritativeOutfitPurchaseState,
} from './shoppingService.js';
import { searchSerpApiShoppingProducts } from './catalogProviderService.js';
import { MAX_CONVERSATION_MESSAGES } from '../models/StylingConversation.js';
import {
  composeGroundedReplyWithLlm,
  getConfiguredStylingModel,
  interpretStylingRequestWithLlm,
  isLlmConfigured,
} from './llmStylingService.js';
import {
  WEATHER_ATTRIBUTION,
  classifyWeatherConditions,
  parseDepartureHour,
} from './weatherService.js';
import {
  analyzeWeatherWardrobeNeeds,
  evaluateOutfitForForecastPeriod,
  mergeWeatherMissingItems,
} from './weatherStylingService.js';

/**
 * Conversational / Event-Based Styling Assistant (Structured Prototype)
 *
 * Parses natural-language requests into supported occasions, user-provided
 * weather/season context, color hints, and clarification states without
 * calling external weather APIs or an LLM.
 */

export const parseDailyWeatherIntent = (prompt = '') => {
  const lower = normalizeText(prompt);
  if (!lower) {
    return {
      isDailyQuery: false,
      isVeryCold: false,
      targetDay: 'today',
      timeOfDay: null,
      departureHour: null,
    };
  }

  const isDailyQuery =
    /\b(?:what\s+(?:should|can|do)\s+i\s+wear\s+(?:today|tomorrow|tonight|now|right\s+now|this\s+(?:morning|afternoon|evening))|what\s+to\s+wear\s+(?:today|tomorrow|tonight)|today'?s?\s+(?:weather|outfit)|outfit\s+for\s+(?:today|tomorrow|today'?s?\s+weather)|dress\s+for\s+(?:today'?s?\s+)?weather)\b/i.test(
      lower
    );

  const isVeryCold = /\b(?:very\s+cold|freezing|subzero|icy|freezing\s+cold)\b/i.test(
    lower
  );

  const targetDay = /\btomorrow\b/i.test(lower) ? 'tomorrow' : 'today';
  let timeOfDay = null;
  if (/\bafternoon\b/i.test(lower)) timeOfDay = 'afternoon';
  else if (/\bmorning\b/i.test(lower)) timeOfDay = 'morning';
  else if (/\bevening\b/i.test(lower)) timeOfDay = 'evening';
  else if (/\b(?:night|tonight)\b/i.test(lower)) timeOfDay = 'night';

  const timeTokenMatch = /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i.exec(lower);
  const departureHour = parseDepartureHour(
    timeTokenMatch ? timeTokenMatch[1] : null,
    timeOfDay
  );

  return {
    isDailyQuery,
    isVeryCold,
    targetDay,
    timeOfDay,
    departureHour,
  };
};

export const detectWeatherFollowUpQuery = (prompt = '') => {
  const lower = normalizeText(prompt);
  if (!lower) return null;

  if (
    /\b(?:show\s+(?:me\s+)?(?:those|the)\s+products|show\s+(?:me\s+)?products(?:\s+for\s+(?:the\s+)?missing\s+items?)?|show\s+(?:me\s+)?shopping\s+(?:options|suggestions|links)|find\s+products\s+for\s+(?:the\s+)?missing\s+items?|products\s+for\s+(?:the\s+)?missing\s+items?)\b/i.test(
      lower
    )
  ) {
    return { kind: 'show_missing_products' };
  }

  if (
    /\b(?:do\s+i\s+need\s+anything\s+else(?:\s+for\s+(?:today'?s?|tomorrow'?s?|the|this)\s+weather)?|what\s+(?:should|can|else)\s+i\s+add(?:\s+to\s+(?:this|the)\s+(?:outfit|look))?(?:\s+for\s+(?:today'?s?|tomorrow'?s?|the|this)\s+weather)?|add\s+(?:layers?|accessories)\s+for\s+(?:today'?s?|tomorrow'?s?|the)\s+weather)\b/i.test(
      lower
    )
  ) {
    return { kind: 'weather_additions' };
  }

  if (
    /\b(?:do\s+i\s+have\s+(?:anything|clothes|something)(?:\s+suitable)?\s+for\s+(?:today'?s?\s+)?(?:rain|winter|cold|heat|hot\s+weather|weather)|anything\s+suitable\s+for\s+(?:today'?s?\s+)?(?:rain|cold|winter|hot\s+weather))\b/i.test(
      lower
    )
  ) {
    return { kind: 'weather_inventory_check' };
  }

  if (
    /\b(?:what\s+am\s+i\s+missing(?:\s+for\s+(?:winter|rain|monsoon|summer|cold|hot\s+weather|tomorrow'?s?\s+weather|today'?s?\s+weather|the\s+weather))?|am\s+i\s+missing\s+anything(?:\s+for\s+(?:winter|rain|tomorrow'?s?\s+weather|today'?s?\s+weather))?|what\s+else\s+am\s+i\s+missing)\b/i.test(
      lower
    )
  ) {
    return { kind: 'weather_missing' };
  }

  if (
    /\b(?:what\s+(?:should|do|can|could)\s+i\s+(?:need\s+to\s+)?buy(?:\s+if\s+(?:something|anything)\s+is\s+missing|\s+to\s+(?:complete|improve|elevate|finish)(?:\s+(?:this|the)\s+(?:outfit|look))?|\s+for\s+(?:this|the|today'?s?|tomorrow'?s?)\s+(?:outfit|weather))?|what\s+(?:products?|items?|pieces?)\s+(?:can|could|should)\s+(?:complete|improve|elevate|upgrade)\s+(?:this|the)\s+(?:outfit|look)|what\s+do\s+i\s+need\s+to\s+complete\s+(?:this|the)\s+(?:outfit|look)|should\s+i\s+buy\s+anything|anything\s+(?:else\s+)?i\s+(?:can|should|need\s+to)\s+buy(?:\s+to\s+(?:complete|improve)\s+(?:this|the)\s+(?:outfit|look)|\s+for\s+(?:this|the)\s+(?:outfit|weather))?)\b/i.test(
      lower
    )
  ) {
    return { kind: 'shopping_complete_outfit' };
  }

  if (
    /\b(?:will\s+(?:this|the|that)\s+(?:outfit|look)\s+be\s+(?:comfortable|warm\s+enough|cool\s+enough|okay|ok|good|fine)(?:\s+in\s+the\s+|\s+this\s+|\s+for\s+the\s+|\s+during\s+the\s+)?(?:morning|afternoon|evening|night|tonight)|comfortable\s+(?:in\s+the\s+|this\s+)(?:morning|afternoon|evening|night|tonight))\b/i.test(
      lower
    )
  ) {
    let periodName = 'Afternoon';
    if (/\bmorning\b/i.test(lower)) periodName = 'Morning';
    else if (/\b(?:evening|night|tonight)\b/i.test(lower)) periodName = 'Evening';
    return { kind: 'weather_period_comfort', periodName };
  }

  return null;
};

export const buildSyntheticWeatherFromIntent = (weatherTag, prompt = '') => {
  const lower = normalizeText(prompt);
  const { isVeryCold } = parseDailyWeatherIntent(lower);
  const tag =
    weatherTag ||
    (/\b(?:rain|monsoon|drizzle|wet)\b/i.test(lower)
      ? 'rain'
      : /\b(?:winter|cold|chilly|freezing)\b/i.test(lower)
        ? 'cold'
        : /\b(?:summer|hot|heat|humid|sun|uv)\b/i.test(lower)
          ? 'hot'
          : null);

  if (!tag) return null;

  const syntheticMetrics =
    tag === 'rain'
      ? {
          temperatureC: 21,
          feelsLikeC: 21,
          humidityPct: 86,
          windSpeedKmh: 20,
          precipProbPct: 80,
          precipitationMm: 2.5,
          uvIndex: 2,
          weatherCode: 63,
          conditionLabel: 'Moderate rain',
        }
      : tag === 'cold'
        ? {
            temperatureC: isVeryCold ? 5 : 13,
            feelsLikeC: isVeryCold ? 3 : 12,
            humidityPct: 60,
            windSpeedKmh: isVeryCold ? 24 : 14,
            precipProbPct: 10,
            precipitationMm: 0,
            uvIndex: 2,
            weatherCode: 2,
            conditionLabel: isVeryCold ? 'Cold and crisp' : 'Chilly',
          }
        : {
            temperatureC: 33,
            feelsLikeC: 35,
            humidityPct: 68,
            windSpeedKmh: 12,
            precipProbPct: 5,
            precipitationMm: 0,
            uvIndex: 8,
            weatherCode: 0,
            conditionLabel: 'Warm and sunny',
          };

  const classified = classifyWeatherConditions(syntheticMetrics);
  return {
    ok: true,
    source: 'prompt-context',
    attribution: WEATHER_ATTRIBUTION,
    location: { label: 'Requested Conditions', latitude: null, longitude: null },
    targetDay: 'today',
    summaryText: `${syntheticMetrics.conditionLabel} (~${syntheticMetrics.temperatureC}°C)`,
    hourlySummary: [],
    ...syntheticMetrics,
    ...classified,
  };
};

const formatWeatherFollowUpReply = ({
  followUp,
  weatherContext,
  weatherAnalysis,
  outfit,
  garments,
}) => {
  const weatherPrefix = weatherContext?.summaryText
    ? `For ${weatherContext.summaryText}: `
    : '';
  const owned = weatherAnalysis?.ownedAdditions || [];
  const missingEss = weatherAnalysis?.missingEssentials || [];
  const missingOpt = weatherAnalysis?.missingOptional || [];

  if (followUp.kind === 'weather_additions') {
    const ownedText =
      owned.length > 0
        ? `From your wardrobe, pair ${owned
            .map((a) => `${a.garment.name} (${a.label.toLowerCase()})`)
            .join(', ')}.`
        : 'You do not currently have dedicated weather layers or accessories saved in your wardrobe for this condition.';
    const missingList = [...missingEss, ...missingOpt];
    const missingText =
      missingList.length > 0
        ? ` Consider adding ${missingList
            .map((m) => m.label.toLowerCase())
            .join(', ')} (${missingEss.length > 0 ? 'essential weather protection' : 'optional comfort'}).`
        : ' Your wardrobe covers the weather additions needed right now.';
    return `${weatherPrefix}${ownedText}${missingText}`.trim();
  }

  if (followUp.kind === 'weather_inventory_check') {
    const isRainCheck = Boolean(weatherContext?.flags?.isRainy);
    const rainMatches = garments.filter((g) =>
      /\b(?:rain|waterproof|water-resistant|windbreaker|monsoon|umbrella|boot)\b/i.test(
        `${g?.name || ''} ${g?.category || ''} ${g?.season || ''} ${g?.notes || ''}`
      )
    );
    const matches = isRainCheck ? rainMatches : owned.map((a) => a.garment);
    if (matches.length > 0) {
      const names = [...new Set(matches.map((g) => g.name))].slice(0, 5).join(', ');
      const missingText =
        missingEss.length > 0
          ? ` You are still missing ${missingEss.map((m) => m.label.toLowerCase()).join(' and ')}.`
          : '';
      return `${weatherPrefix}Yes—from your wardrobe, ${names} ${
        matches.length === 1 ? 'fits' : 'fit'
      } best.${missingText}`.trim();
    }
    const missingNames = [...missingEss, ...missingOpt]
      .map((m) => m.label.toLowerCase())
      .join(', ');
    return `${weatherPrefix}I did not find dedicated weather-ready pieces saved in your wardrobe${
      missingNames ? `—you are missing ${missingNames}` : ''
    }. Stick with closed footwear and check shopping suggestions below if you want to add protection.`.trim();
  }

  if (followUp.kind === 'weather_missing') {
    const essText =
      missingEss.length > 0
        ? `Missing essentials: ${missingEss.map((m) => m.label.toLowerCase()).join(', ')}.`
        : 'No essential weather pieces are missing.';
    const optText =
      missingOpt.length > 0
        ? ` Optional additions: ${missingOpt.map((m) => m.label.toLowerCase()).join(', ')}.`
        : '';
    const ownedText =
      owned.length > 0
        ? ` Already owned: ${owned.map((a) => a.garment.name).join(', ')}.`
        : '';
    return `${weatherPrefix}${essText}${optText}${ownedText}`.trim();
  }

  if (followUp.kind === 'shopping_complete_outfit') {
    const allMissing = outfit?.missingItems || [];
    if (allMissing.length === 0) {
      const hasVerifiedWeather =
        Boolean(weatherContext?.ok) &&
        Boolean(weatherAnalysis) &&
        (weatherAnalysis.missingEssentials || []).length === 0 &&
        (weatherAnalysis.missingOptional || []).length === 0;
      if (hasVerifiedWeather) {
        return `${weatherPrefix}You already have everything needed for this outfit and weather—nothing essential is missing from your wardrobe, and no additional purchase is currently needed.`.trim();
      }
      return 'Core pieces in your outfit are covered in your wardrobe, and weather-related needs could not be verified without active weather conditions.';
    }
    const outfitEssentials = allMissing.filter(
      (m) =>
        m.requirementType === 'essential' ||
        (!m.requirementType &&
          !m.weatherGap &&
          (m.importance === 'essential' || m.priority === 'high'))
    );
    const weatherRequired = allMissing.filter(
      (m) =>
        m.requirementType === 'weather_required' ||
        (!m.requirementType &&
          m.weatherGap &&
          (m.importance === 'essential' || m.priority === 'high'))
    );
    const optionalWeather = allMissing.filter(
      (m) =>
        m.requirementType === 'optional_weather' ||
        (!m.requirementType &&
          m.weatherGap &&
          m.importance !== 'essential' &&
          m.priority !== 'high')
    );
    const stylingAdditions = allMissing.filter(
      (m) =>
        m.requirementType === 'styling_improvement' ||
        (!m.requirementType &&
          !m.weatherGap &&
          m.importance !== 'essential' &&
          m.priority !== 'high')
    );
    const parts = [];
    if (outfitEssentials.length > 0) {
      parts.push(
        `Essential missing items: ${outfitEssentials
          .map((m) => m.label.toLowerCase())
          .join(', ')}.`
      );
    }
    if (weatherRequired.length > 0) {
      parts.push(
        `Weather-required essentials: ${weatherRequired
          .map((m) => m.label.toLowerCase())
          .join(', ')}.`
      );
    }
    if (optionalWeather.length > 0) {
      parts.push(
        `Optional weather additions: ${optionalWeather
          .map((m) => m.label.toLowerCase())
          .join(', ')}.`
      );
    }
    if (stylingAdditions.length > 0) {
      parts.push(
        `Optional styling additions: ${stylingAdditions
          .map((m) => m.label.toLowerCase())
          .join(', ')}.`
      );
    }
    const relevantPrefix =
      weatherRequired.length > 0 || optionalWeather.length > 0
        ? weatherPrefix
        : '';
    return `${relevantPrefix}${parts.join(' ')} Tap "Tap to Find Products" on any item below to browse matching options.`.trim();
  }

  if (followUp.kind === 'show_missing_products') {
    const allMissing = outfit?.missingItems || [];
    if (allMissing.length === 0) {
      const hasVerifiedWeather =
        Boolean(weatherContext?.ok) &&
        Boolean(weatherAnalysis) &&
        (weatherAnalysis.missingEssentials || []).length === 0 &&
        (weatherAnalysis.missingOptional || []).length === 0;
      if (hasVerifiedWeather) {
        return `${weatherPrefix}No missing items were detected for this outfit, so no additional purchase is currently needed.`.trim();
      }
      return 'Core pieces in your outfit are covered, and weather-related accessories could not be verified without active weather conditions.';
    }
    const summaryRows = allMissing.slice(0, 3).map((item) => {
      const cat = item.catalogIntegration;
      const topProduct =
        (cat?.products && cat.products[0]) ||
        (cat?.aboveBudgetAlternatives && cat.aboveBudgetAlternatives[0]) ||
        null;
      if (topProduct) {
        const priceNote = topProduct.priceAvailable
          ? ` (${topProduct.formattedPrice})`
          : '';
        return `${item.label}: ${topProduct.title}${priceNote} on ${topProduct.retailer}`;
      }
      if (cat?.integrationStatus === 'configured' && cat?.budgetStatus === 'no_matching_products') {
        return `${item.label}: no verified matching products available right now (search links ready below)`;
      }
      return `${item.label}: shopping links ready below`;
    });
    return `${weatherPrefix}Here are the product suggestions for your missing items—${summaryRows.join(
      '; '
    )}. Open any card below for full details or "Find Products".`.trim();
  }

  if (followUp.kind === 'weather_period_comfort') {
    const verdict = evaluateOutfitForForecastPeriod({
      outfit,
      weatherContext,
      periodName: followUp.periodName || 'Afternoon',
    });
    if (verdict) {
      return verdict;
    }
    return `Live hourly ${String(followUp.periodName || 'afternoon').toLowerCase()} forecast data is unavailable without a location. ${
      weatherAnalysis?.layeringGuidance ||
      'Light removable layers keep your outfit adaptable if temperatures shift later in the day.'
    }`.trim();
  }

  return weatherPrefix.trim();
};

const hydrateOutfitFromLatestRecommendation = ({
  previousState,
  garments,
  occasion,
}) => {
  const recIds = previousState?.latestRecommendation?.garmentIds || [];
  if (!Array.isArray(recIds) || recIds.length === 0) return null;
  const byId = new Map(garments.map((g) => [String(g._id), g]));
  const matchedItems = recIds
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map((garment) => ({
      slot: getGarmentRole(garment) || 'top',
      garment,
    }));
  if (matchedItems.length === 0) return null;

  const hydratedWeatherGuidance =
    previousState?.latestRecommendation?.weatherGuidance || null;
  const hydratedPurchaseStatus =
    previousState?.latestRecommendation?.purchaseStatus || null;
  const rawMissing = Array.isArray(previousState.latestRecommendation.missingItems)
    ? previousState.latestRecommendation.missingItems
    : [];

  return {
    combinationKey: previousState.latestRecommendation.combinationKey,
    title: previousState.latestRecommendation.title || `${occasion} Look`,
    occasion: previousState.latestRecommendation.occasion || occasion,
    items: matchedItems,
    missingItems: rawMissing,
    ...(hydratedWeatherGuidance ? { weatherGuidance: hydratedWeatherGuidance } : {}),
    ...(hydratedPurchaseStatus ? { purchaseStatus: hydratedPurchaseStatus } : {}),
    explanation: `Current ${occasion.toLowerCase()} look (${matchedItems
      .map((i) => i.garment.name)
      .join(', ')}).`,
    score: previousState.latestRecommendation.score || 80,
  };
};

const CONVERSATIONAL_PHRASES = [
  {
    kind: 'greeting',
    phrases: [
      'hello',
      'hi',
      'hey',
      'hi there',
      'hello there',
      'hey there',
      'hi vybe',
      'hello vybe',
      'hey vybe',
      'good morning',
      'good afternoon',
      'good evening',
      'howdy',
      'namaste',
    ],
    reply: 'Hey! How can I help you today?',
  },
  {
    kind: 'smalltalk',
    phrases: [
      'how are you',
      'how are you doing',
      'how r u',
      'whats up',
      "what's up",
      'what is up',
      'hows it going',
      "how's it going",
      'how is it going',
    ],
    reply:
      "I'm doing great, thanks! Tell me what occasion, season, or color you want to dress for today.",
  },
  {
    kind: 'help',
    phrases: [
      'help',
      'what can you do',
      'how can you help',
      'how does this work',
      'who are you',
    ],
    reply:
      "I'm your VYBE stylist. Tell me your occasion, color, or season, and I'll build outfits from your wardrobe.",
  },
  {
    kind: 'closing',
    phrases: [
      'thanks',
      'thank you',
      'thanks a lot',
      'thank you very much',
      'thx',
      'ok thanks',
      'okay thanks',
      'cool thanks',
      'great thanks',
      'bye',
      'goodbye',
    ],
    reply:
      "You're welcome! Let me know anytime when you want another outfit or a quick tweak.",
  },
];

export const detectConversationalPrompt = (prompt = '') => {
  const cleaned = normalizeText(prompt)
    .replace(/['’]/g, "'")
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  for (const group of CONVERSATIONAL_PHRASES) {
    if (group.phrases.includes(cleaned)) {
      return { kind: group.kind, reply: group.reply };
    }
  }
  return null;
};

/**
 * Recognizes meta-questions about an active recommendation ("Is this the best available?",
 * "Can we improve this?", "Can we change something?", "Is there a better combination?",
 * "What other options do I have?") when no concrete styling change has been requested yet.
 */
const isPreviousRecommendationMetaReply = (previousState = null) => {
  const messages = Array.isArray(previousState?.messages) ? previousState.messages : [];
  if (messages.length === 0) return false;
  const lastAssistantMessage = [...messages]
    .reverse()
    .find((msg) => msg?.role === 'assistant' && typeof msg?.text === 'string');
  if (!lastAssistantMessage) return false;

  return /\b(?:strongest\s+(?:[a-z]+\s+)?outfit recommendation|based on the clothes currently in your wardrobe|still improve it depending on your taste|as mentioned,\s*it'?s my strongest|just tell me the exact adjustment|pull other\s+(?:[a-z]+\s+)?pairings from your wardrobe|just say "suggest another option" to see the next)\b/i.test(
    lastAssistantMessage.text
  );
};

export const detectRecommendationMetaQuestion = (
  prompt = '',
  previousState = null
) => {
  const cleaned = normalizeText(prompt)
    .replace(/['’]/g, "'")
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  const asksBest =
    /\b(?:(?:is|so\s+(?:you\s+mean|it\s+means))\s+(?:this|it|that)\s+(?:is\s+)?(?:the|your|our)?\s*best|(?:your|our)\s+best\s+(?:recommendation|option|outfit|combination|look)|(?:the\s+)?best\s+(?:available|possible|recommendation)|better\s+(?:combination|outfit|option|look|pairing|choice)|anything\s+better|any\s+better\s+(?:option|outfit|combination|look|recommendation))\b/i.test(
      cleaned
    );
  const asksChangeOrImprove =
    /\b(?:(?:can|could)\s+(?:we|i|you)\s+(?:change|improve|modify|adjust|tweak|swap|update|edit|refine)\b|(?:can|could)\s+(?:we|i|you)\s+make\s+(?:this|it)(?:\s+(?:outfit|look|combination|pairing|option))?\s+better|(?:we|you)\s+can\s+(?:change|improve|make)\s+(?:something|anything|this|it)(?:\s+better)?|(?:change|improve|modify|adjust|tweak|refine)\s+(?:something|anything|this|it)(?:\s+(?:outfit|look|combination|pairing|option))?|(?:make|improve)\s+(?:this|it)(?:\s+(?:outfit|look|combination|pairing|option))?\s+better|what\s+can\s+(?:we|i)\s+(?:change|improve))\b/i.test(
      cleaned
    );
  const asksOtherOptions =
    /\b(?:what\s+other\s+(?:options|outfits|looks|combinations)\s+(?:do\s+i\s+have|are\s+there)|what\s+else\s+(?:do\s+i\s+have|can\s+(?:we|i)\s+(?:try|wear))|are\s+there\s+(?:other|any\s+other|more)\s+(?:options|combinations|outfits|looks)|any\s+other\s+(?:options|combinations|outfits|looks))\b/i.test(
      cleaned
    );

  if (!asksBest && !asksChangeOrImprove && !asksOtherOptions) {
    return null;
  }

  const prevOccasion = previousState?.currentOccasion || null;
  const hasExistingRecommendation = Boolean(
    previousState?.latestRecommendation?.garmentIds?.length > 0 || prevOccasion
  );

  if (!hasExistingRecommendation) {
    return {
      kind: 'meta-no-active-outfit',
      reply:
        'We have not built an outfit look yet. Tell me your occasion, preferred colors, or season first, and then we can adjust any piece or compare options.',
    };
  }

  const occasionPhrase = prevOccasion ? `${prevOccasion.toLowerCase()} ` : '';
  const isRepeatMeta = isPreviousRecommendationMetaReply(previousState);

  if (isRepeatMeta) {
    if (asksBest) {
      return {
        kind: asksChangeOrImprove ? 'meta-best-and-change' : 'meta-best',
        reply: `Yes—as mentioned, it's my strongest ${occasionPhrase}match for your active preferences right now, though we can change it anytime. Just tell me whether you want it more formal, different colours, or a specific item replaced.`,
      };
    }

    if (asksChangeOrImprove) {
      return {
        kind: 'meta-change',
        reply: `Sure—just tell me the exact adjustment you want for this ${occasionPhrase}outfit, such as making it more formal, switching colours, or replacing one item.`,
      };
    }

    return {
      kind: 'meta-other-options',
      reply: `Just say "suggest another option" to see the next ${occasionPhrase}combination, or name the colour or piece you want to change.`,
    };
  }

  if (asksBest && asksChangeOrImprove) {
    return {
      kind: 'meta-best-and-change',
      reply: `Yes, this is my strongest ${occasionPhrase}outfit recommendation based on the clothes currently in your wardrobe and your active preferences, and we can still improve it depending on your taste—I can make it more formal, more comfortable, change the colour combination, or replace a particular item.`,
    };
  }

  if (asksBest) {
    return {
      kind: 'meta-best',
      reply: `Yes, this is my strongest ${occasionPhrase}outfit recommendation based on the clothes currently in your wardrobe and your active preferences. We can still improve it depending on your taste—I can make it more formal, change the colour combination, or replace a particular item.`,
    };
  }

  if (asksChangeOrImprove) {
    return {
      kind: 'meta-change',
      reply: `Yes, we can still improve this ${occasionPhrase}outfit depending on your taste—I can make it more formal or comfortable, change the colour combination, or replace a particular item.`,
    };
  }

  return {
    kind: 'meta-other-options',
    reply: `I can pull other ${occasionPhrase}pairings from your wardrobe while keeping your active preferences. Say "suggest another option" for the next combination, or ask for more formal, more comfortable, different colours, or swapping a piece.`,
  };
};

const ADVICE_ITEM_TERMS = [
  { term: 'formal shoes', role: 'shoes', label: 'formal shoes', plural: true },
  { term: 'dress shoes', role: 'shoes', label: 'dress shoes', plural: true },
  { term: 'running shoes', role: 'shoes', label: 'running sneakers', plural: true },
  { term: 'sneakers', role: 'shoes', label: 'sneakers', keyword: 'sneaker', plural: true },
  { term: 'sneaker', role: 'shoes', label: 'sneakers', keyword: 'sneaker', plural: true },
  { term: 'loafers', role: 'shoes', label: 'loafers', keyword: 'loafer', plural: true },
  { term: 'oxfords', role: 'shoes', label: 'oxfords', keyword: 'oxford', plural: true },
  { term: 'boots', role: 'shoes', label: 'boots', keyword: 'boot', plural: true },
  { term: 'sandals', role: 'shoes', label: 'sandals', keyword: 'sandal', plural: true },
  { term: 'shoes', role: 'shoes', label: 'shoes', keyword: 'shoe', plural: true },
  { term: 'umbrella', role: 'accessory', label: 'umbrella', keyword: 'umbrella' },
  { term: 'raincoat', role: 'outerwear', label: 'rain jacket', keyword: 'rain' },
  { term: 'rain jacket', role: 'outerwear', label: 'rain jacket', keyword: 'rain' },
  { term: 'jacket', role: 'outerwear', label: 'jacket', keyword: 'jacket' },
  { term: 'blazer', role: 'outerwear', label: 'blazer', keyword: 'blazer' },
  { term: 'hoodie', role: 'outerwear', label: 'hoodie', keyword: 'hoodie' },
  { term: 'sweater', role: 'outerwear', label: 'sweater', keyword: 'sweater' },
  { term: 'cardigan', role: 'outerwear', label: 'cardigan', keyword: 'cardigan' },
  { term: 'coat', role: 'outerwear', label: 'coat', keyword: 'coat' },
  { term: 'cap', role: 'accessory', label: 'cap', keyword: 'cap' },
  { term: 'hat', role: 'accessory', label: 'hat', keyword: 'hat' },
  { term: 'beanie', role: 'accessory', label: 'beanie', keyword: 'beanie' },
  { term: 'muffler', role: 'accessory', label: 'muffler', keyword: 'muffler' },
  { term: 'scarf', role: 'accessory', label: 'scarf', keyword: 'scarf' },
  { term: 'sunglasses', role: 'accessory', label: 'sunglasses', keyword: 'sunglass', plural: true },
  { term: 'watch', role: 'accessory', label: 'watch', keyword: 'watch' },
  { term: 'belt', role: 'accessory', label: 'belt', keyword: 'belt' },
  { term: 'tie', role: 'accessory', label: 'tie', keyword: 'tie' },
  { term: 'socks', role: 'accessory', label: 'socks', keyword: 'sock', plural: true },
  { term: 'jeans', role: 'bottom', label: 'jeans', keyword: 'jeans', plural: true },
  { term: 'trousers', role: 'bottom', label: 'trousers', keyword: 'trouser', plural: true },
  { term: 'chinos', role: 'bottom', label: 'chinos', keyword: 'chino', plural: true },
  { term: 'shorts', role: 'bottom', label: 'shorts', keyword: 'short', plural: true },
  { term: 'shirt', role: 'top', label: 'shirt', keyword: 'shirt' },
  { term: 't-shirt', role: 'top', label: 't-shirt', keyword: 't-shirt' },
  { term: 'layers', role: 'outerwear', label: 'layers', plural: true },
  { term: 'layer', role: 'outerwear', label: 'layer' },
];

const extractAdviceTargetItem = (cleanedLower) => {
  for (const entry of ADVICE_ITEM_TERMS) {
    if (matchesKeyword(cleanedLower, entry.term)) {
      return entry;
    }
  }
  return null;
};

const extractAdviceOccasion = (cleanedLower) => {
  for (const matcher of CONTEXT_MATCHERS) {
    if (matcher.test) {
      if (matcher.test(cleanedLower)) return matcher.occasion;
    } else if (
      matcher.occasionSupported &&
      matcher.words.some((w) => matchesKeyword(cleanedLower, w))
    ) {
      return matcher.occasion;
    }
  }
  return null;
};

const extractAdviceColor = (cleanedLower) => {
  for (const c of COLOR_KEYWORDS) {
    if (c === 'dark') continue;
    if (matchesKeyword(cleanedLower, c)) return c;
  }
  return null;
};

const findOwnedGarmentsMatchingAdviceItem = (
  garments = [],
  { term, role, keyword },
  colorFilter = null
) => {
  const matches = [];
  for (const g of garments) {
    const gRole = getGarmentRole(g);
    const haystack = normalizeText(
      `${g?.name || ''} ${g?.category || ''} ${g?.notes || ''}`
    );
    const keywordMatched = keyword
      ? haystack.includes(normalizeText(keyword))
      : haystack.includes(normalizeText(term)) || (role && gRole === role);
    if (!keywordMatched) continue;
    if (role && role !== 'accessory' && gRole && gRole !== role && !haystack.includes(normalizeText(term))) {
      continue;
    }
    if (colorFilter) {
      const gColor = normalizeText(g?.color || g?.name || '');
      if (!gColor.includes(normalizeText(colorFilter))) continue;
    }
    matches.push(g);
  }
  return matches;
};

/**
 * Recognizes natural styling advice & evaluation questions ("Should I add a cap also?",
 * "Will white shoes look good?", "Do I need a jacket?", "Is this suitable for college?",
 * "Will I feel cold?", "Should I carry an umbrella?", "Is this too much?", "Add it also")
 * so they get grounded answers WITHOUT mutating or rotating the current outfit.
 */
export const detectStylingAdviceQuestion = (
  prompt = '',
  previousState = null
) => {
  const cleaned = normalizeText(prompt)
    .replace(/['’]/g, "'")
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;

  // Exclude explicit daily weather builds & shopping/option/modification imperatives
  if (
    /\b(?:what\s+(?:should|can|do)\s+i\s+wear\s+(?:today|tomorrow|tonight)|what\s+(?:should|do|can)\s+i\s+(?:need\s+to\s+)?buy|show\s+me\s+(?:those|the)\s+products|suggest\s+another|show\s+another|another\s+option|make\s+it\s+more|avoid\s+|use\s+my\s+|do\s+i\s+have\s+(?:a|an|any|formal|dress|black|white|blue|navy))/i.test(
      cleaned
    )
  ) {
    return null;
  }

  // 1. Umbrella / rain carriage check
  if (
    /\b(?:(?:should|do|would|will)\s+i\s+(?:need\s+to\s+)?(?:carry|bring|take|need)\s+(?:an?\s+)?(?:umbrella|raincoat|rain\s+jacket)|is\s+it\s+going\s+to\s+rain|will\s+it\s+rain)\b/i.test(
      cleaned
    )
  ) {
    return { kind: 'weather_umbrella', cleaned };
  }

  // 2. Temperature / warmth / cold check ("Will I feel cold?", "Do I need a jacket?")
  if (
    /\b(?:will\s+i\s+(?:feel|be|get)\s+(?:cold|freezing|chilly|cool|warm|hot|sweaty)|is\s+(?:this|it)\s+(?:warm|cool|light)\s+enough|do\s+i\s+need\s+(?:a\s+jacket|layers?|extra\s+layers?|a\s+sweater|a\s+coat))\b/i.test(
      cleaned
    )
  ) {
    const targetItem = extractAdviceTargetItem(cleaned);
    return { kind: 'weather_temperature_check', targetItem, cleaned };
  }

  // 3. Occasion suitability check on current outfit ("Is this suitable for college?", "Will this look good for college?")
  const targetOccasion = extractAdviceOccasion(cleaned);
  if (
    targetOccasion &&
    /\b(?:(?:is|are|would|will)\s+(?:this|that|it)\s+(?:be\s+)?(?:good|okay|ok|fine|suitable|appropriate|right|fit|work|look\s+good)\s+(?:for|at|in)|suitable\s+for|look\s+good\s+for|work\s+for)\b/i.test(
      cleaned
    )
  ) {
    return { kind: 'context_suitability', targetOccasion, cleaned };
  }

  // 4. Anaphoric "add it also" / "wear it" / "use it" referencing recent discussion
  if (
    /^(?:add|wear|use|include|pair)\s+(?:it|that|this)(?:\s+(?:also|too))?$/i.test(
      cleaned
    )
  ) {
    const msgs = Array.isArray(previousState?.messages)
      ? [...previousState.messages].reverse()
      : [];
    const lastUser = msgs.find(
      (m) => m?.role === 'user' && typeof m?.text === 'string'
    );
    const lastAssistant = msgs.find(
      (m) => m?.role === 'assistant' && typeof m?.text === 'string'
    );
    const priorTarget =
      (lastUser?.text
        ? extractAdviceTargetItem(normalizeText(lastUser.text))
        : null) ||
      (lastAssistant?.text
        ? extractAdviceTargetItem(
            normalizeText(lastAssistant.text).replace(/\([^)]*\)/g, ' ')
          )
        : null);
    return { kind: 'anaphoric_add', targetItem: priorTarget, cleaned };
  }

  // 5. Item or Color+Item evaluation questions ("Should I add a cap also?", "Will white shoes look good?", "What about white shoes?", "What if I wear a hoodie?")
  const targetItem = extractAdviceTargetItem(cleaned);
  const targetColor = extractAdviceColor(cleaned);
  const isItemAdviceQuestion =
    /\b(?:(?:should|would|could|can)\s+i\s+(?:add|wear|pair|include|keep|try)|what\s+if\s+i\s+(?:wear|add|pair|try|put\s+on)|(?:what|how)\s+about\b|(?:will|would|does|do)\s+(?:a|an|that|this|the|[a-z]+\s+)*(?:look\s+good|go\s+(?:well\s+)?with|match|suit|pair\s+well|work\s+with|fit))\b/i.test(
      cleaned
    );
  if (isItemAdviceQuestion && (targetItem || targetColor)) {
    return {
      kind: 'item_color_advice',
      targetItem,
      targetColor,
      cleaned,
    };
  }

  // 6. General look critique / excess check / change check
  if (
    /\b(?:is\s+(?:this|it|that)\s+(?:too\s+much|over\s+the\s+top|overdressed|underdressed|too\s+casual|too\s+formal)|will\s+(?:this|it|that)(?:\s+(?:outfit|combination|look))?\s+look\s+good|how\s+does\s+(?:this|that|it)(?:\s+(?:outfit|combination|look))?\s+look|should\s+i\s+change\s+(?:it|this|that|anything))\b/i.test(
      cleaned
    )
  ) {
    const subtype = /\b(?:too\s+much|over\s+the\s+top|overdressed)\b/i.test(cleaned)
      ? 'too_much'
      : /\bshould\s+i\s+change\b/i.test(cleaned)
        ? 'should_change'
        : 'look_good';
    return { kind: 'look_critique', subtype, cleaned };
  }

  // 7. "Anything else?" check
  if (
    /^(?:anything\s+else|anything\s+else\s+(?:i\s+(?:should|can)\s+(?:add|wear)|to\s+add)|what\s+else\s+(?:can|should)\s+i\s+add)$/i.test(
      cleaned
    )
  ) {
    return { kind: 'anything_else', cleaned };
  }

  return null;
};

const pickRecommendedAccentColor = (outfitItems = []) => {
  const colors = outfitItems
    .map((i) => normalizeText(i?.garment?.color || ''))
    .filter(Boolean);
  const hasWhite = colors.some((c) => c.includes('white') || c.includes('ivory'));
  const hasNavy = colors.some((c) => c.includes('navy') || c.includes('blue'));
  const hasBlack = colors.some((c) => c.includes('black'));
  if (!hasNavy && !hasBlack) return 'navy or charcoal';
  if (hasBlack && !hasWhite) return 'clean white or beige';
  if (hasNavy && !hasBlack) return 'charcoal, beige, or crisp white';
  return 'neutral navy, beige, or white';
};

const buildStylingAdviceReply = ({
  advice,
  activeOutfit,
  garments = [],
  liveWeather = null,
  occasion = null,
  previousState = null,
}) => {
  const effectiveOccasion =
    activeOutfit?.occasion || occasion || previousState?.currentOccasion || 'Casual';
  const items = Array.isArray(activeOutfit?.items) ? activeOutfit.items : [];
  const pieceNames = items.map((i) => i?.garment?.name).filter(Boolean).join(', ');
  const outfitDesc = pieceNames
    ? `your ${effectiveOccasion.toLowerCase()} outfit (${pieceNames})`
    : `your ${effectiveOccasion.toLowerCase()} look`;

  const hasLayerInOutfit = items.some((i) =>
    ['jacket', 'blazer', 'coat', 'sweater', 'hoodie', 'cardigan'].some((kw) =>
      normalizeText(`${i?.garment?.category || ''} ${i?.garment?.name || ''}`).includes(
        kw
      )
    )
  );

  // 1. Umbrella advice
  if (advice.kind === 'weather_umbrella') {
    const ownedUmbrellas = findOwnedGarmentsMatchingAdviceItem(garments, {
      term: 'umbrella',
      role: 'accessory',
      keyword: 'umbrella',
    });
    const umbrellaOwnership =
      ownedUmbrellas.length > 0
        ? `You already have ${ownedUmbrellas[0].name} saved in your wardrobe.`
        : 'You do not currently have an umbrella saved in your wardrobe, so keeping a compact folding one handy is recommended.';
    if (liveWeather?.ok) {
      const rainPct = liveWeather.precipProbPct ?? 0;
      if (liveWeather.flags?.isRainy || rainPct >= 40 || (liveWeather.precipitationMm ?? 0) > 0) {
        return `Yes—carry an umbrella. ${liveWeather.location?.label || 'Today'} shows ${rainPct}% rain probability (${String(liveWeather.conditionLabel || 'rainy conditions').toLowerCase()}). ${umbrellaOwnership}`;
      }
      return `You likely will not need an umbrella today—${liveWeather.location?.label || 'the forecast'} shows low rain risk (${rainPct}%, ${String(liveWeather.conditionLabel || 'clear').toLowerCase()}). ${ownedUmbrellas.length > 0 ? `Still, your ${ownedUmbrellas[0].name} is easy to keep as a backup.` : ''}`.trim();
    }
    return `No live weather forecast is loaded yet, so I cannot confirm today's rain chance. ${umbrellaOwnership} Enter your city in Live Weather to check real-time precipitation.`;
  }

  // 2. Temperature / "Will I feel cold?" / "Do I need a jacket?"
  if (advice.kind === 'weather_temperature_check') {
    const ownedLayers = [
      ...findOwnedGarmentsMatchingAdviceItem(garments, { term: 'jacket', role: 'outerwear', keyword: 'jacket' }),
      ...findOwnedGarmentsMatchingAdviceItem(garments, { term: 'sweater', role: 'outerwear', keyword: 'sweater' }),
      ...findOwnedGarmentsMatchingAdviceItem(garments, { term: 'blazer', role: 'outerwear', keyword: 'blazer' }),
      ...findOwnedGarmentsMatchingAdviceItem(garments, { term: 'hoodie', role: 'outerwear', keyword: 'hoodie' }),
    ];
    const uniqueOwnedLayers = [...new Map(ownedLayers.map((g) => [String(g._id), g])).values()];

    if (liveWeather?.ok) {
      const feels = Math.round(liveWeather.feelsLikeC ?? liveWeather.temperatureC);
      const needsWarmth =
        liveWeather.flags?.isVeryCold ||
        liveWeather.flags?.isCold ||
        liveWeather.flags?.isCool ||
        liveWeather.flags?.isWindy ||
        feels <= 20;

      if (needsWarmth) {
        if (hasLayerInOutfit) {
          return `With ${liveWeather.summaryText}, you should stay comfortable because ${outfitDesc} already includes outerwear (${feels}°C feels-like).`;
        }
        if (uniqueOwnedLayers.length > 0) {
          return `Yes, you may feel cool without an extra layer—it is ${feels}°C feels-like (${String(liveWeather.conditionLabel || '').toLowerCase()}). Add ${uniqueOwnedLayers[0].name} from your wardrobe over ${outfitDesc}.`;
        }
        return `Yes, you may feel cool at ${feels}°C feels-like since ${outfitDesc} has no outer layer, and you do not currently have a jacket or sweater saved in your wardrobe.`;
      }
      return `No, you should not feel cold—${liveWeather.location?.label || 'current weather'} is ${feels}°C feels-like (${String(liveWeather.conditionLabel || 'warm').toLowerCase()}). Skip heavy jackets for ${outfitDesc}${uniqueOwnedLayers.length > 0 ? `, though you can keep ${uniqueOwnedLayers[0].name} optional for indoor AC` : ''}.`;
    }

    if (hasLayerInOutfit) {
      return `I do not have live temperature data right now, though ${outfitDesc} already includes outerwear for cooler conditions. Check or set a city above for an exact temperature verdict.`;
    }
    return uniqueOwnedLayers.length > 0
      ? `No live weather is loaded yet to check temperature, though ${outfitDesc} is currently unlayered. If it turns cool outside, pair ${uniqueOwnedLayers[0].name} from your wardrobe.`
      : `No live weather is loaded yet, and ${outfitDesc} is unlayered with no jacket saved in your wardrobe. Set your city above so I can verify if an outer layer is needed.`;
  }

  // 3. Occasion suitability ("Is this suitable for college?", "Will this look good for college?")
  if (advice.kind === 'context_suitability') {
    const targetOcc = advice.targetOccasion;
    const isTooFormalTarget = ['Formal', 'Interview', 'Office'].includes(targetOcc);
    const hasCasualStaples = items.some((i) =>
      /\b(?:t-shirt|jeans|sneakers|hoodie|shorts|sandals)\b/i.test(
        `${i?.garment?.category || ''} ${i?.garment?.name || ''} ${i?.garment?.style || ''}`
      )
    );
    const hasStructuredPieces = items.some((i) =>
      /\b(?:blazer|suit|formal\s*shoes|oxfords|tie)\b/i.test(
        `${i?.garment?.category || ''} ${i?.garment?.name || ''} ${i?.garment?.style || ''}`
      )
    );

    if (targetOcc === 'College' || targetOcc === 'Casual') {
      if (hasStructuredPieces && items.some((i) => /tie/i.test(i?.garment?.name || ''))) {
        return `${outfitDesc} is slightly dressed-up for ${targetOcc.toLowerCase()} because of formal tailoring; removing the blazer or tie makes it an easy everyday fit while keeping this session unchanged.`;
      }
      return `Yes—${outfitDesc} works well for ${targetOcc.toLowerCase()}: it stays comfortable, put-together, and relaxed without feeling overdone.`;
    }

    if (isTooFormalTarget && hasCasualStaples && !hasStructuredPieces) {
      return `${outfitDesc} is a bit too casual for ${targetOcc.toLowerCase()} right now because of its relaxed pieces. Say "Make it more formal" if you want me to rebuild it with structured options from your wardrobe.`;
    }

    return `Yes, ${outfitDesc} fits a ${targetOcc.toLowerCase()} setting cleanly.`;
  }

  // 4. Anaphoric "add it also" / "wear it"
  if (advice.kind === 'anaphoric_add') {
    const target = advice.targetItem;
    if (target) {
      const ownedMatches = findOwnedGarmentsMatchingAdviceItem(garments, target);
      if (ownedMatches.length > 0) {
        return `You own ${ownedMatches[0].name} in your wardrobe—it pairs well with ${outfitDesc}. Say "Use my ${target.term}" if you want me to swap it directly into the active recommendation card.`;
      }
      return `You do not own a ${target.label} in your wardrobe right now, so I kept ${outfitDesc} unchanged. It stays an optional addition in ${pickRecommendedAccentColor(items)} if you pick one up.`;
    }
    const missing = activeOutfit?.missingItems || [];
    if (missing.length > 0) {
      return `To round out ${outfitDesc}, look at ${missing.map((m) => m.label.toLowerCase()).join(', ')}—tap "Find Products" below, or name an owned wardrobe piece to swap in.`;
    }
    return `${outfitDesc} is already well-balanced as is. Name any specific wardrobe item if you want to add or swap it.`;
  }

  // 5. Item / Color+Item advice ("Should I add a cap also?", "Will white shoes look good?", "What about white shoes?", "What if I wear a hoodie?")
  if (advice.kind === 'item_color_advice') {
    const target = advice.targetItem;
    const color = advice.targetColor;
    const labelPhrase = color && target
      ? `${color} ${target.label}`
      : target
        ? target.label
        : `${color} piece`;

    const ownedExact = target
      ? findOwnedGarmentsMatchingAdviceItem(garments, target, color)
      : garments.filter((g) => normalizeText(g?.color || '').includes(normalizeText(color || '')));
    const ownedAnyColor =
      target && color && ownedExact.length === 0
        ? findOwnedGarmentsMatchingAdviceItem(garments, target, null)
        : [];

    const labelWithArticle = target?.plural
      ? labelPhrase
      : `${/^[aeiou]/i.test(labelPhrase) ? 'an' : 'a'} ${labelPhrase}`;
    const ownershipNote =
      ownedExact.length > 0
        ? `You own ${ownedExact[0].name} in your wardrobe.`
        : ownedAnyColor.length > 0
          ? `You do not have ${labelWithArticle} in your wardrobe, though you own ${ownedAnyColor[0].name}.`
          : `You do not currently have ${labelWithArticle} saved in your wardrobe.`;

    // Cap / hat advice
    if (target && ['cap', 'hat', 'beanie'].includes(target.term)) {
      const formalOccasion = ['Formal', 'Interview', 'Office', 'Wedding'].includes(effectiveOccasion);
      if (formalOccasion) {
        return `I would skip a ${target.label} for ${outfitDesc} since ${effectiveOccasion.toLowerCase()} settings look sharper without casual headwear. ${ownershipNote}`;
      }
      const suggestedTone = pickRecommendedAccentColor(items);
      return `Yes, a ${target.label} suits ${outfitDesc} well for a relaxed ${effectiveOccasion.toLowerCase()} vibe. A ${suggestedTone} ${target.label} keeps the colour palette cohesive without clashing. ${ownershipNote}`;
    }

    // Hoodie advice
    if (target?.term === 'hoodie') {
      const formalOccasion = ['Formal', 'Interview', 'Office', 'Wedding'].includes(effectiveOccasion);
      if (formalOccasion) {
        return `A hoodie would feel too casual for ${effectiveOccasion.toLowerCase()} compared to ${outfitDesc}. Stick with structured tops or a blazer for this setting. ${ownershipNote}`;
      }
      const weatherNote =
        liveWeather?.ok && (liveWeather.flags?.isHot || (liveWeather.feelsLikeC ?? 25) >= 29)
          ? ` However, at ${Math.round(liveWeather.feelsLikeC ?? liveWeather.temperatureC)}°C, a hoodie may feel too warm outdoors.`
          : '';
      return `Yes, a hoodie works well for a relaxed ${effectiveOccasion.toLowerCase()} or college look and layers comfortably over basics.${weatherNote} ${ownershipNote}`;
    }

    // Color + Shoe advice (e.g. "Will white shoes look good?", "What about white shoes?")
    if (target?.role === 'shoes' || (!target && color)) {
      const outfitColors = [...new Set(items.map((i) => i?.garment?.color).filter(Boolean))];
      const paletteText = outfitColors.length > 0 ? outfitColors.join(' and ') : 'your current pieces';
      const isWhiteShoes = color === 'white' && target?.role === 'shoes';
      const formalSetting = ['Formal', 'Interview', 'Wedding'].includes(effectiveOccasion);

      if (isWhiteShoes && formalSetting) {
        return `For ${effectiveOccasion.toLowerCase()}, ${paletteText} pairs much better with dark dress shoes (black or brown leather) than bright white shoes, which read casual. ${ownershipNote}`;
      }
      if (isWhiteShoes) {
        return `Yes—white shoes look sharp with ${outfitDesc}, giving a clean, bright contrast against ${paletteText} while keeping the ${effectiveOccasion.toLowerCase()} look balanced. ${ownershipNote}`;
      }
      return `${toTitleCaseWords(labelPhrase)} pairs cleanly with ${paletteText} in ${outfitDesc}${formalSetting && target?.term === 'sneakers' ? '—just keep it clean-minimal if the setting leans formal' : ''}. ${ownershipNote}`;
    }

    return `${toTitleCaseWords(labelPhrase)} complements ${outfitDesc}${['Formal', 'Interview', 'Office'].includes(effectiveOccasion) ? ' as long as the silhouette stays clean and tailored' : ''}. ${ownershipNote}`;
  }

  // 6. Look critique ("Is this too much?", "Will it look good?", "Should I change it?")
  if (advice.kind === 'look_critique') {
    if (advice.subtype === 'too_much') {
      const casualWithBlazer =
        ['Casual', 'College'].includes(effectiveOccasion) &&
        items.some((i) => /blazer/i.test(`${i?.garment?.name || ''} ${i?.garment?.category || ''}`));
      if (casualWithBlazer) {
        return `${outfitDesc} leans slightly dressed-up for ${effectiveOccasion.toLowerCase()} because of the blazer—drop the outerwear if you want something more laid-back, or keep it for smart casual.`;
      }
      return `No, ${outfitDesc} is not too much—the pieces and colours stay well-balanced for ${effectiveOccasion.toLowerCase()}.`;
    }

    if (advice.subtype === 'should_change') {
      if (activeOutfit?.title?.includes('Closest Available')) {
        return `${outfitDesc} is currently a closest-available fallback for ${effectiveOccasion.toLowerCase()}, so adding missing essentials below or picking a specific preference (like "Make it more casual" or "Suggest another option") could improve it.`;
      }
      return `No changes needed—${outfitDesc} already fits your ${effectiveOccasion.toLowerCase()} preferences cleanly. Tell me if you want to adjust formality, swap colours, or see another option.`;
    }

    return `Yes, ${outfitDesc} works cohesively for ${effectiveOccasion.toLowerCase()}, with balanced proportions and colour harmony across your pieces.`;
  }

  // 7. "Anything else?"
  const missingList = activeOutfit?.missingItems || [];
  if (missingList.length > 0) {
    return `For ${outfitDesc}, the remaining items to round out the look are ${missingList
      .map((m) => m.label.toLowerCase())
      .join(', ')}. ${liveWeather?.ok ? `Weather in ${liveWeather.location?.label || 'your area'} (${Math.round(liveWeather.feelsLikeC ?? liveWeather.temperatureC)}°C) is also factored in.` : 'Otherwise, the base outfit is ready to wear.'}`.trim();
  }
  return `No—${outfitDesc} already covers everything essential from your wardrobe for ${effectiveOccasion.toLowerCase()}.`;
};

const REQUIREABLE_MULTIWORD_TERMS = [
  'formal shoes',
  'dress shoes',
  'running shoes',
  'training shoes',
  'pocket square',
  'track pants',
];

const REQUIREABLE_CATEGORY_TERMS = [
  'blazer',
  'jacket',
  'coat',
  'cardigan',
  'waistcoat',
  'sweater',
  'hoodie',
  'shirt',
  't-shirt',
  'tee',
  'polo',
  'blouse',
  'trousers',
  'pants',
  'chinos',
  'jeans',
  'trackpants',
  'joggers',
  'sweatpants',
  'shorts',
  'oxfords',
  'oxford',
  'loafers',
  'loafer',
  'derbies',
  'derby',
  'brogues',
  'brogue',
  'sneakers',
  'sneaker',
  'boots',
  'boot',
  'sandals',
  'sandal',
  'heels',
  'heel',
  'shoes',
  'traditional',
  'kurta',
  'sherwani',
  'saree',
  'accessories',
  'accessory',
  'tie',
  'watch',
  'belt',
  'bag',
  'socks',
  'sock',
  'cap',
  'beanie',
  'gloves',
  'glove',
  'muffler',
  'scarf',
  'umbrella',
  'sunglasses',
];

const CATEGORY_SYNONYMS = {
  tee: 't-shirt',
  pants: 'trousers',
  accessory: 'accessories',
  sock: 'socks',
  glove: 'gloves',
  'dress shoes': 'formal shoes',
  'track pants': 'trackpants',
  oxford: 'oxfords',
  loafer: 'loafers',
  derby: 'derbies',
  brogue: 'brogues',
  sneaker: 'sneakers',
  boot: 'boots',
  sandal: 'sandals',
  heel: 'heels',
};

const REQUESTED_SLOT_OVERRIDES = {
  'formal shoes': 'shoes',
  'dress shoes': 'shoes',
  'running shoes': 'shoes',
  'training shoes': 'shoes',
  'pocket square': 'accessory',
  accessories: 'accessory',
  accessory: 'accessory',
  socks: 'accessory',
  cap: 'accessory',
  beanie: 'accessory',
  gloves: 'accessory',
  muffler: 'accessory',
  scarf: 'accessory',
  umbrella: 'accessory',
  sunglasses: 'accessory',
};

const REQUESTED_LABEL_OVERRIDES = {
  't-shirt': 'T-shirt',
  'formal shoes': 'Formal Dress Shoes',
  'running shoes': 'Running Shoes',
  'training shoes': 'Training Shoes',
  'pocket square': 'Pocket Square',
  trackpants: 'Trackpants',
};

const toTitleCaseWords = (value) =>
  String(value || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const resolveRequestedSlot = (term) => {
  const normalized = normalizeText(term);
  if (REQUESTED_SLOT_OVERRIDES[normalized]) {
    return REQUESTED_SLOT_OVERRIDES[normalized];
  }
  const role = getGarmentRole(normalized);
  return role && role !== 'other' ? role : 'accessory';
};

const formatRequestedItemLabel = (term, colorModifier = null) => {
  const normalized = normalizeText(term);
  const baseLabel =
    REQUESTED_LABEL_OVERRIDES[normalized] || toTitleCaseWords(normalized);
  if (colorModifier) {
    return `${toTitleCaseWords(colorModifier)} ${baseLabel}`;
  }
  return baseLabel;
};

const extractNegatedAndPositiveColors = (lower) => {
  const avoidColors = [];
  let strippedLower = lower;

  const negationPattern =
    /\b(?:avoid|no|not|without|exclude|skip|drop|dislike|hate|don't\s+(?:use|wear|include|want))\b([^.!?;]*)/gi;

  strippedLower = lower.replace(negationPattern, (fullMatch, clause) => {
    for (const color of COLOR_KEYWORDS) {
      if (matchesKeyword(clause, color)) {
        const canonical = color === 'dark' ? 'black' : color;
        if (!avoidColors.includes(canonical)) {
          avoidColors.push(canonical);
        }
      }
    }
    return ' ';
  });

  const preferredColors = [];
  for (const color of COLOR_KEYWORDS) {
    if (matchesKeyword(strippedLower, color)) {
      const canonical = color === 'dark' ? 'black' : color;
      if (!preferredColors.includes(canonical)) {
        preferredColors.push(canonical);
      }
    }
  }

  return { avoidColors, preferredColors, strippedLower };
};

const extractRequiredAndExcludedCategories = (lower, garments = []) => {
  const requiredCategories = [];
  const removedCategories = [];
  const requiredGarmentIds = [];
  const availabilityChecks = [];
  const requestedColorsByCategory = {};

  const allTermChoices = [
    ...REQUIREABLE_MULTIWORD_TERMS,
    ...REQUIREABLE_CATEGORY_TERMS,
  ]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');

  const removePattern = new RegExp(
    `\\b(?:no|without|avoid|remove|drop|skip)\\s+(?:a\\s+|an\\s+|my\\s+|the\\s+)?(${allTermChoices})\\b`,
    'gi'
  );
  let match;
  while ((match = removePattern.exec(lower)) !== null) {
    const rawMatched = normalizeText(match[1]);
    const canonical = CATEGORY_SYNONYMS[rawMatched] || rawMatched;
    if (!removedCategories.includes(canonical)) {
      removedCategories.push(canonical);
    }
  }

  const availabilityPattern =
    /\b(?:do\s+i\s+(?:have|own)|have\s+i\s+got|are\s+there)\s+(?:any\s+|a\s+|an\s+|my\s+)?([^.!?;]+)/gi;
  let availabilityClause = '';
  while ((match = availabilityPattern.exec(lower)) !== null) {
    availabilityClause += ` ${match[1]}`;
  }

  // Strip pure informational availability queries unless the query also carries explicit outfit/wear/buy intent
  const availabilityHasOutfitIntent =
    /\b(?:for\s+(?:this|the|my)\s+(?:outfit|look)|to\s+(?:wear|pair|add|use|buy)|can\s+i\s+wear|should\s+i\s+(?:wear|buy))\b/i.test(
      availabilityClause
    );

  const textForIncludeExtraction = availabilityHasOutfitIntent
    ? lower
    : lower.replace(availabilityPattern, ' ');

  const includeTrigger =
    /\b(?:use|wear|include|keep|with|add|pair(?:\s+with)?|need|buy|shop(?:\s+for)?|find|want(?:\s+to\s+(?:wear|use|include|add|pair|buy|get|find))?)\s+(?:a\s+|an\s+|my\s+|the\s+)?([^.!?;]+)/gi;
  let includeClause = '';
  while ((match = includeTrigger.exec(textForIncludeExtraction)) !== null) {
    includeClause += ` ${match[1]}`;
  }

  const cleanIncludeClause = includeClause.trim();
  const cleanAvailabilityClause = availabilityClause.trim();

  if (cleanIncludeClause) {
    // Check specific owned garment name match first
    for (const g of garments) {
      const gName = normalizeText(g?.name);
      if (gName && gName.length >= 4 && cleanIncludeClause.includes(gName) && g?._id) {
        requiredGarmentIds.push(String(g._id));
      }
    }

    // Capture explicit "<color> <item>" modifiers from user's positive requirement clause
    const colorRegexPart = COLOR_KEYWORDS.filter((c) => c !== 'dark')
      .map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    const colorItemPattern = new RegExp(
      `\\b(${colorRegexPart})\\s+(${allTermChoices})\\b`,
      'gi'
    );
    while ((match = colorItemPattern.exec(cleanIncludeClause)) !== null) {
      const colorTerm = normalizeText(match[1]);
      const rawCat = normalizeText(match[2]);
      const canonical = CATEGORY_SYNONYMS[rawCat] || rawCat;
      if (colorTerm && canonical && !requestedColorsByCategory[canonical]) {
        requestedColorsByCategory[canonical] = colorTerm;
      }
    }

    // Match multi-word footwear/accessory terms before single words ("formal shoes" before "shoes")
    let remainingClause = cleanIncludeClause;
    for (const multi of REQUIREABLE_MULTIWORD_TERMS) {
      if (matchesKeyword(remainingClause, multi)) {
        const canonical = CATEGORY_SYNONYMS[multi] || multi;
        if (!requiredCategories.includes(canonical) && !removedCategories.includes(canonical)) {
          requiredCategories.push(canonical);
        }
        remainingClause = remainingClause.replace(new RegExp(multi, 'gi'), ' ');
      }
    }

    for (const rawTerm of REQUIREABLE_CATEGORY_TERMS) {
      if (matchesKeyword(remainingClause, rawTerm)) {
        const canonical = CATEGORY_SYNONYMS[rawTerm] || rawTerm;
        if (!requiredCategories.includes(canonical) && !removedCategories.includes(canonical)) {
          requiredCategories.push(canonical);
        }
      }
    }
  }

  if (cleanAvailabilityClause) {
    let remainingAvail = cleanAvailabilityClause;
    for (const multi of REQUIREABLE_MULTIWORD_TERMS) {
      if (matchesKeyword(remainingAvail, multi)) {
        const canonical = CATEGORY_SYNONYMS[multi] || multi;
        availabilityChecks.push(canonical);
        remainingAvail = remainingAvail.replace(new RegExp(multi, 'gi'), ' ');
      }
    }
    for (const rawTerm of REQUIREABLE_CATEGORY_TERMS) {
      if (matchesKeyword(remainingAvail, rawTerm)) {
        const canonical = CATEGORY_SYNONYMS[rawTerm] || rawTerm;
        availabilityChecks.push(canonical);
      }
    }
  }

  return {
    requiredCategories,
    removedCategories,
    requiredGarmentIds,
    availabilityChecks: [...new Set(availabilityChecks)],
    requestedColorsByCategory,
  };
};

const detectAnotherOptionRequest = (lower) => {
  if (
    /\b(?:what\s+other\s+(?:options|outfits|looks|combinations)\b|are\s+there\s+(?:other|any\s+other|more)\s+(?:options|outfits|looks|combinations)\b|any\s+other\s+(?:options|outfits|looks|combinations)\b)/i.test(
      lower
    )
  ) {
    return false;
  }

  return [
    'another option',
    'another outfit',
    'another look',
    'different option',
    'different outfit',
    'different look',
    'next option',
    'next look',
    'show another',
    'suggest another',
    'try another',
    'something else',
    'other option',
  ].some((phrase) => lower.includes(phrase));
};

const detectFormalityChange = (lower, currentOccasion) => {
  if (
    ['less formal', 'more casual', 'casual instead', 'tone it down', 'more relaxed'].some(
      (p) => lower.includes(p)
    )
  ) {
    if (currentOccasion === 'Formal' || currentOccasion === 'Interview') {
      return { occasion: 'Casual', formalityShift: 'down' };
    }
    return { occasion: 'Casual', formalityShift: 'down' };
  }

  if (
    ['more formal', 'dressier', 'dress up', 'more professional', 'sharper'].some(
      (p) => lower.includes(p)
    )
  ) {
    if (currentOccasion === 'Office') {
      return { occasion: 'Formal', formalityShift: 'up' };
    }
    if (['Casual', 'College', 'Gym', 'Other', 'Party'].includes(currentOccasion)) {
      return { occasion: 'Formal', formalityShift: 'up' };
    }
    return { occasion: currentOccasion || 'Formal', formalityShift: 'up' };
  }

  return { occasion: null, formalityShift: null };
};

const detectConflictingOccasions = (lower) => {
  const matchedOccasions = new Set();
  for (const matcher of CONTEXT_MATCHERS) {
    if (matcher.recognizedContext === 'office-party' && matcher.test?.(lower)) {
      return [];
    }
    const matched = matcher.test
      ? matcher.test(lower)
      : matcher.words.some((w) => matchesKeyword(lower, w));
    if (matched) {
      matchedOccasions.add(matcher.occasion);
    }
  }
  matchedOccasions.delete('Other');

  if (matchedOccasions.size <= 1) return [];

  // Explicit choice connectors ("casual or formal", "office vs party") are ambiguous
  const hasChoiceConnector = /\b(?:or|either|vs|versus)\b|\//i.test(lower);
  if (hasChoiceConnector) {
    return [...matchedOccasions];
  }

  // Adjectival style modifiers ("casual college outfit", "formal office meeting")
  // are NOT conflicts unless paired across truly incompatible events
  const eventOccasions = [...matchedOccasions].filter(
    (occ) => occ !== 'Casual' && occ !== 'Formal'
  );
  if (eventOccasions.length <= 1) {
    return [];
  }

  return [...matchedOccasions];
};

const garmentMatchesRequestedCategory = (garment, term) => {
  if (!garment) return false;
  const eff = resolveEffectiveCategory(garment);
  const name = normalizeText(garment?.name);
  const normalizedTerm = normalizeText(term);

  if (normalizedTerm === 'formal shoes') {
    return isFormalShoe(garment);
  }
  if (normalizedTerm === 'tie') {
    return getAccessoryKind(garment) === 'tie';
  }
  if (normalizedTerm === 'watch') {
    return getAccessoryKind(garment) === 'watch';
  }
  if (normalizedTerm === 'pocket square') {
    return getAccessoryKind(garment) === 'pocket-square';
  }
  if (normalizedTerm === 'belt') {
    return getAccessoryKind(garment) === 'belt';
  }
  const garmentRole = getGarmentRole(garment);
  const targetSlot = resolveRequestedSlot(normalizedTerm);
  if (garmentRole !== 'other' && targetSlot && garmentRole !== targetSlot) {
    return false;
  }

  if (normalizedTerm === 'oxfords') {
    return garmentRole === 'shoes' && (eff === 'oxfords' || /\boxfords?\b/i.test(name));
  }
  if (normalizedTerm === 'loafers') {
    return garmentRole === 'shoes' && (eff === 'loafers' || /\bloafers?\b/i.test(name));
  }
  if (normalizedTerm === 'derbies') {
    return garmentRole === 'shoes' && (eff === 'derbies' || /\bderb(?:y|ies)\b/i.test(name));
  }
  if (normalizedTerm === 'brogues') {
    return garmentRole === 'shoes' && (eff === 'brogues' || /\bbrogues?\b/i.test(name));
  }
  if (normalizedTerm === 'sneakers') {
    return garmentRole === 'shoes' && (eff === 'sneakers' || /\bsneakers?\b/i.test(name));
  }
  if (normalizedTerm === 'boots') {
    return garmentRole === 'shoes' && (eff === 'boots' || /\bboots?\b/i.test(name));
  }
  if (normalizedTerm === 'sandals') {
    return garmentRole === 'shoes' && (eff === 'sandals' || /\bsandals?\b/i.test(name));
  }
  if (normalizedTerm === 'heels') {
    return garmentRole === 'shoes' && (eff === 'heels' || /\bheels?\b/i.test(name));
  }
  if (normalizedTerm === 'shoes') {
    return garmentRole === 'shoes';
  }
  if (normalizedTerm === 'blazer') {
    return garmentRole === 'outerwear' && (eff === 'blazer' || /\bblazer\b/i.test(name));
  }
  if (normalizedTerm === 'coat') {
    return garmentRole === 'outerwear' && (eff === 'coat' || /\bcoat\b/i.test(name));
  }
  if (eff === normalizedTerm) return true;
  if (normalizedTerm === 'jacket' && (eff === 'blazer' || eff === 'coat')) {
    return /\bjacket\b/i.test(name) || eff === 'jacket';
  }
  if (normalizedTerm === 'traditional' && (eff === 'traditional' || eff === 'kurta')) {
    return true;
  }
  if (normalizedTerm === 'kurta' && (/\bkurta\b/i.test(name) || eff === 'traditional')) {
    return true;
  }
  return matchesKeyword(name, normalizedTerm);
};

const garmentMatchesCategoryAndColor = (garment, term, colorModifier = null) => {
  if (!garmentMatchesRequestedCategory(garment, term)) return false;
  if (!colorModifier) return true;
  const targetColor = normalizeText(colorModifier);
  const tokens = extractColorTokens(garment?.color);
  return tokens.includes(targetColor) || normalizeText(garment?.color).includes(targetColor);
};

const candidateMatchesCategoryOrGarment = (candidate, term, requiredGarmentIds = []) => {
  const items = candidate?.items || [];
  if (requiredGarmentIds.length > 0) {
    const candidateIds = new Set(items.map((i) => String(i?.garment?._id || '')));
    if (requiredGarmentIds.some((id) => candidateIds.has(String(id)))) {
      return true;
    }
  }
  const normalizedTerm = normalizeText(term);
  return items.some((item) => {
    const slot = normalizeText(item?.slot);
    if (slot === normalizedTerm && normalizedTerm !== 'formal shoes') return true;
    return garmentMatchesRequestedCategory(item?.garment, normalizedTerm);
  });
};

const outfitContainsAvoidedColor = (candidate, avoidColors = []) => {
  if (!avoidColors || avoidColors.length === 0) return false;
  const avoidSet = new Set(avoidColors.map((c) => normalizeText(c)));
  return (candidate?.items || []).some((item) => {
    const tokens = extractColorTokens(item?.garment?.color);
    return tokens.some((token) => avoidSet.has(token));
  });
};

const parseExplicitSeasonReset = (lower) =>
  ['all season', 'all-season', 'any season', 'clear season'].some((p) =>
    lower.includes(p)
  );

/**
 * Deterministic multi-turn follow-up state resolver.
 * Preserves existing conversation context unless explicitly changed or overridden.
 */
export const resolveFollowUpConversationState = ({
  prompt = '',
  explicitOccasion = null,
  previousState = null,
  garments = [],
}) => {
  const lower = normalizeText(prompt);
  const prevOccasion = previousState?.currentOccasion || null;
  const prevSeason = previousState?.currentSeason || null;
  const prevConstraints = {
    preferredColors: [...(previousState?.constraints?.preferredColors || [])],
    avoidColors: [...(previousState?.constraints?.avoidColors || [])],
    requiredCategories: [...(previousState?.constraints?.requiredCategories || [])],
    requiredGarmentIds: [
      ...(previousState?.constraints?.requiredGarmentIds || []).map(String),
    ],
    excludedGarmentIds: [
      ...(previousState?.constraints?.excludedGarmentIds || []).map(String),
    ],
    excludedCombinationKeys: [
      ...(previousState?.constraints?.excludedCombinationKeys || []),
    ],
    formalityShift: previousState?.constraints?.formalityShift || null,
  };

  // Explicit clarification button press
  if (explicitOccasion && SUPPORTED_OCCASIONS.includes(explicitOccasion)) {
    return {
      clarificationRequired: false,
      clarificationReason: null,
      occasion: explicitOccasion,
      recognizedContext: null,
      occasionSupported: true,
      season: prevSeason,
      weatherContext: null,
      wantsAnotherOption: false,
      constraints: prevConstraints,
      changedFields: ['occasion'],
    };
  }

  const unsupportedActivity = UNSUPPORTED_ACTIVITIES.find((w) =>
    matchesKeyword(lower, w)
  );
  if (unsupportedActivity) {
    return {
      clarificationRequired: true,
      clarificationReason: 'unsupported',
      occasion: prevOccasion || 'Other',
      recognizedContext: unsupportedActivity,
      occasionSupported: false,
      season: prevSeason,
      weatherContext: null,
      wantsAnotherOption: false,
      constraints: prevConstraints,
      changedFields: [],
    };
  }

  // Conflicting occasions in the same follow-up prompt ask cleanly rather than guessing
  const conflictingOccasions = detectConflictingOccasions(lower);
  const isInsteadOverride = ['instead', 'rather', 'switch to', 'change to'].some((p) =>
    lower.includes(p)
  );
  if (conflictingOccasions.length > 1 && !isInsteadOverride) {
    return {
      clarificationRequired: true,
      clarificationReason: 'conflicting-occasions',
      clarificationOptions: conflictingOccasions,
      occasion: prevOccasion || 'Other',
      recognizedContext: null,
      occasionSupported: true,
      season: prevSeason,
      weatherContext: null,
      wantsAnotherOption: false,
      constraints: prevConstraints,
      changedFields: [],
    };
  }

  const { avoidColors, preferredColors, strippedLower } =
    extractNegatedAndPositiveColors(lower);
  const {
    requiredCategories,
    removedCategories,
    requiredGarmentIds,
    availabilityChecks,
    requestedColorsByCategory,
  } = extractRequiredAndExcludedCategories(lower, garments);
  const wantsAnotherOption = detectAnotherOptionRequest(lower);
  const dailyWeather = parseDailyWeatherIntent(lower);
  const weatherFollowUp = detectWeatherFollowUpQuery(lower);
  const formalityChange = detectFormalityChange(lower, prevOccasion || 'Casual');

  // Recognize styling advice / evaluation questions BEFORE any constraint mutation or outfit rebuild,
  // while preserving explicit modification commands ("Make it more formal", "Avoid black", "Use my jacket").
  const isExplicitCommandOrConstraint = Boolean(
    wantsAnotherOption ||
      formalityChange.formalityShift ||
      avoidColors.length > 0 ||
      removedCategories.length > 0 ||
      requiredGarmentIds.length > 0 ||
      availabilityChecks.length > 0 ||
      /\b(?:use\s+my|include\s+(?:a|an|my)|make\s+it\s+(?:suitable|good)\s+for|switch\s+to|change\s+to|instead)\b/i.test(
        lower
      )
  );
  if (!isExplicitCommandOrConstraint && !weatherFollowUp && !dailyWeather.isDailyQuery) {
    const stylingAdvice = detectStylingAdviceQuestion(prompt, previousState);
    if (stylingAdvice) {
      return {
        clarificationRequired: false,
        clarificationReason: null,
        conversationalOnly: true,
        conversationalKind: `advice-${stylingAdvice.kind}`,
        stylingAdvice,
        occasion: prevOccasion || null,
        recognizedContext: null,
        occasionSupported: true,
        season: prevSeason,
        weatherContext: null,
        wantsAnotherOption: false,
        constraints: prevConstraints,
        changedFields: [],
      };
    }
  }

  const { weatherContext, seasonHint } = parseWeatherAndSeasonContext(lower);
  const resetSeason = parseExplicitSeasonReset(lower);

  // Prevent "formal shoes" from hijacking existing occasion context into 'Formal'
  const occasionMatchText = strippedLower.replace(/\b(?:formal|dress)\s+shoes\b/gi, ' shoes ');

  // Check explicit context matcher on non-negated text (unless overridden by formalityShift)
  let matchedOccasion = null;
  let recognizedContext = null;
  let occasionSupported = true;
  if (formalityChange.occasion) {
    matchedOccasion = formalityChange.occasion;
  } else {
    for (const matcher of CONTEXT_MATCHERS) {
      const matched = matcher.test
        ? matcher.test(occasionMatchText)
        : matcher.words.some((w) => matchesKeyword(occasionMatchText, w));
      if (matched) {
        matchedOccasion = matcher.occasion;
        recognizedContext = matcher.recognizedContext;
        occasionSupported = matcher.occasionSupported;
        break;
      }
    }
  }

  // Detect purely ambiguous follow-ups with zero actionable constraint changes
  const hasAnySignal = Boolean(
    matchedOccasion ||
      seasonHint ||
      weatherContext ||
      dailyWeather.isDailyQuery ||
      weatherFollowUp ||
      resetSeason ||
      avoidColors.length > 0 ||
      preferredColors.length > 0 ||
      requiredCategories.length > 0 ||
      removedCategories.length > 0 ||
      requiredGarmentIds.length > 0 ||
      availabilityChecks.length > 0 ||
      wantsAnotherOption
  );

  if (!hasAnySignal) {
    const conversational = detectConversationalPrompt(prompt);
    if (conversational) {
      return {
        clarificationRequired: false,
        clarificationReason: null,
        conversationalOnly: true,
        conversationalKind: conversational.kind,
        conversationalReply: conversational.reply,
        occasion: prevOccasion || null,
        recognizedContext: null,
        occasionSupported: true,
        season: prevSeason,
        weatherContext: null,
        wantsAnotherOption: false,
        constraints: prevConstraints,
        changedFields: [],
      };
    }

    const metaQuestion = detectRecommendationMetaQuestion(prompt, previousState);
    if (metaQuestion) {
      return {
        clarificationRequired: false,
        clarificationReason: null,
        conversationalOnly: true,
        conversationalKind: metaQuestion.kind,
        conversationalReply: metaQuestion.reply,
        occasion: prevOccasion || null,
        recognizedContext: null,
        occasionSupported: true,
        season: prevSeason,
        weatherContext: null,
        wantsAnotherOption: false,
        constraints: prevConstraints,
        changedFields: [],
      };
    }

    return {
      clarificationRequired: true,
      clarificationReason: prevOccasion ? 'ambiguous-followup' : 'ambiguous-initial',
      clarificationOptions: CLARIFICATION_OCCASIONS,
      occasion: prevOccasion || 'Other',
      recognizedContext: null,
      occasionSupported: true,
      season: prevSeason,
      weatherContext: null,
      wantsAnotherOption: false,
      constraints: prevConstraints,
      changedFields: [],
    };
  }

  const changedFields = [];

  // Occasion resolution: keep previous occasion on follow-ups unless explicitly changed
  let nextOccasion = prevOccasion;
  if (matchedOccasion) {
    nextOccasion = matchedOccasion;
    changedFields.push('occasion');
  } else if (!nextOccasion) {
    nextOccasion = 'Casual';
    if (!recognizedContext && weatherContext) {
      recognizedContext = `weather-${weatherContext}`;
    }
  }

  // Season resolution: preserve previous season unless explicitly updated or reset
  let nextSeason = prevSeason;
  if (resetSeason) {
    nextSeason = 'All-Season';
    changedFields.push('season');
  } else if (seasonHint) {
    nextSeason = seasonHint;
    changedFields.push('season');
  }

  // Merge constraints incrementally
  const nextAvoidSet = new Set(prevConstraints.avoidColors);
  const nextPrefSet = new Set(prevConstraints.preferredColors);

  for (const c of avoidColors) {
    nextAvoidSet.add(c);
    nextPrefSet.delete(c);
    changedFields.push(`avoid:${c}`);
  }
  for (const c of preferredColors) {
    nextPrefSet.add(c);
    nextAvoidSet.delete(c);
    changedFields.push(`color:${c}`);
  }

  const nextReqCats = new Set(prevConstraints.requiredCategories);
  for (const r of removedCategories) {
    nextReqCats.delete(r);
  }
  for (const r of requiredCategories) {
    nextReqCats.add(r);
    changedFields.push(`include:${r}`);
  }

  const nextReqIds = new Set(
    requiredGarmentIds.length > 0
      ? requiredGarmentIds
      : prevConstraints.requiredGarmentIds
  );
  if (requiredGarmentIds.length > 0) {
    changedFields.push('garment');
  }

  const nextExcludedCombos = [...prevConstraints.excludedCombinationKeys];
  if (wantsAnotherOption && previousState?.latestRecommendation?.combinationKey) {
    const prevKey = previousState.latestRecommendation.combinationKey;
    if (!nextExcludedCombos.includes(prevKey)) {
      nextExcludedCombos.push(prevKey);
    }
    changedFields.push('another');
  } else if (matchedOccasion && prevOccasion && matchedOccasion !== prevOccasion) {
    // Switching occasion resets session cycling exclusions cleanly
    nextExcludedCombos.length = 0;
  }

  const nextFormalityShift = formalityChange.formalityShift
    ? formalityChange.formalityShift
    : matchedOccasion && matchedOccasion !== prevOccasion
      ? null
      : prevConstraints.formalityShift;

  return {
    clarificationRequired: false,
    clarificationReason: null,
    occasion: nextOccasion,
    recognizedContext,
    occasionSupported,
    season: nextSeason,
    weatherContext,
    dailyWeather,
    weatherFollowUp,
    wantsAnotherOption,
    availabilityChecks,
    requestedColorsByCategory,
    constraints: {
      preferredColors: [...nextPrefSet],
      avoidColors: [...nextAvoidSet],
      requiredCategories: [...nextReqCats],
      requiredGarmentIds: [...nextReqIds],
      excludedGarmentIds: [...(prevConstraints.excludedGarmentIds || [])],
      excludedCombinationKeys: nextExcludedCombos,
      formalityShift: nextFormalityShift,
    },
    changedFields,
  };
};

const mergeLlmIntentIntoConversationState = ({
  llmIntent,
  prompt = '',
  previousState = null,
}) => {
  const prevOccasion = previousState?.currentOccasion || null;
  const prevSeason = previousState?.currentSeason || null;
  const prevConstraints = {
    preferredColors: [...(previousState?.constraints?.preferredColors || [])],
    avoidColors: [...(previousState?.constraints?.avoidColors || [])],
    requiredCategories: [...(previousState?.constraints?.requiredCategories || [])],
    requiredGarmentIds: [
      ...(previousState?.constraints?.requiredGarmentIds || []).map(String),
    ],
    excludedGarmentIds: [
      ...(previousState?.constraints?.excludedGarmentIds || []).map(String),
    ],
    excludedCombinationKeys: [
      ...(previousState?.constraints?.excludedCombinationKeys || []),
    ],
    formalityShift: previousState?.constraints?.formalityShift || null,
  };

  if (llmIntent.clarificationNeeded) {
    return {
      clarificationRequired: true,
      clarificationReason: prevOccasion ? 'ambiguous-followup' : 'ambiguous-initial',
      clarificationQuestion: llmIntent.clarificationQuestion || null,
      clarificationOptions:
        llmIntent.clarificationOptions?.length > 0
          ? llmIntent.clarificationOptions
          : CLARIFICATION_OCCASIONS,
      occasion: prevOccasion || 'Other',
      recognizedContext: null,
      occasionSupported: true,
      season: prevSeason,
      weatherContext: null,
      wantsAnotherOption: false,
      availabilityChecks: llmIntent.availabilityCheckCategories || [],
      constraints: prevConstraints,
      changedFields: [],
    };
  }

  const nextOccasion = llmIntent.occasion || prevOccasion || 'Casual';
  const nextSeason = llmIntent.season || prevSeason || null;

  const nextAvoidSet = new Set(prevConstraints.avoidColors);
  const nextPrefSet = new Set(prevConstraints.preferredColors);
  for (const c of llmIntent.avoidColors || []) {
    nextAvoidSet.add(c);
    nextPrefSet.delete(c);
  }
  for (const c of llmIntent.preferredColors || []) {
    nextPrefSet.add(c);
    nextAvoidSet.delete(c);
  }

  const nextReqCats = new Set(prevConstraints.requiredCategories);
  for (const r of llmIntent.removedCategories || []) {
    nextReqCats.delete(r);
  }
  for (const r of llmIntent.requiredCategories || []) {
    nextReqCats.add(r);
  }

  const nextExcludeIds = new Set(prevConstraints.excludedGarmentIds);
  const nextReqIds = new Set(prevConstraints.requiredGarmentIds);
  for (const id of llmIntent.excludeGarmentIds || []) {
    nextExcludeIds.add(id);
    nextReqIds.delete(id);
  }
  for (const id of llmIntent.pinGarmentIds || []) {
    nextReqIds.add(id);
    nextExcludeIds.delete(id);
  }

  const nextExcludedCombos = [...prevConstraints.excludedCombinationKeys];
  if (
    llmIntent.wantsAnotherOption &&
    previousState?.latestRecommendation?.combinationKey
  ) {
    const prevKey = previousState.latestRecommendation.combinationKey;
    if (!nextExcludedCombos.includes(prevKey)) {
      nextExcludedCombos.push(prevKey);
    }
  } else if (
    llmIntent.occasion &&
    prevOccasion &&
    llmIntent.occasion !== prevOccasion
  ) {
    nextExcludedCombos.length = 0;
  }

  const lowerPrompt = normalizeText(prompt);
  const { weatherContext } = parseWeatherAndSeasonContext(lowerPrompt);
  const { requestedColorsByCategory } = extractRequiredAndExcludedCategories(
    lowerPrompt,
    []
  );

  return {
    clarificationRequired: false,
    clarificationReason: null,
    clarificationQuestion: null,
    occasion: nextOccasion,
    recognizedContext: null,
    occasionSupported: true,
    season: nextSeason,
    weatherContext,
    wantsAnotherOption: Boolean(llmIntent.wantsAnotherOption),
    availabilityChecks: llmIntent.availabilityCheckCategories || [],
    requestedColorsByCategory,
    constraints: {
      preferredColors: [...nextPrefSet],
      avoidColors: [...nextAvoidSet],
      requiredCategories: [...nextReqCats],
      requiredGarmentIds: [...nextReqIds],
      excludedGarmentIds: [...nextExcludeIds],
      excludedCombinationKeys: nextExcludedCombos,
      formalityShift:
        llmIntent.formalityShift ||
        (llmIntent.occasion && prevOccasion && llmIntent.occasion !== prevOccasion
          ? null
          : prevConstraints.formalityShift),
    },
    changedFields: ['llm-interpreted'],
  };
};

const ACCESSORY_KIND_TERMS = [
  'socks',
  'sock',
  'cap',
  'beanie',
  'gloves',
  'muffler',
  'scarf',
  'umbrella',
  'sunglasses',
  'tie',
  'watch',
  'belt',
  'bag',
  'pocket square',
];

const extractAccessoryKind = (value) => {
  const normalized = normalizeText(value);
  return ACCESSORY_KIND_TERMS.find((term) => matchesKeyword(normalized, term)) || null;
};

export const mergeRequestedMissingItems = ({
  baseMissingItems = [],
  garments = [],
  requiredCategories = [],
  requestedColorsByCategory = {},
  occasion = 'Casual',
}) => {
  const merged = Array.isArray(baseMissingItems)
    ? baseMissingItems.map((item) => ({ ...item }))
    : [];

  if (!Array.isArray(requiredCategories) || requiredCategories.length === 0) {
    return merged;
  }

  const occasionLabel = String(occasion || 'Casual').toLowerCase();
  const explicitIndices = new Set();

  for (const rawTerm of requiredCategories) {
    const term = normalizeText(rawTerm);
    if (!term) continue;

    const requestedColor = requestedColorsByCategory?.[term] || null;
    const isOwned = Array.isArray(garments)
      ? garments.some((g) => garmentMatchesCategoryAndColor(g, term, requestedColor))
      : false;
    if (isOwned) {
      continue;
    }

    const slot = resolveRequestedSlot(term);
    const specificLabel = formatRequestedItemLabel(term, requestedColor);
    const normalizedSpecificLabel = normalizeText(specificLabel);
    const reason = `You explicitly requested ${specificLabel.toLowerCase()} for this ${occasionLabel} look, and no matching piece was found in your wardrobe.`;

    // Avoid duplicating an already-present item covering the same request or generic slot fallback
    let matchIndex = merged.findIndex((existing, idx) => {
      if (existing?.slot !== slot) return false;
      const existingLabelNorm = normalizeText(existing.label);
      if (
        existingLabelNorm === normalizedSpecificLabel ||
        existingLabelNorm.includes(normalizedSpecificLabel) ||
        normalizedSpecificLabel.includes(existingLabelNorm)
      ) {
        return true;
      }
      if (slot === 'accessory') {
        const reqAccKind = extractAccessoryKind(term);
        const existingAccKind = extractAccessoryKind(existing.label);
        if (explicitIndices.has(idx) && reqAccKind && existingAccKind && reqAccKind !== existingAccKind) {
          return false;
        }
        return !explicitIndices.has(idx) && (!reqAccKind || !existingAccKind || existingAccKind === reqAccKind || existingLabelNorm.includes('&') || existingLabelNorm.includes('/'));
      }
      return !explicitIndices.has(idx);
    });

    if (matchIndex >= 0) {
      merged[matchIndex] = {
        ...merged[matchIndex],
        slot,
        label: specificLabel,
        reason,
        priority: 'high',
        importance: 'essential',
      };
      explicitIndices.add(matchIndex);
    } else {
      merged.push({
        slot,
        label: specificLabel,
        reason,
        priority: 'high',
        importance: 'essential',
      });
      explicitIndices.add(merged.length - 1);
    }
  }

  return merged;
};

const enrichOutfitWithShopping = async (
  outfit,
  occasion,
  profile,
  requestedMissingContext = null,
  weatherAnalysis = null,
  { autoFetchShopping = false } = {}
) => {
  if (!outfit) return null;
  let combinedMissing = requestedMissingContext
    ? mergeRequestedMissingItems({
        baseMissingItems: outfit.missingItems || [],
        garments: requestedMissingContext.garments || [],
        requiredCategories: requestedMissingContext.requiredCategories || [],
        requestedColorsByCategory:
          requestedMissingContext.requestedColorsByCategory || {},
        occasion,
      })
    : outfit.missingItems || [];

  if (weatherAnalysis) {
    const reqCats = new Set(
      (requestedMissingContext?.requiredCategories || []).map((c) => normalizeText(c))
    );
    const cleanedBase = (combinedMissing || []).filter((item) => {
      if (item?.weatherGap) return false;
      const lbl = normalizeText(item?.label || '');
      if (
        (lbl.includes('wool socks') || lbl.includes('regular socks')) &&
        !reqCats.has('socks')
      ) {
        return false;
      }
      return true;
    });
    combinedMissing = mergeWeatherMissingItems(cleanedBase, weatherAnalysis);
  }

  const catalogFetcher =
    autoFetchShopping && process.env.SERPAPI_API_KEY
      ? searchSerpApiShoppingProducts
      : null;

  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    combinedMissing,
    {
      occasion,
      budgetPreference: profile?.budgetPreference || '2000-5000',
      overallBudgetInr: profile?.overallBudgetInr ?? null,
      categoryBudgetsInr: profile?.categoryBudgetsInr ?? null,
      pairedColors: (outfit.items || [])
        .map((i) => i?.garment?.color)
        .filter(Boolean),
      catalogFetcher,
      autoFetched: Boolean(catalogFetcher),
    }
  );
  const reconciled = resolveAuthoritativeOutfitPurchaseState({
    missingItems: enrichedMissing,
    weatherGuidance: weatherAnalysis || null,
    weatherVerified: Boolean(weatherAnalysis),
    occasion,
    pairedColors: (outfit.items || [])
      .map((i) => i?.garment?.color)
      .filter(Boolean),
  });

  const finalMissing =
    reconciled.authoritativeMissingItems.length > enrichedMissing.length
      ? await enrichMissingItemsWithShoppingGuidance(
          reconciled.authoritativeMissingItems,
          {
            occasion,
            budgetPreference: profile?.budgetPreference || '2000-5000',
            overallBudgetInr: profile?.overallBudgetInr ?? null,
            categoryBudgetsInr: profile?.categoryBudgetsInr ?? null,
            pairedColors: (outfit.items || [])
              .map((i) => i?.garment?.color)
              .filter(Boolean),
            catalogFetcher,
          }
        )
      : reconciled.authoritativeMissingItems;

  return {
    ...outfit,
    missingItems: finalMissing,
    purchaseStatus: reconciled.purchaseStatus,
    ...(weatherAnalysis ? { weatherGuidance: weatherAnalysis } : {}),
  };
};

export const reconcilePersistedMissingItems = async ({
  missingItems = [],
  garments = [],
  requiredCategories = [],
  occasion = 'Casual',
  profile = null,
  pairedColors = [],
}) => {
  const merged = mergeRequestedMissingItems({
    baseMissingItems: missingItems,
    garments,
    requiredCategories,
    occasion,
  });

  if (merged.length === 0) {
    return [];
  }

  const allEnriched = merged.every(
    (item) =>
      item &&
      typeof item.buyingTip === 'string' &&
      item.buyingTip.length > 0 &&
      typeof item.searchQuery === 'string' &&
      item.searchQuery.length > 0 &&
      typeof item.requirementType === 'string' &&
      item.catalogIntegration &&
      Array.isArray(item.catalogIntegration.searchLinks)
  );
  if (allEnriched) {
    return merged;
  }

  return enrichMissingItemsWithShoppingGuidance(merged, {
    occasion,
    budgetPreference: profile?.budgetPreference || '2000-5000',
    overallBudgetInr: profile?.overallBudgetInr ?? null,
    categoryBudgetsInr: profile?.categoryBudgetsInr ?? null,
    pairedColors,
  });
};

const filterPoolByConversationConstraints = ({
  initialPool,
  garments,
  occasion,
  constraints,
  availabilityChecks = [],
}) => {
  let pool = initialPool;
  const constraintNotices = [];
  const reqCategorySet = new Set(constraints?.requiredCategories || []);

  for (const term of availabilityChecks) {
    const ownedMatches = garments.filter((g) =>
      garmentMatchesRequestedCategory(g, term)
    );
    if (ownedMatches.length > 0) {
      constraintNotices.push(
        `Yes, you own ${ownedMatches.map((g) => g.name).join(', ')} (${term}) in your wardrobe.`
      );
    } else if (reqCategorySet.has(term)) {
      constraintNotices.push(
        `No, you do not currently have ${term} saved in your wardrobe; consider adding a piece to complete this look.`
      );
    } else {
      constraintNotices.push(
        `No, you do not currently have ${term} saved in your wardrobe.`
      );
    }
  }

  // 1. Apply conversation-level avoided colors without clobbering global preferences
  if ((constraints?.avoidColors || []).length > 0) {
    const filteredNoAvoid = pool.filter(
      (candidate) =>
        !outfitContainsAvoidedColor(candidate, constraints.avoidColors)
    );
    if (filteredNoAvoid.length > 0) {
      pool = filteredNoAvoid;
    } else {
      constraintNotices.push(
        `Note: all currently available ${occasion.toLowerCase()} combinations in your wardrobe include ${constraints.avoidColors.join('/')}, so the closest available fallback is shown.`
      );
    }
  }

  // 2. Apply required garment / category constraint honestly
  const reqCategories = constraints?.requiredCategories || [];
  const reqIds = (constraints?.requiredGarmentIds || []).map(String);
  if (reqCategories.length > 0 || reqIds.length > 0) {
    let filteredByRequirement = pool;
    for (const term of reqCategories) {
      filteredByRequirement = filteredByRequirement.filter((c) =>
        candidateMatchesCategoryOrGarment(c, term, reqIds)
      );
    }

    if (reqIds.length > 0 && filteredByRequirement.length > 0) {
      const matchedAllIds = filteredByRequirement.filter((c) => {
        const candidateIds = new Set(
          (c.items || []).map((i) => String(i?.garment?._id || ''))
        );
        return reqIds.every((id) => candidateIds.has(id));
      });
      if (matchedAllIds.length > 0) {
        filteredByRequirement = matchedAllIds;
      } else {
        filteredByRequirement = filteredByRequirement.filter((c) =>
          candidateMatchesCategoryOrGarment(c, '', reqIds)
        );
      }
    }

    if (filteredByRequirement.length === 0 && reqIds.length > 0) {
      filteredByRequirement = pool.filter((c) =>
        candidateMatchesCategoryOrGarment(c, '', reqIds)
      );
    }

    if (filteredByRequirement.length > 0) {
      pool = filteredByRequirement;
    } else {
      const requestedLabel = reqCategories.join(', ') || 'requested piece';
      const unnotifiedMissing = reqCategories.filter(
        (t) => !availabilityChecks.includes(t)
      );
      if (unnotifiedMissing.length > 0 || reqCategories.length === 0) {
        const ownedMatch =
          reqIds.length > 0 ||
          garments.some((g) =>
            reqCategories.some((t) => garmentMatchesRequestedCategory(g, t))
          );
        constraintNotices.push(
          ownedMatch
            ? `Note: your ${requestedLabel} could not be paired within current ${occasion.toLowerCase()} and filter rules, so your best available alternative is shown.`
            : `Note: you do not currently have ${requestedLabel} in your wardrobe, so the best available alternative is shown instead.`
        );
      }
    }
  }

  // 3. Apply explicit excluded garments ("not that shirt")
  if ((constraints?.excludedGarmentIds || []).length > 0) {
    const excludedIdSet = new Set(constraints.excludedGarmentIds.map(String));
    const filteredWithoutExcluded = pool.filter(
      (c) =>
        !(c.items || []).some((item) =>
          excludedIdSet.has(String(item?.garment?._id || ''))
        )
    );
    if (filteredWithoutExcluded.length > 0) {
      pool = filteredWithoutExcluded;
    } else {
      constraintNotices.push(
        'Note: excluding that piece left no alternative combinations for this occasion, so the closest available wardrobe look is shown.'
      );
    }
  }

  return {
    pool: diversifyRankedCandidates(pool),
    constraintNotices,
  };
};

export const hydrateConversationAlternatives = async ({
  userId = 'default-vybe-user',
  garments = [],
  conversation = null,
  primaryCombinationKey = null,
  profile = null,
  recentKeys = new Set(),
  rejectedKeys = null,
  weatherContext = null,
  limit = 3,
}) => {
  if (!conversation || !Array.isArray(garments) || garments.length === 0) {
    return [];
  }

  const occasion = conversation.currentOccasion || 'Casual';
  const season = conversation.currentSeason || null;
  const activeSeasonHint =
    season && normalizeText(season) !== 'all-season' ? season : null;
  const activeWeather = weatherContext?.ok
    ? weatherContext
    : conversation.lastWeatherContext?.ok
      ? conversation.lastWeatherContext
      : null;
  const constraints = conversation.constraints || {};
  const preferredColors = constraints.preferredColors || [];
  const activeColorHint =
    preferredColors[preferredColors.length - 1] || null;

  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion,
    colorHint: activeColorHint,
    seasonHint: activeSeasonHint,
    weatherContext: activeWeather,
    limit: 30,
  });

  if (ruleResult.outfits.length === 0) {
    return [];
  }

  const personalizedResult = profile
    ? applyPersonalizationToCandidates({
        candidates: ruleResult.outfits,
        profile,
        recentKeys,
        rejectedKeys: rejectedKeys || new Set(),
      })
    : await personalizeOutfitCandidates(userId, ruleResult.outfits);

  const { pool: filteredPool } = filterPoolByConversationConstraints({
    initialPool: personalizedResult.outfits,
    garments,
    occasion,
    constraints,
  });

  const excludedSet = new Set([
    ...(constraints.excludedCombinationKeys || []).map(String),
    ...(primaryCombinationKey ? [String(primaryCombinationKey)] : []),
  ]);

  const unexcluded = filteredPool.filter(
    (candidate) => !excludedSet.has(getCandidateCombinationKey(candidate))
  );
  const altSource =
    unexcluded.length > 0
      ? unexcluded
      : filteredPool.filter(
          (candidate) =>
            !primaryCombinationKey ||
            getCandidateCombinationKey(candidate) !== String(primaryCombinationKey)
        );

  const requestedMissingContext = {
    garments,
    requiredCategories: constraints.requiredCategories || [],
  };

  return Promise.all(
    altSource
      .slice(0, limit)
      .map((alt) => {
        const altWeatherAnalysis = activeWeather?.ok
          ? analyzeWeatherWardrobeNeeds({
              garments,
              outfit: alt,
              weatherContext: activeWeather,
            })
          : null;
        return enrichOutfitWithShopping(
          alt,
          occasion,
          personalizedResult.profile,
          requestedMissingContext,
          altWeatherAnalysis
        );
      })
  );
};

export const handleConversationalStylingTurn = async ({
  userId = 'default-vybe-user',
  garments = [],
  prompt = '',
  explicitOccasion = null,
  previousState = null,
  profile = null,
  recentKeys = new Set(),
  rejectedKeys = null,
  wearHistorySummary = [],
  llmClient = null,
  liveWeather = null,
}) => {
  const normalizedPrompt = normalizeText(prompt);
  const dailyWeatherMeta = parseDailyWeatherIntent(prompt);
  const detectedFollowUp = detectWeatherFollowUpQuery(prompt);
  const isTrivialQuickChip =
    Boolean(explicitOccasion) || normalizedPrompt === 'suggest another option';
  const hasUnsupportedKeyword = UNSUPPORTED_ACTIVITIES.some((w) =>
    matchesKeyword(normalizedPrompt, w)
  );

  const deterministicPreCheck =
    !isTrivialQuickChip && !hasUnsupportedKeyword
      ? resolveFollowUpConversationState({
          prompt,
          explicitOccasion,
          previousState,
          garments,
        })
      : null;
  const isPureConversational = Boolean(deterministicPreCheck?.conversationalOnly);
  const bypassLlmForWeatherTurn = Boolean(
    dailyWeatherMeta.isDailyQuery ||
      detectedFollowUp ||
      deterministicPreCheck?.weatherContext ||
      liveWeather?.ok
  );

  let resolution = isPureConversational ? deterministicPreCheck : null;
  let usedLlmIntent = false;
  let llmAttempted = false;

  if (
    !isTrivialQuickChip &&
    !hasUnsupportedKeyword &&
    !isPureConversational &&
    !bypassLlmForWeatherTurn &&
    (llmClient || isLlmConfigured())
  ) {
    llmAttempted = true;
    const llmIntentResult = await interpretStylingRequestWithLlm({
      userId,
      prompt,
      garments,
      profile,
      previousState,
      wearHistorySummary,
      clientOverride: llmClient,
    });
    if (llmIntentResult.ok && llmIntentResult.intent) {
      resolution = mergeLlmIntentIntoConversationState({
        llmIntent: llmIntentResult.intent,
        prompt,
        previousState,
      });
      usedLlmIntent = true;
    }
  }

  if (!resolution) {
    resolution = resolveFollowUpConversationState({
      prompt,
      explicitOccasion,
      previousState,
      garments,
    });
  }

  if (resolution.conversationalOnly) {
    const persistedWeather =
      previousState?.lastWeatherContext?.ok ? previousState.lastWeatherContext : null;
    const effectiveLiveWeather = liveWeather?.ok ? liveWeather : persistedWeather;
    const hydratedActiveOutfit = hydrateOutfitFromLatestRecommendation({
      previousState,
      garments,
      occasion: resolution.occasion || 'Casual',
    });

    const conversationalWeatherAnalysis =
      hydratedActiveOutfit && effectiveLiveWeather?.ok
        ? analyzeWeatherWardrobeNeeds({
            garments,
            outfit: hydratedActiveOutfit,
            weatherContext: effectiveLiveWeather,
          })
        : hydratedActiveOutfit?.weatherGuidance || null;

    const syncedActiveOutfit = hydratedActiveOutfit
      ? await enrichOutfitWithShopping(
          hydratedActiveOutfit,
          hydratedActiveOutfit.occasion || resolution.occasion || 'Casual',
          profile,
          {
            garments,
            requiredCategories: resolution.constraints?.requiredCategories || [],
          },
          conversationalWeatherAnalysis
        )
      : null;

    const finalReply = resolution.stylingAdvice
      ? buildStylingAdviceReply({
          advice: resolution.stylingAdvice,
          activeOutfit: syncedActiveOutfit || hydratedActiveOutfit,
          garments,
          liveWeather: effectiveLiveWeather,
          occasion: resolution.occasion,
          previousState,
        })
      : resolution.conversationalReply;

    return {
      mode: 'multi-turn-conversational-assistant',
      aiMode: usedLlmIntent
        ? 'llm-grounded'
        : llmAttempted
          ? 'deterministic-fallback'
          : 'deterministic',
      llmModel: usedLlmIntent ? getConfiguredStylingModel() : null,
      weather: effectiveLiveWeather?.ok ? effectiveLiveWeather : null,
      ...(conversationalWeatherAnalysis ? { weatherGuidance: conversationalWeatherAnalysis } : {}),
      intent: {
        occasion: resolution.occasion,
        recognizedContext: null,
        occasionSupported: true,
        isAmbiguous: false,
        clarificationRequired: false,
        conversationalOnly: true,
        colorHint: null,
        weatherContext: null,
        seasonHint: resolution.season,
        timeContext: null,
      },
      clarificationRequired: false,
      clarificationOptions: [],
      reply: finalReply,
      recommendedOutfit: syncedActiveOutfit,
      alternatives: [],
      nextState: {
        currentOccasion: resolution.occasion,
        currentSeason: resolution.season,
        constraints: resolution.constraints,
        lastWeatherContext: effectiveLiveWeather || null,
        latestRecommendation: syncedActiveOutfit
          ? {
              combinationKey: syncedActiveOutfit.combinationKey,
              title: syncedActiveOutfit.title,
              occasion: syncedActiveOutfit.occasion,
              score: syncedActiveOutfit.score,
              garmentIds: (syncedActiveOutfit.items || []).map((i) => i.garment._id),
              missingItems: syncedActiveOutfit.missingItems,
            }
          : previousState?.latestRecommendation || null,
      },
      constraintNotices: [],
    };
  }

  if (resolution.clarificationRequired) {
    let reply;
    if (!resolution.occasionSupported && resolution.recognizedContext) {
      reply = `VYBE recognized "${resolution.recognizedContext}", which does not have dedicated occasion rules yet. Please choose one of the supported occasions below so I can suggest the closest match from your wardrobe.`;
    } else if (resolution.clarificationQuestion) {
      reply = resolution.clarificationQuestion;
    } else if (resolution.clarificationReason === 'conflicting-occasions') {
      reply =
        'You mentioned more than one occasion. Which one should I prioritize for this look?';
    } else if (resolution.clarificationReason === 'ambiguous-followup') {
      reply = `I want to keep your ${resolution.occasion.toLowerCase()} context accurate, but I didn't catch a specific change. Try saying things like "make it more formal", "avoid black", "use my jacket", "make it suitable for winter", or pick an occasion below:`;
    } else {
      reply =
        'Your request could fit more than one occasion. Please choose an occasion below so I can tailor an outfit from your wardrobe.';
    }

    return {
      mode: 'multi-turn-deterministic-assistant',
      aiMode: usedLlmIntent
        ? 'llm-grounded'
        : llmAttempted
          ? 'deterministic-fallback'
          : 'deterministic',
      llmModel: usedLlmIntent ? getConfiguredStylingModel() : null,
      intent: {
        occasion: resolution.occasion,
        recognizedContext: resolution.recognizedContext,
        occasionSupported: resolution.occasionSupported,
        isAmbiguous: true,
        clarificationRequired: true,
        colorHint: resolution.constraints.preferredColors[0] || null,
        weatherContext: null,
        seasonHint: resolution.season,
        timeContext: null,
      },
      clarificationRequired: true,
      clarificationOptions:
        resolution.clarificationOptions || CLARIFICATION_OCCASIONS,
      reply,
      recommendedOutfit: null,
      alternatives: [],
      nextState: {
        currentOccasion: resolution.occasion,
        currentSeason: resolution.season,
        constraints: resolution.constraints,
      },
      constraintNotices: [],
    };
  }

  const activeColorHint =
    resolution.constraints.preferredColors[
      resolution.constraints.preferredColors.length - 1
    ] || null;
  const activeSeasonHint =
    resolution.season && normalizeText(resolution.season) !== 'all-season'
      ? resolution.season
      : null;

  const persistedWeather =
    previousState?.lastWeatherContext?.ok ? previousState.lastWeatherContext : null;
  const effectiveLiveWeather = liveWeather?.ok ? liveWeather : persistedWeather;

  const isWeatherTurn = Boolean(
    effectiveLiveWeather?.ok ||
      dailyWeatherMeta.isDailyQuery ||
      detectedFollowUp ||
      resolution.weatherContext
  );
  const activeWeatherContext = effectiveLiveWeather?.ok
    ? effectiveLiveWeather
    : isWeatherTurn
      ? buildSyntheticWeatherFromIntent(
          resolution.weatherContext ||
            (normalizeText(resolution.season) === 'winter'
              ? 'cold'
              : normalizeText(resolution.season) === 'monsoon'
                ? 'rain'
                : normalizeText(resolution.season) === 'summer'
                  ? 'hot'
                  : null),
          prompt
        )
      : null;

  if (detectedFollowUp) {
    let targetOutfit = hydrateOutfitFromLatestRecommendation({
      previousState,
      garments,
      occasion: resolution.occasion || 'Casual',
    });

    const ruleFallback = generateRuleBasedCandidates(garments, {
      occasion: resolution.occasion || 'Casual',
      colorHint: activeColorHint,
      seasonHint: activeSeasonHint,
      weatherContext: activeWeatherContext,
      limit: 6,
    });

    if (!targetOutfit && ruleFallback.outfits.length > 0) {
      targetOutfit = ruleFallback.outfits[0];
    }

    const followUpWeather =
      activeWeatherContext || buildSyntheticWeatherFromIntent(null, prompt);
    const followUpAnalysis = followUpWeather
      ? analyzeWeatherWardrobeNeeds({
          garments,
          outfit: targetOutfit,
          weatherContext: followUpWeather,
        })
      : null;

    const shouldAutoFetchShopping =
      detectedFollowUp.kind === 'show_missing_products';

    const enrichedFollowUpOutfit = targetOutfit
      ? await enrichOutfitWithShopping(
          targetOutfit,
          targetOutfit.occasion || resolution.occasion || 'Casual',
          profile,
          {
            garments,
            requiredCategories: resolution.constraints?.requiredCategories || [],
          },
          followUpAnalysis,
          { autoFetchShopping: shouldAutoFetchShopping }
        )
      : null;

    const replyText = formatWeatherFollowUpReply({
      followUp: detectedFollowUp,
      weatherContext: followUpWeather,
      weatherAnalysis: followUpAnalysis,
      outfit: enrichedFollowUpOutfit,
      garments,
    });

    return {
      mode: 'multi-turn-deterministic-assistant',
      aiMode: 'deterministic',
      llmModel: null,
      weather: effectiveLiveWeather?.ok ? effectiveLiveWeather : null,
      weatherFallback:
        liveWeather && !liveWeather.ok && !effectiveLiveWeather?.ok
          ? { code: liveWeather.code, message: liveWeather.message }
          : null,
      weatherGuidance: followUpAnalysis,
      intent: {
        occasion: resolution.occasion || 'Casual',
        recognizedContext: resolution.recognizedContext,
        occasionSupported: true,
        isAmbiguous: false,
        clarificationRequired: false,
        colorHint: activeColorHint,
        weatherContext:
          resolution.weatherContext || followUpWeather?.tempBand || null,
        seasonHint: activeSeasonHint,
        timeContext: dailyWeatherMeta.targetDay,
      },
      clarificationRequired: false,
      clarificationOptions: [],
      reply: replyText,
      recommendedOutfit: enrichedFollowUpOutfit,
      alternatives: [],
      nextState: {
        currentOccasion: resolution.occasion || 'Casual',
        currentSeason: resolution.season,
        constraints: resolution.constraints,
        lastWeatherContext: effectiveLiveWeather || null,
        latestRecommendation: enrichedFollowUpOutfit
          ? {
              combinationKey: enrichedFollowUpOutfit.combinationKey,
              title: enrichedFollowUpOutfit.title,
              occasion: enrichedFollowUpOutfit.occasion,
              score: enrichedFollowUpOutfit.score,
              garmentIds: (enrichedFollowUpOutfit.items || []).map(
                (i) => i.garment._id
              ),
              missingItems: enrichedFollowUpOutfit.missingItems,
            }
          : previousState?.latestRecommendation || null,
      },
      constraintNotices: [],
    };
  }

  // Generate a generous deterministic pool so follow-up filters can still find owned matches
  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion: resolution.occasion,
    colorHint: activeColorHint,
    seasonHint: activeSeasonHint,
    weatherContext: activeWeatherContext,
    limit: 30,
  });

  if (ruleResult.outfits.length === 0) {
    return {
      mode: 'multi-turn-deterministic-assistant',
      intent: {
        occasion: resolution.occasion,
        recognizedContext: resolution.recognizedContext,
        occasionSupported: resolution.occasionSupported,
        isAmbiguous: false,
        clarificationRequired: false,
        colorHint: activeColorHint,
        weatherContext: resolution.weatherContext,
        seasonHint: activeSeasonHint,
        timeContext: null,
      },
      clarificationRequired: false,
      clarificationOptions: [],
      reply:
        ruleResult.readinessMessage ||
        'Add a few tops and bottoms to your wardrobe first so I can assemble a look for this session.',
      recommendedOutfit: null,
      alternatives: [],
      nextState: {
        currentOccasion: resolution.occasion,
        currentSeason: resolution.season,
        constraints: resolution.constraints,
      },
      constraintNotices: [],
    };
  }

  const personalizedResult = profile
    ? applyPersonalizationToCandidates({
        candidates: ruleResult.outfits,
        profile,
        recentKeys,
        rejectedKeys: rejectedKeys || new Set(),
      })
    : await personalizeOutfitCandidates(userId, ruleResult.outfits);

  const filtered = filterPoolByConversationConstraints({
    initialPool: personalizedResult.outfits,
    garments,
    occasion: resolution.occasion,
    constraints: resolution.constraints,
    availabilityChecks: resolution.availabilityChecks || [],
  });
  let pool = filtered.pool;
  const constraintNotices = filtered.constraintNotices;

  // 3. Apply session "Suggest another option" exclusions without re-surfacing globally rejected looks
  const sessionExcluded = new Set(resolution.constraints.excludedCombinationKeys);
  if (sessionExcluded.size > 0) {
    const uncycled = pool.filter(
      (candidate) => !sessionExcluded.has(getCandidateCombinationKey(candidate))
    );
    if (uncycled.length > 0) {
      pool = uncycled;
    } else if (resolution.wantsAnotherOption) {
      constraintNotices.push(
        'You have viewed all available combinations matching these constraints; cycling back through your best unrejected option.'
      );
      resolution.constraints.excludedCombinationKeys = [];
    }
  }

  const requestedMissingContext = {
    garments,
    requiredCategories: resolution.constraints?.requiredCategories || [],
    requestedColorsByCategory: resolution.requestedColorsByCategory || {},
  };

  const primaryWeatherAnalysis =
    isWeatherTurn && activeWeatherContext?.ok
      ? analyzeWeatherWardrobeNeeds({
          garments,
          outfit: pool[0],
          weatherContext: activeWeatherContext,
        })
      : null;

  const [primaryOutfit, ...enrichedAlternatives] = await Promise.all([
    enrichOutfitWithShopping(
      pool[0],
      resolution.occasion,
      personalizedResult.profile,
      requestedMissingContext,
      primaryWeatherAnalysis
    ),
    ...pool
      .slice(1, 4)
      .map((alt) => {
        const altWeatherAnalysis =
          isWeatherTurn && activeWeatherContext?.ok
            ? analyzeWeatherWardrobeNeeds({
                garments,
                outfit: alt,
                weatherContext: activeWeatherContext,
              })
            : null;
        return enrichOutfitWithShopping(
          alt,
          resolution.occasion,
          personalizedResult.profile,
          requestedMissingContext,
          altWeatherAnalysis
        );
      }),
  ]);
  const enrichedMissing = primaryOutfit.missingItems;

  const pieceNames = primaryOutfit.items
    .map((item) => item.garment.name)
    .join(', ');
  const isClosestFallback = Boolean(
    primaryOutfit.title?.includes('Closest Available')
  );

  const intentForSeasonNote = {
    weatherContext: resolution.weatherContext,
    seasonHint: activeSeasonHint,
  };
  let seasonNote = buildWeatherSeasonNote(garments, intentForSeasonNote);
  if (primaryWeatherAnalysis) {
    const ownedAdditions = primaryWeatherAnalysis.ownedAdditions
      .filter((a) => !a.alreadyInOutfit)
      .map((a) => a.garment.name);
    const ownedPhrase =
      ownedAdditions.length > 0
        ? ` Add ${ownedAdditions.slice(0, 3).join(', ')} from your wardrobe.`
        : '';
    const livePrefix = liveWeather?.ok
      ? ` With ${liveWeather.summaryText}:`
      : '';
    seasonNote = `${livePrefix} ${primaryWeatherAnalysis.layeringGuidance}${ownedPhrase}${
      primaryWeatherAnalysis.hourlyComfortNote
        ? ` ${primaryWeatherAnalysis.hourlyComfortNote}`
        : ''
    }`;
  } else if (!seasonNote && activeSeasonHint) {
    const hasExactSeason = garments.some(
      (g) => normalizeText(g?.season) === normalizeText(activeSeasonHint)
    );
    seasonNote = hasExactSeason
      ? ` Prioritized ${activeSeasonHint}-suitable garments from your wardrobe.`
      : ` Note: no ${activeSeasonHint}-tagged garments are saved yet, so the closest available pieces are shown.`;
  }

  const missingNotice =
    enrichedMissing.length > 0
      ? ` Missing pieces to complete the look: ${enrichedMissing
          .map((m) => m.label.toLowerCase())
          .join(' and ')}.`
      : '';

  const noticesSuffix =
    constraintNotices.length > 0 ? ` ${constraintNotices.join(' ')}` : '';

  const contextIntro = resolution.wantsAnotherOption
    ? `Here is another ${resolution.occasion.toLowerCase()} option from your wardrobe (${pieceNames}).`
    : isClosestFallback
      ? `For ${resolution.occasion.toLowerCase()}, here is the closest available look (${pieceNames}), though key occasion pieces are missing.`
      : `For your ${resolution.occasion.toLowerCase()} look, pair ${pieceNames}.`;

  const deterministicReply = `${contextIntro} ${primaryOutfit.explanation}${seasonNote}${noticesSuffix}${missingNotice}`.trim();

  let reply = deterministicReply;
  let usedLlmSynthesis = false;
  if (llmClient || isLlmConfigured()) {
    llmAttempted = true;
    const llmReplyResult = await composeGroundedReplyWithLlm({
      userId,
      prompt,
      occasion: resolution.occasion,
      season: activeSeasonHint,
      weatherContext: resolution.weatherContext,
      primaryOutfit,
      alternatives: enrichedAlternatives.filter(Boolean),
      constraintNotices,
      profile: personalizedResult.profile,
      clientOverride: llmClient,
    });
    if (llmReplyResult.ok && llmReplyResult.reply) {
      reply = llmReplyResult.reply;
      usedLlmSynthesis = true;
    }
  }

  const aiMode =
    usedLlmIntent || usedLlmSynthesis
      ? 'llm-grounded'
      : llmAttempted
        ? 'deterministic-fallback'
        : 'deterministic';

  const normalizedTopKey = normalizeCombinationKey(
    (primaryOutfit.items || []).map((i) => i?.garment?._id)
  );

  return {
    mode: 'multi-turn-deterministic-assistant',
    aiMode,
    llmModel:
      usedLlmIntent || usedLlmSynthesis ? getConfiguredStylingModel() : null,
    engineMode: personalizedResult.engineMode,
    allCandidatesRejectedFallback: Boolean(
      personalizedResult.allCandidatesRejectedFallback
    ),
    weather: liveWeather?.ok ? liveWeather : null,
    weatherFallback:
      liveWeather && !liveWeather.ok
        ? { code: liveWeather.code, message: liveWeather.message }
        : null,
    weatherGuidance: primaryWeatherAnalysis,
    intent: {
      occasion: resolution.occasion,
      recognizedContext: resolution.recognizedContext,
      occasionSupported: resolution.occasionSupported,
      isAmbiguous: false,
      clarificationRequired: false,
      colorHint: activeColorHint,
      weatherContext: resolution.weatherContext,
      seasonHint: activeSeasonHint,
      timeContext: dailyWeatherMeta.isDailyQuery ? dailyWeatherMeta.targetDay : null,
    },
    clarificationRequired: false,
    clarificationOptions: [],
    reply,
    recommendedOutfit: primaryOutfit,
    alternatives: enrichedAlternatives.filter(Boolean),
    nextState: {
      currentOccasion: resolution.occasion,
      currentSeason: resolution.season,
      constraints: resolution.constraints,
      lastWeatherContext: effectiveLiveWeather || null,
      latestRecommendation: {
        combinationKey: normalizedTopKey,
        title: primaryOutfit.title,
        occasion: primaryOutfit.occasion,
        score: primaryOutfit.score,
        garmentIds: (primaryOutfit.items || []).map((i) => i.garment._id),
        missingItems: enrichedMissing,
      },
    },
    constraintNotices,
    messageHistoryLimit: MAX_CONVERSATION_MESSAGES,
  };
};

export const CLARIFICATION_OCCASIONS = [
  'Casual',
  'College',
  'Office',
  'Party',
  'Other',
];

const matchesKeyword = (text, word) => {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
};

const CONTEXT_MATCHERS = [
  {
    occasion: 'Party',
    recognizedContext: 'office-party',
    occasionSupported: true,
    test: (text) =>
      /\boffice\s+party\b/i.test(text) ||
      /\bparty\b.*\boffice\b/i.test(text) ||
      /\boffice\b.*\bparty\b/i.test(text),
  },
  {
    occasion: 'Casual',
    recognizedContext: 'hiking',
    occasionSupported: false,
    words: ['hiking', 'hike'],
  },
  {
    occasion: 'Casual',
    recognizedContext: 'trekking',
    occasionSupported: false,
    words: ['trekking', 'trek', 'trail'],
  },
  {
    occasion: 'Gym',
    recognizedContext: null,
    occasionSupported: true,
    words: [
      'gym',
      'workout',
      'work out',
      'working out',
      'exercise',
      'fitness',
      'training',
      'jogging',
      'running',
    ],
  },
  {
    occasion: 'Interview',
    recognizedContext: null,
    occasionSupported: true,
    words: ['interview', 'placement', 'job', 'hiring'],
  },
  {
    occasion: 'Wedding',
    recognizedContext: null,
    occasionSupported: true,
    words: ['wedding', 'reception', 'shaadi', 'sangeet', 'haldi', 'festive', 'engagement'],
  },
  {
    occasion: 'Formal',
    recognizedContext: null,
    occasionSupported: true,
    words: ['formal', 'gala', 'ceremony', 'conference', 'banquet', 'award', 'suit'],
  },
  {
    occasion: 'Office',
    recognizedContext: null,
    occasionSupported: true,
    words: ['office', 'work', 'meeting', 'presentation', 'client', 'corporate'],
  },
  {
    occasion: 'Party',
    recognizedContext: 'concert',
    occasionSupported: true,
    words: ['concert', 'live music', 'gig', 'festival'],
  },
  {
    occasion: 'Party',
    recognizedContext: 'date-night',
    occasionSupported: true,
    words: ['date night'],
  },
  {
    occasion: 'Party',
    recognizedContext: null,
    occasionSupported: true,
    words: ['party', 'date', 'dinner', 'club', 'birthday', 'night out', 'celebration'],
  },
  {
    occasion: 'College',
    recognizedContext: null,
    occasionSupported: true,
    words: ['college', 'campus', 'class', 'university', 'lecture'],
  },
  {
    occasion: 'Casual',
    recognizedContext: 'travel',
    occasionSupported: true,
    words: ['travel', 'vacation', 'trip', 'flight', 'road trip'],
  },
  {
    occasion: 'Casual',
    recognizedContext: 'outdoor',
    occasionSupported: true,
    words: ['outdoor', 'outdoors', 'picnic', 'park', 'bbq', 'barbecue'],
  },
  {
    occasion: 'Casual',
    recognizedContext: 'daily-wear',
    occasionSupported: true,
    words: ['everyday', 'daily wear', 'daily outfit', 'daily', 'day to day'],
  },
  {
    occasion: 'Casual',
    recognizedContext: null,
    occasionSupported: true,
    words: ['casual', 'weekend', 'hangout', 'coffee', 'errand', 'brunch'],
  },
];

const UNSUPPORTED_ACTIVITIES = [
  'scuba',
  'diving',
  'skiing',
  'snowboarding',
  'swimming',
  'swim',
  'cosplay',
  'costume',
  'halloween',
  'camping',
  'climbing',
];

const COLOR_KEYWORDS = [
  'light blue',
  'off-white',
  'black',
  'white',
  'navy',
  'blue',
  'olive',
  'green',
  'beige',
  'cream',
  'ivory',
  'grey',
  'gray',
  'brown',
  'maroon',
  'burgundy',
  'pink',
  'tan',
  'orange',
  'yellow',
  'mustard',
  'red',
  'purple',
  'teal',
  'coral',
  'charcoal',
  'khaki',
  'denim',
  'dark',
];

const parseWeatherAndSeasonContext = (lower) => {
  if (
    ['raining', 'rainy', 'rain', 'monsoon', 'drizzle', 'wet weather'].some((w) =>
      matchesKeyword(lower, w)
    )
  ) {
    return { weatherContext: 'rain', seasonHint: 'Monsoon' };
  }

  if (
    ['hot', 'summer', 'heat', 'humid', 'warm weather'].some((w) =>
      matchesKeyword(lower, w)
    )
  ) {
    return { weatherContext: 'hot', seasonHint: 'Summer' };
  }

  if (
    [
      'cold',
      'chilly',
      'freezing',
      'winter',
      'something warm',
      'warm clothes',
      'warm outfit',
      'warm layer',
      'keep warm',
      'warm',
    ].some((w) => matchesKeyword(lower, w))
  ) {
    return { weatherContext: 'cold', seasonHint: 'Winter' };
  }

  return { weatherContext: null, seasonHint: null };
};

export const parseStylingPrompt = (prompt = '', explicitOccasion = null) => {
  const lower = normalizeText(prompt);

  let colorHint = null;
  for (const color of COLOR_KEYWORDS) {
    if (matchesKeyword(lower, color)) {
      colorHint = color === 'dark' ? 'black' : color;
      break;
    }
  }

  const { weatherContext, seasonHint } = parseWeatherAndSeasonContext(lower);

  let timeContext = null;
  if (matchesKeyword(lower, 'tomorrow')) timeContext = 'tomorrow';
  else if (matchesKeyword(lower, 'weekend')) timeContext = 'this weekend';
  else if (matchesKeyword(lower, 'today') || matchesKeyword(lower, 'tonight')) {
    timeContext = 'today';
  }

  if (explicitOccasion && SUPPORTED_OCCASIONS.includes(explicitOccasion)) {
    return {
      occasion: explicitOccasion,
      recognizedContext: null,
      occasionSupported: true,
      isAmbiguous: false,
      clarificationRequired: false,
      colorHint,
      weatherContext,
      seasonHint,
      timeContext,
    };
  }

  for (const matcher of CONTEXT_MATCHERS) {
    const matched = matcher.test
      ? matcher.test(lower)
      : matcher.words.some((w) => matchesKeyword(lower, w));
    if (matched) {
      return {
        occasion: matcher.occasion,
        recognizedContext: matcher.recognizedContext,
        occasionSupported: matcher.occasionSupported,
        isAmbiguous: false,
        clarificationRequired: false,
        colorHint,
        weatherContext,
        seasonHint,
        timeContext,
      };
    }
  }

  const unsupportedActivity = UNSUPPORTED_ACTIVITIES.find((w) =>
    matchesKeyword(lower, w)
  );
  if (unsupportedActivity) {
    return {
      occasion: 'Other',
      recognizedContext: unsupportedActivity,
      occasionSupported: false,
      isAmbiguous: false,
      clarificationRequired: true,
      colorHint,
      weatherContext,
      seasonHint,
      timeContext,
    };
  }

  const dailyWeather = parseDailyWeatherIntent(lower);
  const weatherFollowUp = detectWeatherFollowUpQuery(lower);
  if (dailyWeather.isDailyQuery || weatherFollowUp) {
    return {
      occasion: 'Casual',
      recognizedContext: dailyWeather.isDailyQuery ? 'daily-weather' : 'weather-followup',
      occasionSupported: true,
      isAmbiguous: false,
      clarificationRequired: false,
      colorHint,
      weatherContext:
        weatherContext || (dailyWeather.isVeryCold ? 'cold' : null),
      seasonHint:
        seasonHint || (dailyWeather.isVeryCold ? 'Winter' : null),
      timeContext: dailyWeather.targetDay || timeContext,
    };
  }

  // Weather/season or color-only prompts still have actionable intent for Casual
  if (weatherContext || seasonHint || colorHint) {
    return {
      occasion: 'Casual',
      recognizedContext: weatherContext ? `weather-${weatherContext}` : null,
      occasionSupported: true,
      isAmbiguous: false,
      clarificationRequired: false,
      colorHint,
      weatherContext,
      seasonHint,
      timeContext,
    };
  }

  const conversational =
    detectConversationalPrompt(prompt) ||
    detectRecommendationMetaQuestion(prompt, null);
  if (conversational) {
    return {
      occasion: 'Casual',
      recognizedContext: null,
      occasionSupported: true,
      isAmbiguous: false,
      clarificationRequired: false,
      conversationalOnly: true,
      conversationalKind: conversational.kind,
      conversationalReply: conversational.reply,
      colorHint,
      weatherContext,
      seasonHint,
      timeContext,
    };
  }

  // Ambiguous request (no specific occasion, weather, or color intent detected)
  return {
    occasion: 'Other',
    recognizedContext: null,
    occasionSupported: true,
    isAmbiguous: true,
    clarificationRequired: true,
    colorHint,
    weatherContext,
    seasonHint,
    timeContext,
  };
};

const buildWeatherSeasonNote = (garments, intent) => {
  if (!intent.weatherContext && !intent.seasonHint) return '';

  const hasSeasonMatch = (targetSeason) =>
    garments.some((g) => normalizeText(g?.season) === normalizeText(targetSeason));

  if (intent.weatherContext === 'rain') {
    const hasMonsoon = hasSeasonMatch('Monsoon');
    return hasMonsoon
      ? ' Prioritized your Monsoon-tagged items for the rain context you mentioned.'
      : ' Note: no dedicated rainwear or Monsoon-tagged items are saved in your wardrobe yet, so consider adding a water-resistant layer and closed-toe shoes.';
  }

  if (intent.weatherContext === 'cold') {
    const hasWinter = hasSeasonMatch('Winter');
    return hasWinter
      ? ' Included Winter-tagged warmth layers from your wardrobe for the cold conditions you described.'
      : ' Note: no Winter-tagged warm layers were found in your wardrobe, so the closest available pieces are shown.';
  }

  if (intent.weatherContext === 'hot') {
    const hasSummer = hasSeasonMatch('Summer');
    return hasSummer
      ? ' Prioritized Summer-tagged breathable pieces for the warm conditions you described.'
      : ' Note: no Summer-specific pieces are tagged in your wardrobe, so lighter All-Season options are prioritized over heavy Winter layers.';
  }

  return '';
};

export const handleStylingAssistantRequest = async ({
  userId,
  garments,
  prompt,
  occasion: explicitOccasion,
  profile = null,
  recentKeys = new Set(),
  rejectedKeys = new Set(),
  liveWeather = null,
}) => {
  const intent = parseStylingPrompt(prompt, explicitOccasion);

  if (intent.conversationalOnly) {
    return {
      mode: 'structured-rule-assistant',
      intent,
      clarificationRequired: false,
      clarificationOptions: [],
      reply: intent.conversationalReply,
      recommendedOutfit: null,
      alternatives: [],
    };
  }

  if (intent.clarificationRequired) {
    const reply =
      !intent.occasionSupported && intent.recognizedContext
        ? `VYBE recognized "${intent.recognizedContext}", which does not have dedicated occasion rules yet. Please choose one of the supported occasions below so I can suggest the closest match from your wardrobe.`
        : 'Your request could fit more than one occasion. Please choose an occasion below so I can tailor an outfit from your wardrobe.';

    return {
      mode: 'structured-rule-assistant',
      intent,
      clarificationRequired: true,
      clarificationOptions: CLARIFICATION_OCCASIONS,
      reply,
      recommendedOutfit: null,
      alternatives: [],
    };
  }

  const dailyMeta = parseDailyWeatherIntent(prompt);
  const activeWeather = liveWeather?.ok
    ? liveWeather
    : dailyMeta.isDailyQuery || intent.weatherContext
      ? buildSyntheticWeatherFromIntent(intent.weatherContext, prompt)
      : null;

  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion: intent.occasion,
    colorHint: intent.colorHint,
    seasonHint: intent.seasonHint,
    weatherContext: activeWeather,
    limit: 12,
  });

  if (ruleResult.outfits.length === 0) {
    return {
      mode: 'structured-rule-assistant',
      intent,
      clarificationRequired: false,
      clarificationOptions: [],
      reply:
        ruleResult.readinessMessage ||
        'Add a few tops and bottoms to your wardrobe first so I can assemble a look for your event.',
      recommendedOutfit: null,
      alternatives: [],
    };
  }

  const personalizedResult = profile
    ? applyPersonalizationToCandidates({
        candidates: ruleResult.outfits,
        profile,
        recentKeys,
        rejectedKeys,
      })
    : await personalizeOutfitCandidates(userId, ruleResult.outfits);

  const { requiredCategories, requestedColorsByCategory } =
    extractRequiredAndExcludedCategories(normalizeText(prompt), garments);
  const requestedMissingContext = {
    garments,
    requiredCategories,
    requestedColorsByCategory,
  };

  const primaryWeatherAnalysis =
    activeWeather?.ok && (liveWeather?.ok || dailyMeta.isDailyQuery || intent.weatherContext)
      ? analyzeWeatherWardrobeNeeds({
          garments,
          outfit: personalizedResult.outfits[0],
          weatherContext: activeWeather,
        })
      : null;

  const [primaryOutfit, ...enrichedAlternatives] = await Promise.all([
    enrichOutfitWithShopping(
      personalizedResult.outfits[0],
      intent.occasion,
      personalizedResult.profile,
      requestedMissingContext,
      primaryWeatherAnalysis
    ),
    ...personalizedResult.outfits
      .slice(1, 3)
      .map((alt) => {
        const altWeatherAnalysis =
          activeWeather?.ok && (liveWeather?.ok || dailyMeta.isDailyQuery || intent.weatherContext)
            ? analyzeWeatherWardrobeNeeds({
                garments,
                outfit: alt,
                weatherContext: activeWeather,
              })
            : null;
        return enrichOutfitWithShopping(
          alt,
          intent.occasion,
          personalizedResult.profile,
          requestedMissingContext,
          altWeatherAnalysis
        );
      }),
  ]);
  const enrichedMissing = primaryOutfit.missingItems;

  const pieceNames = primaryOutfit.items
    .map((item) => item.garment.name)
    .join(', ');

  const timePhrase = intent.timeContext ? ` for ${intent.timeContext}` : '';
  const missingNotice =
    enrichedMissing.length > 0
      ? ` To complete the look, consider adding ${enrichedMissing
          .map((m) => m.label.toLowerCase())
          .join(' and ')}.`
      : ' Everything needed for this complete look is already in your wardrobe.';

  const weatherNote = buildWeatherSeasonNote(garments, intent);
  const isClosestFallback = Boolean(
    primaryOutfit.title?.includes('Closest Available')
  );

  let reply;
  if (!intent.occasionSupported && intent.recognizedContext) {
    reply = `VYBE recognized your ${intent.recognizedContext} request${timePhrase}, though dedicated ${intent.recognizedContext} scoring rules are not yet supported. Here is a practical casual option from your wardrobe (${pieceNames})—make sure you have appropriate outdoor footwear and gear.${weatherNote}${missingNotice}`;
  } else if (isClosestFallback) {
    reply = `For your ${intent.occasion.toLowerCase()} request${timePhrase}, here is the closest available combination from your wardrobe (${pieceNames}), though key ${intent.occasion.toLowerCase()} pieces are missing. ${primaryOutfit.explanation}${weatherNote}${missingNotice}`;
  } else {
    const contextPhrases = {
      'weather-rain': 'rainy weather',
      'weather-cold': 'cold weather',
      'weather-hot': 'warm weather',
    };
    const contextLabel =
      contextPhrases[intent.recognizedContext] ||
      (intent.recognizedContext
        ? `your ${intent.recognizedContext.replace(/-/g, ' ')}`
        : `your ${intent.occasion.toLowerCase()} event`);
    reply = `For ${contextLabel}${timePhrase}, I recommend pairing ${pieceNames}. ${primaryOutfit.explanation}${weatherNote}${missingNotice}`;
  }

  return {
    mode: 'structured-rule-assistant',
    engineMode: personalizedResult.engineMode,
    weather: liveWeather?.ok ? liveWeather : null,
    weatherGuidance: primaryWeatherAnalysis,
    intent,
    clarificationRequired: false,
    clarificationOptions: [],
    reply,
    recommendedOutfit: primaryOutfit,
    alternatives: enrichedAlternatives.filter(Boolean),
  };
};


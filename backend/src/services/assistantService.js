import {
  SUPPORTED_OCCASIONS,
  generateRuleBasedCandidates,
  normalizeText,
} from './recommendationEngine.js';
import { personalizeOutfitCandidates } from './personalizationService.js';
import { enrichMissingItemsWithShoppingGuidance } from './shoppingService.js';

/**
 * Conversational / Event-Based Styling Assistant (Structured Prototype)
 *
 * Parses natural-language requests like:
 *   "I have a formal event tomorrow. Choose an outfit for me."
 *   "I have a wedding this weekend."
 *   "Suggest a dark college look."
 *
 * Designed with a clean interface so an LLM / Python AI agent can replace
 * `parseStylingPrompt` later without breaking the mobile app contract.
 */

const OCCASION_KEYWORDS = [
  { occasion: 'Interview', words: ['interview', 'placement', 'job', 'hiring'] },
  { occasion: 'Wedding', words: ['wedding', 'reception', 'shaadi', 'sangeet', 'haldi', 'festive', 'engagement'] },
  { occasion: 'Formal', words: ['formal', 'gala', 'ceremony', 'conference', 'banquet', 'award', 'suit'] },
  { occasion: 'Office', words: ['office', 'work', 'meeting', 'presentation', 'client', 'corporate'] },
  { occasion: 'Party', words: ['party', 'date', 'dinner', 'club', 'birthday', 'night out', 'celebration'] },
  { occasion: 'College', words: ['college', 'campus', 'class', 'university', 'lecture'] },
  { occasion: 'Casual', words: ['casual', 'weekend', 'hangout', 'coffee', 'travel', 'errand', 'brunch'] },
];

const COLOR_KEYWORDS = [
  'black',
  'white',
  'navy',
  'blue',
  'olive',
  'green',
  'beige',
  'cream',
  'grey',
  'gray',
  'brown',
  'maroon',
  'burgundy',
  'pink',
  'tan',
  'dark',
];

export const parseStylingPrompt = (prompt = '', explicitOccasion = null) => {
  const lower = normalizeText(prompt);

  let detectedOccasion =
    explicitOccasion && SUPPORTED_OCCASIONS.includes(explicitOccasion)
      ? explicitOccasion
      : 'Casual';

  if (!explicitOccasion) {
    for (const group of OCCASION_KEYWORDS) {
      if (group.words.some((w) => lower.includes(w))) {
        detectedOccasion = group.occasion;
        break;
      }
    }
  }

  let colorHint = null;
  for (const color of COLOR_KEYWORDS) {
    if (lower.includes(color)) {
      colorHint = color === 'dark' ? 'black' : color;
      break;
    }
  }

  let timeContext = null;
  if (lower.includes('tomorrow')) timeContext = 'tomorrow';
  else if (lower.includes('weekend')) timeContext = 'this weekend';
  else if (lower.includes('today') || lower.includes('tonight')) timeContext = 'today';

  return {
    occasion: detectedOccasion,
    colorHint,
    timeContext,
  };
};

export const handleStylingAssistantRequest = async ({
  userId,
  garments,
  prompt,
  occasion: explicitOccasion,
}) => {
  const intent = parseStylingPrompt(prompt, explicitOccasion);

  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion: intent.occasion,
    colorHint: intent.colorHint,
    limit: 6,
  });

  if (ruleResult.outfits.length === 0) {
    return {
      mode: 'structured-rule-assistant',
      intent,
      reply:
        ruleResult.readinessMessage ||
        'Add a few tops and bottoms to your wardrobe first so I can assemble a look for your event.',
      recommendedOutfit: null,
      alternatives: [],
    };
  }

  const personalizedResult = await personalizeOutfitCandidates(
    userId,
    ruleResult.outfits
  );

  const topPick = personalizedResult.outfits[0];
  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    topPick.missingItems,
    {
      occasion: intent.occasion,
      budgetPreference: personalizedResult.profile.budgetPreference,
    }
  );

  const primaryOutfit = {
    ...topPick,
    missingItems: enrichedMissing,
  };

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

  const reply = `For your ${intent.occasion.toLowerCase()} event${timePhrase}, I recommend pairing ${pieceNames}. ${primaryOutfit.explanation}${missingNotice}`;

  return {
    mode: 'structured-rule-assistant',
    engineMode: personalizedResult.engineMode,
    intent,
    reply,
    recommendedOutfit: primaryOutfit,
    alternatives: personalizedResult.outfits.slice(1, 3),
  };
};


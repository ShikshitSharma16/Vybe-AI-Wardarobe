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
import { enrichMissingItemsWithShoppingGuidance } from './shoppingService.js';
import { MAX_CONVERSATION_MESSAGES } from '../models/StylingConversation.js';
import {
  composeGroundedReplyWithLlm,
  getConfiguredStylingModel,
  interpretStylingRequestWithLlm,
  isLlmConfigured,
} from './llmStylingService.js';

/**
 * Conversational / Event-Based Styling Assistant (Structured Prototype)
 *
 * Parses natural-language requests into supported occasions, user-provided
 * weather/season context, color hints, and clarification states without
 * calling external weather APIs or an LLM.
 */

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
];

const CATEGORY_SYNONYMS = {
  tee: 't-shirt',
  pants: 'trousers',
  accessory: 'accessories',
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

const detectAnotherOptionRequest = (lower) =>
  [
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
  const { weatherContext, seasonHint } = parseWeatherAndSeasonContext(lower);
  const resetSeason = parseExplicitSeasonReset(lower);
  const formalityChange = detectFormalityChange(lower, prevOccasion || 'Casual');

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

const ACCESSORY_KIND_TERMS = ['tie', 'watch', 'belt', 'bag', 'pocket square'];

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
        priority: merged[matchIndex].priority || 'recommended',
      };
      explicitIndices.add(matchIndex);
    } else {
      merged.push({
        slot,
        label: specificLabel,
        reason,
        priority: 'recommended',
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
  requestedMissingContext = null
) => {
  if (!outfit) return null;
  const combinedMissing = requestedMissingContext
    ? mergeRequestedMissingItems({
        baseMissingItems: outfit.missingItems || [],
        garments: requestedMissingContext.garments || [],
        requiredCategories: requestedMissingContext.requiredCategories || [],
        requestedColorsByCategory:
          requestedMissingContext.requestedColorsByCategory || {},
        occasion,
      })
    : outfit.missingItems || [];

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
    }
  );
  return {
    ...outfit,
    missingItems: enrichedMissing,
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
  limit = 3,
}) => {
  if (!conversation || !Array.isArray(garments) || garments.length === 0) {
    return [];
  }

  const occasion = conversation.currentOccasion || 'Casual';
  const season = conversation.currentSeason || null;
  const activeSeasonHint =
    season && normalizeText(season) !== 'all-season' ? season : null;
  const constraints = conversation.constraints || {};
  const preferredColors = constraints.preferredColors || [];
  const activeColorHint =
    preferredColors[preferredColors.length - 1] || null;

  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion,
    colorHint: activeColorHint,
    seasonHint: activeSeasonHint,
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
      .map((alt) =>
        enrichOutfitWithShopping(
          alt,
          occasion,
          personalizedResult.profile,
          requestedMissingContext
        )
      )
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
}) => {
  const normalizedPrompt = normalizeText(prompt);
  const isTrivialQuickChip =
    Boolean(explicitOccasion) || normalizedPrompt === 'suggest another option';
  const hasUnsupportedKeyword = UNSUPPORTED_ACTIVITIES.some((w) =>
    matchesKeyword(normalizedPrompt, w)
  );

  let resolution = null;
  let usedLlmIntent = false;
  let llmAttempted = false;

  if (
    !isTrivialQuickChip &&
    !hasUnsupportedKeyword &&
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

  // Generate a generous deterministic pool so follow-up filters can still find owned matches
  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion: resolution.occasion,
    colorHint: activeColorHint,
    seasonHint: activeSeasonHint,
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

  const [primaryOutfit, ...enrichedAlternatives] = await Promise.all([
    enrichOutfitWithShopping(
      pool[0],
      resolution.occasion,
      personalizedResult.profile,
      requestedMissingContext
    ),
    ...pool
      .slice(1, 4)
      .map((alt) =>
        enrichOutfitWithShopping(
          alt,
          resolution.occasion,
          personalizedResult.profile,
          requestedMissingContext
        )
      ),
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
  if (!seasonNote && activeSeasonHint) {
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
    reply,
    recommendedOutfit: primaryOutfit,
    alternatives: enrichedAlternatives.filter(Boolean),
    nextState: {
      currentOccasion: resolution.occasion,
      currentSeason: resolution.season,
      constraints: resolution.constraints,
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
}) => {
  const intent = parseStylingPrompt(prompt, explicitOccasion);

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

  const ruleResult = generateRuleBasedCandidates(garments, {
    occasion: intent.occasion,
    colorHint: intent.colorHint,
    seasonHint: intent.seasonHint,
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

  const [primaryOutfit, ...enrichedAlternatives] = await Promise.all([
    enrichOutfitWithShopping(
      personalizedResult.outfits[0],
      intent.occasion,
      personalizedResult.profile,
      requestedMissingContext
    ),
    ...personalizedResult.outfits
      .slice(1, 3)
      .map((alt) =>
        enrichOutfitWithShopping(
          alt,
          intent.occasion,
          personalizedResult.profile,
          requestedMissingContext
        )
      ),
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
    intent,
    clarificationRequired: false,
    clarificationOptions: [],
    reply,
    recommendedOutfit: primaryOutfit,
    alternatives: enrichedAlternatives.filter(Boolean),
  };
};


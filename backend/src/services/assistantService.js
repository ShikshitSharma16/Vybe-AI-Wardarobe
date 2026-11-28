import {
  SUPPORTED_OCCASIONS,
  extractColorTokens,
  generateRuleBasedCandidates,
  getAccessoryKind,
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
];

const REQUIREABLE_CATEGORY_TERMS = [
  'blazer',
  'jacket',
  'coat',
  'sweater',
  'hoodie',
  'shirt',
  't-shirt',
  'tee',
  'trousers',
  'pants',
  'jeans',
  'trackpants',
  'joggers',
  'sweatpants',
  'shorts',
  'shoes',
  'traditional',
  'kurta',
  'accessories',
  'accessory',
  'tie',
  'watch',
];

const CATEGORY_SYNONYMS = {
  tee: 't-shirt',
  pants: 'trousers',
  accessory: 'accessories',
  'dress shoes': 'formal shoes',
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

  const removePattern =
    /\b(?:no|without|avoid|remove|drop|skip)\s+(?:a\s+|an\s+|my\s+|the\s+)?(formal\s+shoes|dress\s+shoes|pocket\s+square|[a-z-]+)\b/gi;
  let match;
  while ((match = removePattern.exec(lower)) !== null) {
    const rawTerm = CATEGORY_SYNONYMS[match[1]] || match[1];
    if (
      (REQUIREABLE_MULTIWORD_TERMS.includes(match[1]) ||
        REQUIREABLE_CATEGORY_TERMS.includes(match[1])) &&
      !removedCategories.includes(rawTerm)
    ) {
      removedCategories.push(rawTerm);
    }
  }

  const availabilityPattern =
    /\b(?:do\s+i\s+(?:have|own)|have\s+i\s+got|are\s+there)\s+(?:any\s+|a\s+|an\s+|my\s+)?([^.!?;]+)/gi;
  let availabilityClause = '';
  while ((match = availabilityPattern.exec(lower)) !== null) {
    availabilityClause += ` ${match[1]}`;
  }

  const includeTrigger =
    /\b(?:use|wear|include|keep|with|add|pair\s+with)\s+(?:a\s+|an\s+|my\s+|the\s+)?([^.!?;]+)/gi;
  let includeClause = '';
  while ((match = includeTrigger.exec(lower)) !== null) {
    includeClause += ` ${match[1]}`;
  }

  const combinedClause = `${includeClause} ${availabilityClause}`.trim();
  if (combinedClause) {
    // Check specific owned garment name match first
    for (const g of garments) {
      const gName = normalizeText(g?.name);
      if (gName && gName.length >= 4 && combinedClause.includes(gName) && g?._id) {
        requiredGarmentIds.push(String(g._id));
      }
    }

    // Match multi-word footwear/accessory terms before single words ("formal shoes" before "shoes")
    let remainingClause = combinedClause;
    for (const multi of REQUIREABLE_MULTIWORD_TERMS) {
      if (matchesKeyword(remainingClause, multi)) {
        const canonical = CATEGORY_SYNONYMS[multi] || multi;
        if (!requiredCategories.includes(canonical) && !removedCategories.includes(canonical)) {
          requiredCategories.push(canonical);
        }
        if (availabilityClause && matchesKeyword(availabilityClause, multi)) {
          availabilityChecks.push(canonical);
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
        if (availabilityClause && matchesKeyword(availabilityClause, rawTerm)) {
          availabilityChecks.push(canonical);
        }
      }
    }
  }

  return {
    requiredCategories,
    removedCategories,
    requiredGarmentIds,
    availabilityChecks: [...new Set(availabilityChecks)],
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
  if (eff === normalizedTerm) return true;
  if (normalizedTerm === 'jacket' && (eff === 'blazer' || eff === 'coat')) {
    return name.includes('jacket') || eff === 'jacket';
  }
  if (normalizedTerm === 'traditional' && (eff === 'traditional' || eff === 'kurta')) {
    return true;
  }
  if (normalizedTerm === 'kurta' && (name.includes('kurta') || eff === 'traditional')) {
    return true;
  }
  return name.includes(normalizedTerm);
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
    constraints: {
      preferredColors: [...nextPrefSet],
      avoidColors: [...nextAvoidSet],
      requiredCategories: [...nextReqCats],
      requiredGarmentIds: [...nextReqIds],
      excludedCombinationKeys: nextExcludedCombos,
      formalityShift: nextFormalityShift,
    },
    changedFields,
  };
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
}) => {
  const resolution = resolveFollowUpConversationState({
    prompt,
    explicitOccasion,
    previousState,
    garments,
  });

  if (resolution.clarificationRequired) {
    let reply;
    if (!resolution.occasionSupported && resolution.recognizedContext) {
      reply = `VYBE recognized "${resolution.recognizedContext}", which does not have dedicated occasion rules yet. Please choose one of the supported occasions below so I can suggest the closest match from your wardrobe.`;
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

  let pool = personalizedResult.outfits;
  const constraintNotices = [];

  // 0. Answer explicit wardrobe availability checks ("Do I have formal shoes?", "Do I have a tie?")
  for (const term of resolution.availabilityChecks || []) {
    const ownedMatches = garments.filter((g) =>
      garmentMatchesRequestedCategory(g, term)
    );
    if (ownedMatches.length > 0) {
      constraintNotices.push(
        `Yes, you own ${ownedMatches.map((g) => g.name).join(', ')} (${term}) in your wardrobe.`
      );
    } else {
      constraintNotices.push(
        `No, you do not currently have ${term} saved in your wardrobe; consider adding a pair to complete this look.`
      );
    }
  }

  // 1. Apply conversation-level avoided colors without clobbering global preferences
  if (resolution.constraints.avoidColors.length > 0) {
    const filteredNoAvoid = pool.filter(
      (candidate) =>
        !outfitContainsAvoidedColor(candidate, resolution.constraints.avoidColors)
    );
    if (filteredNoAvoid.length > 0) {
      pool = filteredNoAvoid;
    } else {
      constraintNotices.push(
        `Note: all currently available ${resolution.occasion.toLowerCase()} combinations in your wardrobe include ${resolution.constraints.avoidColors.join('/')}, so the closest available fallback is shown.`
      );
    }
  }

  // 2. Apply required garment / category constraint honestly
  if (
    resolution.constraints.requiredCategories.length > 0 ||
    resolution.constraints.requiredGarmentIds.length > 0
  ) {
    let filteredByRequirement = pool;
    for (const term of resolution.constraints.requiredCategories) {
      filteredByRequirement = filteredByRequirement.filter((c) =>
        candidateMatchesCategoryOrGarment(
          c,
          term,
          resolution.constraints.requiredGarmentIds
        )
      );
    }
    if (
      filteredByRequirement.length === 0 &&
      resolution.constraints.requiredGarmentIds.length > 0
    ) {
      filteredByRequirement = pool.filter((c) =>
        candidateMatchesCategoryOrGarment(
          c,
          '',
          resolution.constraints.requiredGarmentIds
        )
      );
    }

    if (filteredByRequirement.length > 0) {
      pool = filteredByRequirement;
    } else {
      const requestedLabel =
        resolution.constraints.requiredCategories.join(', ') || 'requested piece';
      const unnotifiedMissing = (resolution.constraints.requiredCategories || []).filter(
        (t) => !(resolution.availabilityChecks || []).includes(t)
      );
      if (unnotifiedMissing.length > 0 || resolution.constraints.requiredCategories.length === 0) {
        const ownedMatch = garments.some((g) =>
          resolution.constraints.requiredCategories.some((t) =>
            garmentMatchesRequestedCategory(g, t)
          )
        );
        constraintNotices.push(
          ownedMatch
            ? `Note: your ${requestedLabel} could not be paired within current ${resolution.occasion.toLowerCase()} and filter rules, so your best available alternative is shown.`
            : `Note: you do not currently have ${requestedLabel} in your wardrobe, so the best available alternative is shown instead.`
        );
      }
    }
  }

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

  const topPick = pool[0];
  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    topPick.missingItems,
    {
      occasion: resolution.occasion,
      budgetPreference: personalizedResult.profile.budgetPreference,
      overallBudgetInr: personalizedResult.profile.overallBudgetInr ?? null,
      categoryBudgetsInr:
        personalizedResult.profile.categoryBudgetsInr ?? null,
      pairedColors: (topPick.items || [])
        .map((i) => i?.garment?.color)
        .filter(Boolean),
    }
  );

  const primaryOutfit = {
    ...topPick,
    missingItems: enrichedMissing,
  };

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

  const reply = `${contextIntro} ${primaryOutfit.explanation}${seasonNote}${noticesSuffix}${missingNotice}`.trim();

  const normalizedTopKey = normalizeCombinationKey(
    (primaryOutfit.items || []).map((i) => i?.garment?._id)
  );

  return {
    mode: 'multi-turn-deterministic-assistant',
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
    alternatives: pool.slice(1, 4),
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

  const topPick = personalizedResult.outfits[0];
  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    topPick.missingItems,
    {
      occasion: intent.occasion,
      budgetPreference: personalizedResult.profile.budgetPreference,
      overallBudgetInr: personalizedResult.profile.overallBudgetInr ?? null,
      categoryBudgetsInr:
        personalizedResult.profile.categoryBudgetsInr ?? null,
      pairedColors: (topPick.items || [])
        .map((i) => i?.garment?.color)
        .filter(Boolean),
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
    alternatives: personalizedResult.outfits.slice(1, 3),
  };
};


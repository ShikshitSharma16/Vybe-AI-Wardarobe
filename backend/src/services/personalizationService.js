import UserProfile from '../models/UserProfile.js';
import PreferenceFeedback from '../models/PreferenceFeedback.js';
import WearHistory from '../models/WearHistory.js';
import {
  SUPPORTED_OCCASIONS,
  diversifyRankedCandidates,
  extractColorTokens,
  generateRuleBasedCandidates,
  normalizeText,
} from './recommendationEngine.js';

export const PERSONALIZATION_BOUNDS = {
  minDelta: -15,
  maxDelta: 10,
  favoriteColorBonus: 3,
  dislikedColorPenalty: -6,
  preferredStyleBonus: 3,
  preferredOccasionBonus: 2,
  maxLearnedColorBonus: 3,
  maxLearnedColorPenalty: -5,
  maxLearnedStyleBonus: 2,
  maxLearnedStylePenalty: -4,
  maxLearnedOccasionBonus: 2,
  preferredBrandBonus: 2,
  recentWearPenalty: -8,
};

export const REJECTION_MEMORY_CONFIG = {
  historyWindowDays: 180,
  maxFeedbackRecords: 200,
};

/**
 * Normalizes any garment ID array into an order-independent key, ignoring invalid/empty values.
 */
export const normalizeCombinationKey = (garmentIds = []) => {
  if (!Array.isArray(garmentIds) || garmentIds.length === 0) return '';
  const uniqueIds = new Set();
  for (const rawId of garmentIds) {
    const str = String(rawId || '').trim();
    if (str && str !== 'undefined' && str !== 'null') {
      uniqueIds.add(str);
    }
  }
  if (uniqueIds.size === 0) return '';
  return [...uniqueIds].sort().join('-');
};

export const getCandidateCombinationKey = (candidate) => {
  if (!candidate) return '';
  if (typeof candidate.combinationKey === 'string' && candidate.combinationKey.trim()) {
    return normalizeCombinationKey(candidate.combinationKey.split('-'));
  }
  const ids = (candidate.items || [])
    .map((item) => item?.garment?._id || item?.garment)
    .filter(Boolean);
  return normalizeCombinationKey(ids);
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const extractUniqueProfileColorTokens = (colors = []) => {
  const unique = new Set();
  for (const rawColor of colors) {
    const tokens = extractColorTokens(rawColor);
    if (tokens.length > 0) {
      tokens.forEach((t) => unique.add(t));
    } else {
      const normalized = normalizeText(rawColor);
      if (normalized) unique.add(normalized);
    }
  }
  return [...unique];
};

const extractUniqueStyles = (styles = []) => [
  ...new Set(styles.map(normalizeText).filter(Boolean)),
];

/**
 * Ensures a UserProfile document exists for the given userId.
 */
export const getOrCreateUserProfile = async (userId) => {
  let profile = await UserProfile.findOne({ userId });
  if (!profile) {
    profile = await UserProfile.create({ userId });
  }
  return profile;
};

const getMapCount = (mapOrObj, key) => {
  if (!mapOrObj || !key) return 0;
  if (typeof mapOrObj.get === 'function') {
    return mapOrObj.get(key) || 0;
  }
  return mapOrObj[key] || 0;
};

const incrementMapCount = (mapField, key, delta = 1) => {
  if (!key) return;
  const normalized = normalizeText(key);
  if (!normalized) return;
  const current = mapField.get(normalized) || 0;
  mapField.set(normalized, current + delta);
};

/**
 * Computes bounded personalization score adjustment for one candidate outfit.
 * Exposed as a pure helper so ranking bounds can be verified deterministically.
 */
export const computePersonalizationDelta = ({
  candidate,
  profile,
  recentKeys = new Set(),
}) => {
  if (!profile?.personalizationEnabled) {
    return { delta: 0, personalReasons: [...(candidate.reasons || [])] };
  }

  const personalReasons = [...(candidate.reasons || [])];
  let delta = 0;

  const favColors = new Set(extractUniqueProfileColorTokens(profile.favoriteColors));
  const dislikedColors = new Set(extractUniqueProfileColorTokens(profile.dislikedColors));
  const favStyles = new Set(extractUniqueStyles(profile.stylePreferences));
  const favOccasions = new Set((profile.preferredOccasions || []).map(normalizeText));

  const uniqueColorsInLook = extractUniqueProfileColorTokens(
    (candidate.items || []).map((i) => i.garment?.color)
  );
  const uniqueStylesInLook = extractUniqueStyles(
    (candidate.items || []).map((i) => i.garment?.style)
  );

  // Evaluate favorite / disliked colors once per outfit (no per-garment stacking)
  const matchedFavColor = uniqueColorsInLook.find((c) => favColors.has(c));
  if (matchedFavColor) {
    delta += PERSONALIZATION_BOUNDS.favoriteColorBonus;
    personalReasons.push(
      `Matches your preferred ${matchedFavColor} color palette.`
    );
  }

  const matchedDisliked = uniqueColorsInLook.find((c) => dislikedColors.has(c));
  if (matchedDisliked) {
    delta += PERSONALIZATION_BOUNDS.dislikedColorPenalty;
  }

  if (uniqueStylesInLook.some((s) => favStyles.has(s))) {
    delta += PERSONALIZATION_BOUNDS.preferredStyleBonus;
  }

  if (favOccasions.has(normalizeText(candidate.occasion))) {
    delta += PERSONALIZATION_BOUNDS.preferredOccasionBonus;
  }

  // Apply bounded learned signals over unique colors and styles
  let learnedColorBonus = 0;
  let learnedColorPenalty = 0;
  for (const color of uniqueColorsInLook) {
    const acceptedCount = getMapCount(profile.learnedSignals?.acceptedColors, color);
    const rejectedCount = getMapCount(profile.learnedSignals?.rejectedColors, color);
    learnedColorBonus = Math.max(learnedColorBonus, acceptedCount);
    learnedColorPenalty = Math.max(learnedColorPenalty, rejectedCount);
  }
  delta += Math.min(learnedColorBonus, PERSONALIZATION_BOUNDS.maxLearnedColorBonus);
  delta -= Math.min(
    learnedColorPenalty * 2,
    Math.abs(PERSONALIZATION_BOUNDS.maxLearnedColorPenalty)
  );

  let learnedStyleBonus = 0;
  let learnedStylePenalty = 0;
  for (const style of uniqueStylesInLook) {
    const acceptedCount = getMapCount(profile.learnedSignals?.acceptedStyles, style);
    const rejectedCount = getMapCount(profile.learnedSignals?.rejectedStyles, style);
    learnedStyleBonus = Math.max(learnedStyleBonus, acceptedCount);
    learnedStylePenalty = Math.max(learnedStylePenalty, rejectedCount);
  }
  delta += Math.min(learnedStyleBonus, PERSONALIZATION_BOUNDS.maxLearnedStyleBonus);
  delta -= Math.min(
    learnedStylePenalty * 2,
    Math.abs(PERSONALIZATION_BOUNDS.maxLearnedStylePenalty)
  );

  // Consume learned accepted occasion signal cleanly within bounds
  const normalizedOccasion = normalizeText(candidate.occasion);
  if (normalizedOccasion) {
    const acceptedOccasionCount = getMapCount(
      profile.learnedSignals?.acceptedOccasions,
      normalizedOccasion
    );
    delta += Math.min(
      acceptedOccasionCount,
      PERSONALIZATION_BOUNDS.maxLearnedOccasionBonus
    );
  }

  // Reward garments matching repeated preferred brands (explicit or purchase history)
  const preferredBrands = new Set(
    (Array.isArray(profile.preferredBrands) ? profile.preferredBrands : [])
      .map(normalizeText)
      .filter(Boolean)
  );
  if (preferredBrands.size > 0) {
    const hasPreferredBrand = (candidate.items || []).some((it) => {
      const b = normalizeText(it?.garment?.brand || '');
      return b && preferredBrands.has(b);
    });
    if (hasPreferredBrand) {
      delta += PERSONALIZATION_BOUNDS.preferredBrandBonus;
      personalReasons.push('Includes a brand matching your wardrobe history.');
    }
  }

  // Penalize repeating an exact outfit worn recently
  if (recentKeys.has(candidate.combinationKey)) {
    delta += PERSONALIZATION_BOUNDS.recentWearPenalty;
    personalReasons.push('You wore this exact combination recently.');
  }

  const boundedDelta = clamp(
    delta,
    PERSONALIZATION_BOUNDS.minDelta,
    PERSONALIZATION_BOUNDS.maxDelta
  );

  return { delta: boundedDelta, personalReasons };
};

/**
 * Applies user preferences, learned feedback signals, recent wear history,
 * and rejected-combination memory without altering existing scoring weights.
 */
export const applyPersonalizationToCandidates = ({
  candidates,
  profile,
  recentKeys = new Set(),
  rejectedKeys = new Set(),
}) => {
  const normalizedRejected = new Set(
    [...(rejectedKeys || [])].filter(Boolean)
  );
  const unrejectedCandidates =
    normalizedRejected.size > 0
      ? candidates.filter(
          (c) => !normalizedRejected.has(getCandidateCombinationKey(c))
        )
      : candidates;

  const allCandidatesRejectedFallback =
    candidates.length > 0 && unrejectedCandidates.length === 0;
  const activeCandidates = allCandidatesRejectedFallback
    ? candidates
    : unrejectedCandidates;

  const fallbackNotice =
    'All available wardrobe combinations for this request were previously rejected; showing best available fallback.';

  if (!profile?.personalizationEnabled) {
    const mapped = activeCandidates.map((c) => ({
      ...c,
      score: Math.round(clamp(c.baseScore, 0, 100)),
      explanation: allCandidatesRejectedFallback
        ? [...(c.reasons || []), fallbackNotice].join(' ')
        : (c.reasons || []).join(' '),
      source: 'rule-engine',
      ...(allCandidatesRejectedFallback ? { rejectedFallback: true } : {}),
    }));
    mapped.sort((a, b) => b.score - a.score);
    return {
      profile,
      engineMode: 'rule-based',
      allCandidatesRejectedFallback,
      outfits: diversifyRankedCandidates(mapped),
    };
  }

  const personalized = activeCandidates.map((candidate) => {
    const { delta, personalReasons } = computePersonalizationDelta({
      candidate,
      profile,
      recentKeys,
    });
    const finalScore = Math.round(clamp(candidate.baseScore + delta, 0, 100));
    const fullReasons = allCandidatesRejectedFallback
      ? [...personalReasons, fallbackNotice]
      : personalReasons;

    return {
      ...candidate,
      score: finalScore,
      explanation: fullReasons.join(' '),
      source: 'personalized-engine',
      ...(allCandidatesRejectedFallback ? { rejectedFallback: true } : {}),
    };
  });

  personalized.sort((a, b) => b.score - a.score);

  return {
    profile,
    engineMode: 'rule-based + personalized',
    allCandidatesRejectedFallback,
    outfits: diversifyRankedCandidates(personalized),
  };
};

/**
 * Resolves the best default occasion for Today's Pick without issuing extra API requests.
 * Respects explicit user choices, personalizationEnabled, learned acceptedOccasions,
 * preferredOccasions, and suitability (never selecting an occasion whose only options
 * are Closest Available fallbacks if a genuinely suitable occasion exists).
 */
export const resolvePreferredDefaultOccasion = ({
  garments = [],
  profile = null,
  explicitOccasion = null,
  seasonHint = null,
} = {}) => {
  if (
    explicitOccasion &&
    normalizeText(explicitOccasion) !== 'auto' &&
    SUPPORTED_OCCASIONS.includes(explicitOccasion)
  ) {
    return explicitOccasion;
  }

  const orderedCandidates = [];
  const pushUnique = (occ) => {
    const match = SUPPORTED_OCCASIONS.find(
      (s) => s.toLowerCase() === normalizeText(occ)
    );
    if (match && !orderedCandidates.includes(match)) {
      orderedCandidates.push(match);
    }
  };

  if (profile?.personalizationEnabled) {
    const learnedEntries = [];
    for (const occ of SUPPORTED_OCCASIONS) {
      const count = getMapCount(
        profile.learnedSignals?.acceptedOccasions,
        normalizeText(occ)
      );
      if (count > 0) {
        learnedEntries.push({ occ, count });
      }
    }
    learnedEntries.sort((a, b) => b.count - a.count);
    for (const entry of learnedEntries) {
      pushUnique(entry.occ);
    }

    for (const pref of profile.preferredOccasions || []) {
      pushUnique(pref);
    }
  }

  pushUnique('Casual');
  pushUnique('Other');

  // Return the highest-priority occasion that produces at least one genuinely suitable outfit
  for (const occ of orderedCandidates) {
    const ruleResult = generateRuleBasedCandidates(garments, {
      occasion: occ,
      seasonHint,
      limit: 6,
    });
    const hasSuitable = ruleResult.outfits.some(
      (o) => !String(o?.title || '').includes('Closest Available')
    );
    if (hasSuitable) {
      return occ;
    }
  }

  // Fallback if no occasion has fully suitable outfits (e.g., partial wardrobe)
  for (const occ of orderedCandidates) {
    const ruleResult = generateRuleBasedCandidates(garments, {
      occasion: occ,
      seasonHint,
      limit: 1,
    });
    if (ruleResult.outfits.length > 0) {
      return occ;
    }
  }

  return 'Casual';
};

/**
 * Classifies whether one historical PreferenceFeedback record is meaningful for
 * combination rejection memory ('rejected' | 'accepted' | 'neutral').
 */
export const classifyCombinationFeedbackDisposition = (entry) => {
  if (!entry) return 'neutral';
  const action = entry.action;
  const rating = typeof entry.rating === 'number' ? entry.rating : null;
  const reasons = Array.isArray(entry.reasons) ? entry.reasons : [];

  let hasPosReason = false;
  let hasNegReason = false;
  for (const raw of reasons) {
    const key = normalizeText(raw);
    if (POSITIVE_REASON_SET.has(key)) hasPosReason = true;
    if (NEGATIVE_REASON_SET.has(key)) hasNegReason = true;
  }

  if (action === 'rejected') {
    return 'rejected';
  }

  if (action === 'accepted') {
    return 'accepted';
  }

  if (action === 'rated') {
    if (rating !== null && rating <= 2 && !(hasPosReason && !hasNegReason)) {
      return 'rejected';
    }
    if (rating !== null && rating >= 4 && !(hasNegReason && !hasPosReason)) {
      return 'accepted';
    }
    return 'neutral';
  }

  if (action === 'worn') {
    if (rating !== null && rating <= 2 && !(hasPosReason && !hasNegReason)) {
      return 'rejected';
    }
    if (rating === null && hasNegReason && !hasPosReason) {
      return 'rejected';
    }
    return 'neutral';
  }

  return 'neutral';
};

/**
 * Resolves currently rejected combination keys for userId from feedback records
 * by evaluating the most recent meaningful disposition per exact garment set.
 */
export const resolveRejectedCombinationSet = (records = [], userId = null) => {
  if (!Array.isArray(records) || records.length === 0) {
    return new Set();
  }

  const ordered = [...records].sort((a, b) => {
    const timeDiff =
      new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime();
    if (timeDiff !== 0) return timeDiff;
    return String(b?._id || '').localeCompare(String(a?._id || ''));
  });

  const latestMeaningfulByCombo = new Map();
  for (const record of ordered) {
    if (userId && record?.userId && String(record.userId) !== String(userId)) {
      continue;
    }
    const key = normalizeCombinationKey(record?.garmentIds);
    if (!key || latestMeaningfulByCombo.has(key)) continue;

    const disposition = classifyCombinationFeedbackDisposition(record);
    if (disposition === 'rejected' || disposition === 'accepted') {
      latestMeaningfulByCombo.set(key, disposition);
    }
  }

  const rejectedKeys = new Set();
  for (const [key, disposition] of latestMeaningfulByCombo.entries()) {
    if (disposition === 'rejected') {
      rejectedKeys.add(key);
    }
  }
  return rejectedKeys;
};

/**
 * Fetches bounded, user-scoped rejection memory from PreferenceFeedback without
 * mutating profile counters.
 */
export const getRejectedCombinationKeys = async (
  userId,
  {
    historyWindowDays = REJECTION_MEMORY_CONFIG.historyWindowDays,
    maxRecords = REJECTION_MEMORY_CONFIG.maxFeedbackRecords,
  } = {}
) => {
  if (!userId) return new Set();

  const cutoff = new Date(Date.now() - historyWindowDays * 24 * 60 * 60 * 1000);
  const records = await PreferenceFeedback.find({
    userId,
    createdAt: { $gte: cutoff },
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(maxRecords)
    .lean();

  return resolveRejectedCombinationSet(records, userId);
};

export const personalizeOutfitCandidates = async (
  userId,
  candidates,
  { preloadedProfile = null } = {}
) => {
  const [profile, rejectedKeys] = await Promise.all([
    preloadedProfile
      ? Promise.resolve(preloadedProfile)
      : getOrCreateUserProfile(userId),
    getRejectedCombinationKeys(userId),
  ]);

  if (!profile.personalizationEnabled) {
    return applyPersonalizationToCandidates({
      candidates,
      profile,
      rejectedKeys,
    });
  }

  const recentHistory = await WearHistory.find({ userId })
    .sort({ wornAt: -1 })
    .limit(5)
    .lean();

  const recentKeys = new Set(
    recentHistory.map((entry) => normalizeCombinationKey(entry.garments || []))
  );

  return applyPersonalizationToCandidates({
    candidates,
    profile,
    recentKeys,
    rejectedKeys,
  });
};

export const POSITIVE_FEEDBACK_REASONS = [
  'Great color combination',
  'Comfortable',
  'Matches my style',
  'Suitable for the occasion',
];

export const NEGATIVE_FEEDBACK_REASONS = [
  'Poor color combination',
  "Doesn't match my style",
  'Uncomfortable',
  'Not suitable for the occasion',
  'Repeated outfit',
];

export const ALL_FEEDBACK_REASONS = [
  ...POSITIVE_FEEDBACK_REASONS,
  ...NEGATIVE_FEEDBACK_REASONS,
];

const POSITIVE_REASON_SET = new Set(
  POSITIVE_FEEDBACK_REASONS.map((r) => normalizeText(r))
);
const NEGATIVE_REASON_SET = new Set(
  NEGATIVE_FEEDBACK_REASONS.map((r) => normalizeText(r))
);
const CANONICAL_REASON_BY_NORMALIZED = new Map(
  ALL_FEEDBACK_REASONS.map((r) => [normalizeText(r), r])
);

/**
 * Validates optional or required integer star rating (1..5).
 */
export const parseAndValidateRating = (rating, { required = false } = {}) => {
  if (rating === null || rating === undefined || rating === '') {
    if (required) {
      return {
        valid: false,
        rating: null,
        message: 'Rating between 1 and 5 is required.',
      };
    }
    return { valid: true, rating: null };
  }

  if (
    typeof rating !== 'number' ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {
    return {
      valid: false,
      rating: null,
      message: 'Rating must be an integer between 1 and 5.',
    };
  }

  return { valid: true, rating };
};

/**
 * Validates and canonicalizes optional predefined feedback reasons.
 */
export const normalizeFeedbackReasons = (reasonsInput) => {
  if (reasonsInput === null || reasonsInput === undefined) {
    return { valid: true, reasons: [] };
  }

  if (!Array.isArray(reasonsInput)) {
    return {
      valid: false,
      reasons: [],
      message: 'Feedback reasons must be an array of strings.',
    };
  }

  const normalized = [];
  const seen = new Set();

  for (const item of reasonsInput) {
    if (typeof item !== 'string') {
      return {
        valid: false,
        reasons: [],
        message: 'Each feedback reason must be a string.',
      };
    }
    const key = normalizeText(item);
    if (!key) continue;
    const canonical = CANONICAL_REASON_BY_NORMALIZED.get(key);
    if (!canonical) {
      return {
        valid: false,
        reasons: [],
        message: `Unsupported feedback reason: "${item}".`,
      };
    }
    if (!seen.has(canonical)) {
      seen.add(canonical);
      normalized.push(canonical);
    }
  }

  return { valid: true, reasons: normalized };
};

/**
 * Determines feedback sentiment and whether it represents a validated signal
 * eligible to nudge learned preference counters without contradictory noise.
 */
export const evaluateFeedbackSignal = ({
  action,
  rating = null,
  reasons = [],
  hasVerifiedGarments = true,
} = {}) => {
  let hasPosReason = false;
  let hasNegReason = false;
  for (const r of reasons || []) {
    const key = normalizeText(r);
    if (POSITIVE_REASON_SET.has(key)) hasPosReason = true;
    if (NEGATIVE_REASON_SET.has(key)) hasNegReason = true;
  }

  let sentiment = '';
  if (typeof rating === 'number') {
    if (rating >= 4) sentiment = 'positive';
    else if (rating <= 2) sentiment = 'negative';
    else sentiment = 'neutral';
  } else if (hasPosReason && !hasNegReason) {
    sentiment = 'positive';
  } else if (hasNegReason && !hasPosReason) {
    sentiment = 'negative';
  } else if (hasPosReason && hasNegReason) {
    sentiment = 'mixed';
  } else if (action === 'accepted' || action === 'saved') {
    sentiment = 'positive';
  } else if (action === 'rejected') {
    sentiment = 'negative';
  }

  if (!hasVerifiedGarments) {
    return { sentiment, isPositive: false, isNegative: false };
  }

  let isPositive = false;
  let isNegative = false;

  if (action === 'accepted' || action === 'saved') {
    isPositive = true;
  } else if (action === 'rejected') {
    isNegative = true;
  } else if (action === 'worn') {
    if (typeof rating === 'number') {
      isPositive = rating >= 4 && !(hasNegReason && !hasPosReason);
      isNegative = rating <= 2 && !(hasPosReason && !hasNegReason);
    } else if (!(hasNegReason && !hasPosReason)) {
      isPositive = true;
    }
  } else if (action === 'rated' && typeof rating === 'number') {
    // Only allow unambiguous validated ratings to adjust learnedSignals
    isPositive = rating >= 4 && !(hasNegReason && !hasPosReason);
    isNegative = rating <= 2 && !(hasPosReason && !hasNegReason);
  }

  return { sentiment, isPositive, isNegative };
};

/**
 * Records explicit user feedback (accepted, rejected, saved, worn, rated)
 * and updates learned preference counters on the user's profile without
 * allowing repeated identical-polarity submissions to inflate signals.
 */
export const recordFeedbackAndUpdateProfile = async ({
  userId,
  outfitId = null,
  garmentIds = [],
  occasion = 'Casual',
  action,
  rating = null,
  reasons = [],
  reason = '',
  worn = false,
  colors = [],
  styles = [],
}) => {
  const uniqueGarmentIds = [...new Set((garmentIds || []).map(String))].sort();
  const combinationKey = uniqueGarmentIds.join('-');
  const resolvedReasonText =
    reasons.length > 0 ? reasons.join(', ') : String(reason || '').trim();

  const { isPositive, isNegative } = evaluateFeedbackSignal({
    action,
    rating,
    reasons,
    hasVerifiedGarments: colors.length > 0 || styles.length > 0 || uniqueGarmentIds.length > 0,
  });

  // Check if same-polarity feedback for this combination was already applied recently (24h)
  let alreadySignaledRecently = false;
  if ((isPositive || isNegative) && combinationKey) {
    const windowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentEntries = await PreferenceFeedback.find({
      userId,
      createdAt: { $gte: windowStart },
    })
      .limit(50)
      .lean();

    alreadySignaledRecently = recentEntries.some((entry) => {
      const entryKey = (entry.garmentIds || []).map(String).sort().join('-');
      if (entryKey !== combinationKey) return false;
      const entryEval = evaluateFeedbackSignal({
        action: entry.action,
        rating: entry.rating,
        reasons: entry.reasons || [],
        hasVerifiedGarments: true,
      });
      return (isPositive && entryEval.isPositive) || (isNegative && entryEval.isNegative);
    });
  }

  const feedback = await PreferenceFeedback.create({
    userId,
    outfitId,
    garmentIds,
    occasion,
    action,
    rating,
    reason: resolvedReasonText,
    reasons,
    worn: Boolean(worn || action === 'worn'),
    contextColors: colors,
    contextStyles: styles,
  });

  const profile = await getOrCreateUserProfile(userId);
  let signalUpdated = false;

  if (!alreadySignaledRecently && (isPositive || isNegative)) {
    const uniqueColors = extractUniqueProfileColorTokens(colors);
    const uniqueStyles = extractUniqueStyles(styles);

    if (isPositive) {
      uniqueColors.forEach((c) =>
        incrementMapCount(profile.learnedSignals.acceptedColors, c, 1)
      );
      uniqueStyles.forEach((s) =>
        incrementMapCount(profile.learnedSignals.acceptedStyles, s, 1)
      );
      incrementMapCount(profile.learnedSignals.acceptedOccasions, occasion, 1);
      signalUpdated = true;
    } else if (isNegative) {
      uniqueColors.forEach((c) =>
        incrementMapCount(profile.learnedSignals.rejectedColors, c, 1)
      );
      uniqueStyles.forEach((s) =>
        incrementMapCount(profile.learnedSignals.rejectedStyles, s, 1)
      );
      signalUpdated = true;
    }

    if (signalUpdated) {
      await profile.save();
    }
  }

  return { feedback, profile, signalUpdated };
};


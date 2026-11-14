import UserProfile from '../models/UserProfile.js';
import PreferenceFeedback from '../models/PreferenceFeedback.js';
import WearHistory from '../models/WearHistory.js';
import { normalizeText } from './recommendationEngine.js';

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
 * Applies user preferences, learned feedback signals, and recent wear history
 * to re-rank rule-based outfit candidates.
 */
export const personalizeOutfitCandidates = async (userId, candidates) => {
  const profile = await getOrCreateUserProfile(userId);

  if (!profile.personalizationEnabled) {
    return {
      profile,
      engineMode: 'rule-based',
      outfits: candidates.map((c) => ({
        ...c,
        score: c.baseScore,
        explanation: c.reasons.join(' '),
        source: 'rule-engine',
      })),
    };
  }

  const recentHistory = await WearHistory.find({ userId })
    .sort({ wornAt: -1 })
    .limit(5)
    .lean();

  const recentKeys = new Set(
    recentHistory.map((entry) =>
      (entry.garments || []).map(String).sort().join('-')
    )
  );

  const favColors = new Set((profile.favoriteColors || []).map(normalizeText));
  const dislikedColors = new Set((profile.dislikedColors || []).map(normalizeText));
  const favStyles = new Set((profile.stylePreferences || []).map(normalizeText));
  const favOccasions = new Set((profile.preferredOccasions || []).map(normalizeText));

  const personalized = candidates.map((candidate) => {
    let score = candidate.baseScore;
    const personalReasons = [...candidate.reasons];

    const colorsInLook = candidate.items.map((i) => normalizeText(i.garment.color));
    const stylesInLook = candidate.items.map((i) => normalizeText(i.garment.style));

    const matchedFavColor = colorsInLook.find((c) => favColors.has(c));
    if (matchedFavColor) {
      score += 7;
      personalReasons.push(
        `Matches your preferred ${matchedFavColor} color palette.`
      );
    }

    const matchedDisliked = colorsInLook.find((c) => dislikedColors.has(c));
    if (matchedDisliked) {
      score -= 12;
    }

    if (stylesInLook.some((s) => favStyles.has(s))) {
      score += 6;
    }

    if (favOccasions.has(normalizeText(candidate.occasion))) {
      score += 3;
    }

    // Apply learned signals from past accepted/rejected recommendations
    for (const color of colorsInLook) {
      const acceptedCount = getMapCount(profile.learnedSignals?.acceptedColors, color);
      const rejectedCount = getMapCount(profile.learnedSignals?.rejectedColors, color);
      score += Math.min(acceptedCount * 2, 10);
      score -= Math.min(rejectedCount * 3, 12);
    }

    for (const style of stylesInLook) {
      const acceptedCount = getMapCount(profile.learnedSignals?.acceptedStyles, style);
      const rejectedCount = getMapCount(profile.learnedSignals?.rejectedStyles, style);
      score += Math.min(acceptedCount * 2, 8);
      score -= Math.min(rejectedCount * 3, 10);
    }

    // Penalize repeating an exact outfit worn recently
    if (recentKeys.has(candidate.combinationKey)) {
      score -= 10;
      personalReasons.push('You wore this exact combination recently.');
    }

    return {
      ...candidate,
      score,
      explanation: personalReasons.join(' '),
      source: 'personalized-engine',
    };
  });

  personalized.sort((a, b) => b.score - a.score);

  return {
    profile,
    engineMode: 'rule-based + personalized',
    outfits: personalized,
  };
};

/**
 * Records explicit user feedback (accepted, rejected, saved, worn, rated)
 * and updates learned preference counters on the user's profile.
 */
export const recordFeedbackAndUpdateProfile = async ({
  userId,
  outfitId = null,
  garmentIds = [],
  occasion = 'Casual',
  action,
  rating = null,
  reason = '',
  colors = [],
  styles = [],
}) => {
  const feedback = await PreferenceFeedback.create({
    userId,
    outfitId,
    garmentIds,
    occasion,
    action,
    rating,
    reason,
    contextColors: colors,
    contextStyles: styles,
  });

  const profile = await getOrCreateUserProfile(userId);

  const isPositive =
    action === 'accepted' ||
    action === 'saved' ||
    action === 'worn' ||
    (action === 'rated' && typeof rating === 'number' && rating >= 4);

  const isNegative =
    action === 'rejected' ||
    (action === 'rated' && typeof rating === 'number' && rating <= 2);

  if (isPositive) {
    colors.forEach((c) => incrementMapCount(profile.learnedSignals.acceptedColors, c, 1));
    styles.forEach((s) => incrementMapCount(profile.learnedSignals.acceptedStyles, s, 1));
    incrementMapCount(profile.learnedSignals.acceptedOccasions, occasion, 1);
  } else if (isNegative) {
    colors.forEach((c) => incrementMapCount(profile.learnedSignals.rejectedColors, c, 1));
    styles.forEach((s) => incrementMapCount(profile.learnedSignals.rejectedStyles, s, 1));
  }

  await profile.save();

  return { feedback, profile };
};


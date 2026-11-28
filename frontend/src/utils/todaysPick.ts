import type { OutfitRecommendation, PreferredSeason } from '../types/vybe';

export const TODAY_SEASONS: readonly PreferredSeason[] = [
  'All-Season',
  'Summer',
  'Winter',
  'Monsoon',
] as const;

export type TodaySeasonOption = PreferredSeason;

export const resolveInitialTodaySeason = (
  preferredSeason?: string | null
): TodaySeasonOption => {
  const normalized = (preferredSeason || '').trim().toLowerCase();
  const matched = TODAY_SEASONS.find(
    (season) => season.toLowerCase() === normalized
  );
  return matched ?? 'All-Season';
};

export const resolveSeasonQueryParam = (
  season?: string | null
): string | undefined => {
  const trimmed = (season || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'all-season') {
    return undefined;
  }
  return trimmed;
};

const hasSeasonTag = (
  outfit: OutfitRecommendation,
  targetSeason: string
): boolean =>
  (outfit.items || []).some(
    (item) =>
      (item.garment?.season || '').trim().toLowerCase() === targetSeason
  );

export const selectTodaysPick = (
  outfits: OutfitRecommendation[],
  seasonContext?: string | null
): OutfitRecommendation | null => {
  if (!Array.isArray(outfits) || outfits.length === 0) return null;

  // Prefer genuinely suitable looks over Closest Available fallbacks
  const suitable = outfits.filter(
    (o) => !o.title?.includes('Closest Available')
  );
  const pool = suitable.length > 0 ? suitable : outfits;

  const normalizedSeason = (seasonContext || '').trim().toLowerCase();
  if (!normalizedSeason || normalizedSeason === 'all-season') {
    return pool[0];
  }

  if (normalizedSeason === 'summer') {
    const exactSummer = pool.filter(
      (o) => hasSeasonTag(o, 'summer') && !hasSeasonTag(o, 'winter')
    );
    if (exactSummer.length > 0) return exactSummer[0];

    const nonWinter = pool.filter((o) => !hasSeasonTag(o, 'winter'));
    if (nonWinter.length > 0) return nonWinter[0];
  } else if (normalizedSeason === 'winter') {
    const exactWinter = pool.filter(
      (o) => hasSeasonTag(o, 'winter') && !hasSeasonTag(o, 'summer')
    );
    if (exactWinter.length > 0) return exactWinter[0];

    const anyWinter = pool.filter((o) => hasSeasonTag(o, 'winter'));
    if (anyWinter.length > 0) return anyWinter[0];
  } else if (normalizedSeason === 'monsoon') {
    const exactMonsoon = pool.filter((o) => hasSeasonTag(o, 'monsoon'));
    if (exactMonsoon.length > 0) return exactMonsoon[0];

    const nonWinter = pool.filter((o) => !hasSeasonTag(o, 'winter'));
    if (nonWinter.length > 0) return nonWinter[0];
  }

  return pool[0];
};

export const hasExactSeasonMatch = (
  outfit: OutfitRecommendation | null,
  seasonContext?: string | null
): boolean => {
  const normalizedSeason = (seasonContext || '').trim().toLowerCase();
  if (!outfit || !normalizedSeason || normalizedSeason === 'all-season') {
    return true;
  }
  return hasSeasonTag(outfit, normalizedSeason);
};


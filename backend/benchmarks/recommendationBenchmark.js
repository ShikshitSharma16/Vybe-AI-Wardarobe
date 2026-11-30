/**
 * VYBE Offline Recommendation Benchmark Runner
 *
 * Compares three baselines over an identical rule-generated candidate universe:
 *   1. Random baseline (Mulberry32 seeded sampling without replacement)
 *   2. Rule-only baseline (direct generateRuleBasedCandidates output, no personalization)
 *   3. Full VYBE engine (profile scoring + recent-wear penalty + rejection memory + diversity)
 *
 * Runs 100% in-memory on controlled synthetic persona fixtures with zero MongoDB,
 * Express, or external network dependencies.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

import {
  extractColorTokens,
  generateRuleBasedCandidates,
  getCoreCombinationKey,
  normalizeText,
} from '../src/services/recommendationEngine.js';
import {
  REJECTION_MEMORY_CONFIG,
  applyPersonalizationToCandidates,
  getCandidateCombinationKey,
  normalizeCombinationKey,
  resolvePreferredDefaultOccasion,
  resolveRejectedCombinationSet,
} from '../src/services/personalizationService.js';
import {
  AUTO_OCCASION_SCENARIOS,
  BENCHMARK_REFERENCE_DATE,
  BENCHMARK_REFERENCE_ISO,
  PERSONAS_BY_ID,
  PRIMARY_SCENARIOS,
  SYNTHETIC_DATA_DECLARATION,
  SYNTHETIC_PERSONAS,
} from './personas.fixtures.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_K = 5;
export const DEFAULT_RANDOM_TRIALS = 30;
export const DEFAULT_SEED_START = 1;
export const DEFAULT_WARMUP_ITERATIONS = 5;
export const DEFAULT_LATENCY_ITERATIONS = 20;
export const DEFAULT_OUTPUT_DIR = path.join(__dirname, 'results');

export const OUTPUT_FILENAMES = {
  json: 'recommendation_benchmark_results.json',
  scenariosCsv: 'recommendation_benchmark_scenarios.csv',
  summaryCsv: 'recommendation_benchmark_summary.csv',
};

/**
 * Deterministic 32-bit Mulberry32 PRNG.
 */
export const createMulberry32 = (seed) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Samples up to `count` unique items without replacement using the supplied RNG.
 * Never mutates the input pool and never returns duplicate entries.
 */
export const sampleWithoutReplacement = (pool = [], count = DEFAULT_K, rng = Math.random) => {
  if (!Array.isArray(pool) || pool.length === 0 || count <= 0) return [];
  const copy = [...pool];
  const limit = Math.min(count, copy.length);
  for (let i = 0; i < limit; i += 1) {
    const j = i + Math.floor(rng() * (copy.length - i));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, limit);
};

/**
 * Extracts normalized combination key from an outfit candidate matching WearHistory matching logic.
 */
export const extractCandidateItemKey = (candidate) => {
  const ids = (candidate?.items || [])
    .map((item) => item?.garment?._id || item?.garment)
    .filter(Boolean);
  return normalizeCombinationKey(ids);
};

export const isClosestAvailableFallback = (candidate) =>
  Boolean(
    candidate?.titleSuffix === 'Closest Available' ||
      String(candidate?.title || '').includes('Closest Available')
  );

/**
 * Resolves scenario inputs without leaking evaluation oracles or cross-baseline state.
 */
export const buildScenarioInputs = (
  scenario,
  {
    personasById = PERSONAS_BY_ID,
    k = DEFAULT_K,
    referenceDate = BENCHMARK_REFERENCE_DATE,
    poolLimitOverride = null,
  } = {}
) => {
  const persona = personasById[scenario.personaId];
  if (!persona) {
    throw new Error(`Unknown synthetic personaId: ${scenario.personaId}`);
  }

  const poolLimit =
    typeof poolLimitOverride === 'number' && poolLimitOverride > 0
      ? poolLimitOverride
      : Math.max(k * 3, 12);

  const rulePoolResult = generateRuleBasedCandidates(persona.garments, {
    occasion: scenario.occasion,
    colorHint: scenario.colorHint || null,
    seasonHint: scenario.seasonHint || null,
    limit: poolLimit,
  });

  const commonPool = rulePoolResult.outfits;

  const cutoffMs =
    referenceDate.getTime() -
    REJECTION_MEMORY_CONFIG.historyWindowDays * 24 * 60 * 60 * 1000;

  let scopedFeedback = scenario.hasFeedback
    ? persona.preferenceFeedback
        .filter((r) => new Date(r.createdAt).getTime() >= cutoffMs)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, REJECTION_MEMORY_CONFIG.maxFeedbackRecords)
    : [];

  if (scenario.forceAllCandidatesRejected && commonPool.length > 0) {
    scopedFeedback = commonPool.map((candidate, idx) => ({
      _id: `67990000000000000000${String(idx + 1).padStart(4, '0')}`,
      userId: persona.profile.userId,
      outfitId: null,
      garmentIds: (candidate.items || []).map((i) => i.garment._id),
      occasion: scenario.occasion,
      action: 'rejected',
      rating: 1,
      reason: 'Forced scenario fallback test',
      reasons: ['Forced all-rejected scenario'],
      worn: false,
      contextColors: [],
      contextStyles: [],
      createdAt: new Date(referenceDate.getTime() - (idx + 1) * 3600 * 1000),
    }));
  }

  const rejectedKeys = resolveRejectedCombinationSet(
    scopedFeedback,
    persona.profile.userId
  );

  const recentEntries = scenario.hasHistory
    ? [...persona.wearHistory]
        .sort((a, b) => new Date(b.wornAt).getTime() - new Date(a.wornAt).getTime())
        .slice(0, 5)
    : [];
  const recentKeys = new Set(
    recentEntries.map((entry) => normalizeCombinationKey(entry.garments || [])).filter(Boolean)
  );

  const fullVybeProfile = {
    ...persona.profile,
    learnedSignals: {
      acceptedColors: { ...(persona.profile.learnedSignals?.acceptedColors || {}) },
      rejectedColors: { ...(persona.profile.learnedSignals?.rejectedColors || {}) },
      acceptedStyles: { ...(persona.profile.learnedSignals?.acceptedStyles || {}) },
      rejectedStyles: { ...(persona.profile.learnedSignals?.rejectedStyles || {}) },
      acceptedOccasions: { ...(persona.profile.learnedSignals?.acceptedOccasions || {}) },
    },
  };

  return {
    persona,
    garments: persona.garments,
    poolLimit,
    commonPool,
    fullVybeProfile,
    recentKeys,
    rejectedKeys,
    heldOutOracle: scenario.heldOutOracle,
  };
};

/**
 * Random Baseline: seeded uniform sampling without replacement from the shared candidate pool.
 * Strictly isolated from UserProfile preferences, WearHistory, and PreferenceFeedback.
 */
export const runRandomBaseline = ({ commonPool, k = DEFAULT_K, seed = 1 }) => {
  const rng = createMulberry32(seed);
  return {
    outfits: sampleWithoutReplacement(commonPool, k, rng),
    engineMode: 'random-baseline',
  };
};

/**
 * Rule-Only Baseline: selects rule-ranked top K directly from the rule engine's candidate pool.
 * Never calls applyPersonalizationToCandidates() and never sees rejection or recent-wear keys.
 */
export const runRuleOnlyBaseline = ({ commonPool, k = DEFAULT_K }) => ({
  outfits: Array.isArray(commonPool) ? commonPool.slice(0, k) : [],
  engineMode: 'rule-based-direct',
});

/**
 * Full VYBE Engine: reproduces production personalization pipeline in-memory.
 */
export const runFullVybeBaseline = ({
  commonPool,
  profile,
  recentKeys,
  rejectedKeys,
  k = DEFAULT_K,
}) => {
  const personalizedResult = applyPersonalizationToCandidates({
    candidates: commonPool,
    profile,
    recentKeys,
    rejectedKeys,
  });
  return {
    outfits: personalizedResult.outfits.slice(0, k),
    engineMode: personalizedResult.engineMode,
    allCandidatesRejectedFallback: Boolean(
      personalizedResult.allCandidatesRejectedFallback
    ),
  };
};

const getNormalizedOutfitTokens = (outfit) => {
  const colorTokens = new Set();
  const categories = new Set();
  const styles = new Set();
  const seasons = new Set();

  for (const item of outfit?.items || []) {
    const garment = item?.garment;
    if (!garment) continue;
    const cTokens = extractColorTokens(garment.color);
    if (cTokens.length > 0) {
      cTokens.forEach((t) => colorTokens.add(t));
    } else if (garment.color) {
      colorTokens.add(normalizeText(garment.color));
    }
    if (garment.category) categories.add(normalizeText(garment.category));
    if (garment.style) styles.add(normalizeText(garment.style));
    if (garment.season) seasons.add(normalizeText(garment.season));
  }

  return { colorTokens, categories, styles, seasons };
};

const hasSeasonConflict = (seasons, expectedSeason) => {
  if (!expectedSeason) return false;
  const target = normalizeText(expectedSeason);
  if (target === 'summer') {
    return seasons.has('winter');
  }
  if (target === 'winter') {
    return seasons.has('summer');
  }
  return false;
};

/**
 * Independent Held-Out Preference-Alignment Oracle.
 * Evaluates ONLY declared synthetic preference traits and constraints:
 *   - targetColors, targetStyles, avoidColors, avoidCategories, expectedSeason
 *   - plus structural fallback guard (!isClosestAvailableFallback)
 *
 * Strictly NEVER inspects rejectedKeys, recentKeys, freshness, rejection avoidance,
 * or any direct output of personalization. Does not claim to measure real human satisfaction.
 *
 * Graded Gain (0..3):
 *   0 if Closest Available fallback OR contains avoidColors/avoidCategories
 *   1 if compliant base outfit (no positive preference match, or clashes with expectedSeason)
 *   2 if matches targetColors OR targetStyles without expectedSeason conflict
 *   3 if matches BOTH targetColors AND targetStyles without expectedSeason conflict
 * Binary alignment rel = gain >= 2 ? 1 : 0.
 */
export const scorePreferenceAlignment = (outfit, heldOutOracle = {}) => {
  if (!outfit) return { gain: 0, binaryRel: 0 };

  const isFallback = isClosestAvailableFallback(outfit);
  const { colorTokens, categories, styles, seasons } = getNormalizedOutfitTokens(outfit);

  const avoidColors = new Set((heldOutOracle.avoidColors || []).map(normalizeText));
  const avoidCategories = new Set((heldOutOracle.avoidCategories || []).map(normalizeText));
  const targetColors = new Set((heldOutOracle.targetColors || []).map(normalizeText));
  const targetStyles = new Set((heldOutOracle.targetStyles || []).map(normalizeText));

  const hasAvoidedColor = [...colorTokens].some((c) => avoidColors.has(c));
  const hasAvoidedCategory = [...categories].some((c) => avoidCategories.has(c));

  if (isFallback || hasAvoidedColor || hasAvoidedCategory) {
    return { gain: 0, binaryRel: 0 };
  }

  const matchesTargetColor = [...colorTokens].some((c) => targetColors.has(c));
  const matchesTargetStyle = [...styles].some((s) => targetStyles.has(s));
  const seasonClashes = hasSeasonConflict(seasons, heldOutOracle.expectedSeason);

  let gain = 1;
  if (!seasonClashes && (matchesTargetColor || matchesTargetStyle)) {
    gain += 1;
  }
  if (!seasonClashes && matchesTargetColor && matchesTargetStyle) {
    gain += 1;
  }

  return {
    gain,
    binaryRel: gain >= 2 ? 1 : 0,
  };
};

export const computeDcg = (gains = []) =>
  gains.reduce((sum, g, idx) => sum + (2 ** g - 1) / Math.log2(idx + 2), 0);

/**
 * Evaluates structural, preference-alignment, rejection, freshness, and diversity metrics
 * with strict scenario-level eligibility denominators.
 */
export const evaluateOutfitList = ({
  outfits = [],
  commonPool = [],
  k = DEFAULT_K,
  heldOutOracle = {},
  rejectedKeys = new Set(),
  recentKeys = new Set(),
}) => {
  const n = outfits.length;
  const effectiveCutoff = Math.min(k, commonPool.length);

  // Pool-level mechanism eligibility (identical for Random, Rule-Only, and Full VYBE)
  const poolRejectionCount = commonPool.filter((c) =>
    rejectedKeys.has(getCandidateCombinationKey(c))
  ).length;
  const poolHasUnrejectedAlternative =
    commonPool.length > 0 && poolRejectionCount < commonPool.length;
  const isForcedAllRejected = commonPool.length > 0 && !poolHasUnrejectedAlternative;
  const rejectionEligible = poolRejectionCount > 0 && poolHasUnrejectedAlternative;

  const poolHistoryCount = commonPool.filter((c) =>
    recentKeys.has(extractCandidateItemKey(c))
  ).length;
  const freshnessEligible = poolHistoryCount > 0;

  if (n === 0) {
    return {
      returnedCount: 0,
      effectiveCutoff,
      rejectionEligible,
      freshnessEligible,
      isForcedAllRejected,

      nonFallbackNumerator: 0,
      nonFallbackDenominator: 0,
      nonFallbackRate: 0,
      completeLookNumerator: 0,
      completeLookDenominator: 0,
      completeLookRate: 0,
      criticalCompleteNumerator: 0,
      criticalCompleteDenominator: 0,
      criticalCompleteRate: 0,
      fallbackCount: 0,

      preferenceAlignmentPrecisionNumerator: 0,
      preferenceAlignmentPrecisionDenominator: 0,
      preferenceAlignmentPrecisionAtK: 0,
      preferenceAlignmentNdcgDcg: 0,
      preferenceAlignmentNdcgIdcg: 0,
      preferenceAlignmentNdcgAtK: 0,
      meanPreferenceOracleGain: 0,

      rejectionAvoidanceNumerator: null,
      rejectionLeakageCount: rejectionEligible ? 0 : null,
      rejectionDenominator: rejectionEligible ? 0 : 0,
      rejectionAvoidanceRate: null,
      rejectionLeakageRate: null,

      forcedFallbackRejectionLeakageCount: isForcedAllRejected ? 0 : null,
      forcedFallbackRejectionDenominator: isForcedAllRejected ? 0 : 0,
      forcedFallbackRejectionLeakageRate: isForcedAllRejected ? 0 : null,

      freshnessNumerator: null,
      recentRepeatCount: freshnessEligible ? 0 : null,
      freshnessDenominator: 0,
      freshnessRate: null,

      coreOutfitDiversityNumerator: 0,
      coreOutfitDiversityDenominator: 0,
      coreOutfitDiversity: 0,
    };
  }

  let nonFallbackCount = 0;
  let fallbackCount = 0;
  let completeLookCount = 0;
  let criticalCompleteCount = 0;
  let relCount = 0;
  let gainSum = 0;
  const returnedGains = [];
  let rawRejectionHitCount = 0;
  let rawRecentRepeatCount = 0;
  const uniqueCoreKeys = new Set();

  for (const outfit of outfits) {
    const isFallback = isClosestAvailableFallback(outfit);
    if (isFallback) {
      fallbackCount += 1;
    } else {
      nonFallbackCount += 1;
    }

    const missing = Array.isArray(outfit.missingItems) ? outfit.missingItems : [];
    if (missing.length === 0) {
      completeLookCount += 1;
    }
    const hasHighMissing = missing.some((m) => m?.priority === 'high');
    if (!hasHighMissing) {
      criticalCompleteCount += 1;
    }

    const relevance = scorePreferenceAlignment(outfit, heldOutOracle);
    relCount += relevance.binaryRel;
    gainSum += relevance.gain;
    returnedGains.push(relevance.gain);

    const comboKey = getCandidateCombinationKey(outfit);
    if (comboKey && rejectedKeys.has(comboKey)) {
      rawRejectionHitCount += 1;
    }

    const itemKey = extractCandidateItemKey(outfit);
    if (itemKey && recentKeys.has(itemKey)) {
      rawRecentRepeatCount += 1;
    }

    const coreKey = getCoreCombinationKey(outfit) || comboKey;
    if (coreKey) {
      uniqueCoreKeys.add(coreKey);
    }
  }

  // Ideal DCG@K strictly from independent preference-alignment oracle over commonPool
  const idealGains = commonPool
    .map((c) => scorePreferenceAlignment(c, heldOutOracle).gain)
    .sort((a, b) => b - a)
    .slice(0, effectiveCutoff);

  const dcg = computeDcg(returnedGains);
  const idcg = computeDcg(idealGains);
  const preferenceAlignmentNdcgAtK = idcg > 0 ? dcg / idcg : 0;

  return {
    returnedCount: n,
    effectiveCutoff,
    rejectionEligible,
    freshnessEligible,
    isForcedAllRejected,

    nonFallbackNumerator: nonFallbackCount,
    nonFallbackDenominator: n,
    nonFallbackRate: nonFallbackCount / n,
    completeLookNumerator: completeLookCount,
    completeLookDenominator: n,
    completeLookRate: completeLookCount / n,
    criticalCompleteNumerator: criticalCompleteCount,
    criticalCompleteDenominator: n,
    criticalCompleteRate: criticalCompleteCount / n,
    fallbackCount,

    preferenceAlignmentPrecisionNumerator: relCount,
    preferenceAlignmentPrecisionDenominator: n,
    preferenceAlignmentPrecisionAtK: relCount / n,
    preferenceAlignmentNdcgDcg: dcg,
    preferenceAlignmentNdcgIdcg: idcg,
    preferenceAlignmentNdcgAtK,
    meanPreferenceOracleGain: gainSum / n,

    // Strictly scoped to rejection-eligible non-fallback scenarios
    rejectionAvoidanceNumerator: rejectionEligible ? n - rawRejectionHitCount : null,
    rejectionLeakageCount: rejectionEligible ? rawRejectionHitCount : null,
    rejectionDenominator: rejectionEligible ? n : 0,
    rejectionAvoidanceRate: rejectionEligible ? (n - rawRejectionHitCount) / n : null,
    rejectionLeakageRate: rejectionEligible ? rawRejectionHitCount / n : null,

    // Separately isolated forced all-rejected fallback diagnostic
    forcedFallbackRejectionLeakageCount: isForcedAllRejected ? rawRejectionHitCount : null,
    forcedFallbackRejectionDenominator: isForcedAllRejected ? n : 0,
    forcedFallbackRejectionLeakageRate: isForcedAllRejected ? rawRejectionHitCount / n : null,

    // Strictly scoped to history-eligible scenarios
    freshnessNumerator: freshnessEligible ? n - rawRecentRepeatCount : null,
    recentRepeatCount: freshnessEligible ? rawRecentRepeatCount : null,
    freshnessDenominator: freshnessEligible ? n : 0,
    freshnessRate: freshnessEligible ? (n - rawRecentRepeatCount) / n : null,

    coreOutfitDiversityNumerator: uniqueCoreKeys.size,
    coreOutfitDiversityDenominator: n,
    coreOutfitDiversity: uniqueCoreKeys.size / n,
  };
};

export const computeDistributionStats = (values = []) => {
  const valid = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) {
    return { count: 0, mean: 0, median: 0, stdDev: 0, iqr: 0, p95: 0, min: 0, max: 0 };
  }
  const sorted = [...valid].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;

  const percentile = (p) => {
    if (count === 1) return sorted[0];
    const idx = p * (count - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    const frac = idx - lo;
    return sorted[lo] * (1 - frac) + sorted[hi] * frac;
  };

  const variance =
    count > 1
      ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (count - 1)
      : 0;

  return {
    count,
    mean,
    median: percentile(0.5),
    stdDev: Math.sqrt(variance),
    iqr: percentile(0.75) - percentile(0.25),
    p95: percentile(0.95),
    min: sorted[0],
    max: sorted[count - 1],
  };
};

const measureExecutionLatencies = (
  fn,
  { warmupIterations = DEFAULT_WARMUP_ITERATIONS, timedIterations = DEFAULT_LATENCY_ITERATIONS } = {}
) => {
  for (let i = 0; i < warmupIterations; i += 1) {
    fn(i);
  }
  const samplesMs = [];
  for (let i = 0; i < timedIterations; i += 1) {
    const start = performance.now();
    fn(i);
    samplesMs.push(performance.now() - start);
  }
  const stats = computeDistributionStats(samplesMs);
  return {
    iterations: timedIterations,
    medianMs: stats.median,
    p95Ms: stats.p95,
    maxMs: stats.max,
    meanMs: stats.mean,
  };
};

const roundMetric = (val, decimals = 4) => {
  if (val === null || val === undefined) return '';
  return typeof val === 'number' && Number.isFinite(val) ? Number(val.toFixed(decimals)) : val;
};

// Universal metrics defined across every non-empty scenario
export const UNIVERSAL_METRIC_SPECS = [
  {
    key: 'nonFallbackRate',
    numeratorKey: 'nonFallbackNumerator',
    denominatorKey: 'nonFallbackDenominator',
  },
  {
    key: 'completeLookRate',
    numeratorKey: 'completeLookNumerator',
    denominatorKey: 'completeLookDenominator',
  },
  {
    key: 'criticalCompleteRate',
    numeratorKey: 'criticalCompleteNumerator',
    denominatorKey: 'criticalCompleteDenominator',
  },
  {
    key: 'fallbackCount',
    numeratorKey: 'fallbackCount',
    denominatorKey: 'nonFallbackDenominator',
  },
  {
    key: 'preferenceAlignmentPrecisionAtK',
    numeratorKey: 'preferenceAlignmentPrecisionNumerator',
    denominatorKey: 'preferenceAlignmentPrecisionDenominator',
  },
  {
    key: 'preferenceAlignmentNdcgAtK',
    numeratorKey: null,
    denominatorKey: null,
  },
  {
    key: 'meanPreferenceOracleGain',
    numeratorKey: null,
    denominatorKey: null,
  },
  {
    key: 'coreOutfitDiversity',
    numeratorKey: 'coreOutfitDiversityNumerator',
    denominatorKey: 'coreOutfitDiversityDenominator',
  },
];

// Rejection metrics defined strictly on rejection-eligible non-fallback scenarios
export const REJECTION_METRIC_SPECS = [
  {
    key: 'rejectionAvoidanceRate',
    numeratorKey: 'rejectionAvoidanceNumerator',
    denominatorKey: 'rejectionDenominator',
  },
  {
    key: 'rejectionLeakageRate',
    numeratorKey: 'rejectionLeakageCount',
    denominatorKey: 'rejectionDenominator',
  },
];

// Freshness metrics defined strictly on history-eligible scenarios
export const FRESHNESS_METRIC_SPECS = [
  {
    key: 'freshnessRate',
    numeratorKey: 'freshnessNumerator',
    denominatorKey: 'freshnessDenominator',
  },
  {
    key: 'recentRepeatCount',
    numeratorKey: 'recentRepeatCount',
    denominatorKey: 'freshnessDenominator',
  },
];

const ALL_TRIAL_SCALAR_KEYS = [
  'returnedCount',
  'nonFallbackNumerator',
  'nonFallbackDenominator',
  'nonFallbackRate',
  'completeLookNumerator',
  'completeLookDenominator',
  'completeLookRate',
  'criticalCompleteNumerator',
  'criticalCompleteDenominator',
  'criticalCompleteRate',
  'fallbackCount',
  'preferenceAlignmentPrecisionNumerator',
  'preferenceAlignmentPrecisionDenominator',
  'preferenceAlignmentPrecisionAtK',
  'preferenceAlignmentNdcgDcg',
  'preferenceAlignmentNdcgIdcg',
  'preferenceAlignmentNdcgAtK',
  'meanPreferenceOracleGain',
  'rejectionAvoidanceNumerator',
  'rejectionLeakageCount',
  'rejectionDenominator',
  'rejectionAvoidanceRate',
  'rejectionLeakageRate',
  'forcedFallbackRejectionLeakageCount',
  'forcedFallbackRejectionDenominator',
  'forcedFallbackRejectionLeakageRate',
  'freshnessNumerator',
  'recentRepeatCount',
  'freshnessDenominator',
  'freshnessRate',
  'coreOutfitDiversityNumerator',
  'coreOutfitDiversityDenominator',
  'coreOutfitDiversity',
];

const averageTrialMetrics = (trialResults = []) => {
  if (trialResults.length === 0) return {};
  const first = trialResults[0];
  const averaged = {
    effectiveCutoff: first.effectiveCutoff,
    rejectionEligible: first.rejectionEligible,
    freshnessEligible: first.freshnessEligible,
    isForcedAllRejected: first.isForcedAllRejected,
  };

  for (const key of ALL_TRIAL_SCALAR_KEYS) {
    const vals = trialResults.map((t) => t[key]).filter((v) => v !== null && v !== undefined);
    averaged[key] =
      vals.length > 0 ? vals.reduce((sum, v) => sum + v, 0) / vals.length : null;
  }
  return averaged;
};

const computePairedDiff = (a, b) => {
  if (typeof a !== 'number' || typeof b !== 'number') return null;
  return a - b;
};

/**
 * Evaluates all three baselines on one scenario over an identical candidate pool.
 */
export const evaluateScenario = (
  scenario,
  {
    k = DEFAULT_K,
    randomTrials = DEFAULT_RANDOM_TRIALS,
    seedStart = DEFAULT_SEED_START,
    warmupIterations = DEFAULT_WARMUP_ITERATIONS,
    latencyIterations = DEFAULT_LATENCY_ITERATIONS,
    personasById = PERSONAS_BY_ID,
    referenceDate = BENCHMARK_REFERENCE_DATE,
    poolLimitOverride = null,
  } = {}
) => {
  const inputs = buildScenarioInputs(scenario, {
    personasById,
    k,
    referenceDate,
    poolLimitOverride,
  });

  const {
    persona,
    garments,
    poolLimit,
    commonPool,
    fullVybeProfile,
    recentKeys,
    rejectedKeys,
    heldOutOracle,
  } = inputs;

  const commonPoolComboKeys = new Set(commonPool.map((c) => getCandidateCombinationKey(c)));
  const activeRejectionsInPool = [...rejectedKeys].filter((key) =>
    commonPoolComboKeys.has(key)
  ).length;
  const activeHistoryInPool = [...recentKeys].filter((key) =>
    commonPoolComboKeys.has(key)
  ).length;

  // 1. Rule-Only baseline (direct rule engine, no applyPersonalizationToCandidates)
  const ruleRun = runRuleOnlyBaseline({ commonPool, k });
  const ruleMetrics = evaluateOutfitList({
    outfits: ruleRun.outfits,
    commonPool,
    k,
    heldOutOracle,
    rejectedKeys,
    recentKeys,
  });

  // 2. Full VYBE engine (same pool -> existing personalization pipeline)
  const fullRun = runFullVybeBaseline({
    commonPool,
    profile: fullVybeProfile,
    recentKeys,
    rejectedKeys,
    k,
  });
  const fullMetrics = evaluateOutfitList({
    outfits: fullRun.outfits,
    commonPool,
    k,
    heldOutOracle,
    rejectedKeys,
    recentKeys,
  });

  // 3. Random baseline (seeded trials without replacement over identical commonPool)
  const randomTrialMetrics = [];
  for (let idx = 0; idx < randomTrials; idx += 1) {
    const seed = seedStart + idx;
    const randRun = runRandomBaseline({ commonPool, k, seed });
    randomTrialMetrics.push(
      evaluateOutfitList({
        outfits: randRun.outfits,
        commonPool,
        k,
        heldOutOracle,
        rejectedKeys,
        recentKeys,
      })
    );
  }
  const randomMeanMetrics = averageTrialMetrics(randomTrialMetrics);
  const stdKeys = [
    ...UNIVERSAL_METRIC_SPECS,
    ...REJECTION_METRIC_SPECS,
    ...FRESHNESS_METRIC_SPECS,
  ].map((s) => s.key);
  const randomStdMetrics = Object.fromEntries(
    stdKeys.map((key) => [
      key,
      computeDistributionStats(randomTrialMetrics.map((t) => t[key])).stdDev,
    ])
  );

  // Latency measurement (pure in-memory execution, fixture setup excluded)
  const randomEndToEndLatency = measureExecutionLatencies(
    (iter) => {
      const generated = generateRuleBasedCandidates(garments, {
        occasion: scenario.occasion,
        colorHint: scenario.colorHint || null,
        seasonHint: scenario.seasonHint || null,
        limit: poolLimit,
      });
      runRandomBaseline({ commonPool: generated.outfits, k, seed: seedStart + (iter % randomTrials) });
    },
    { warmupIterations, timedIterations: latencyIterations }
  );

  const ruleEndToEndLatency = measureExecutionLatencies(
    () => {
      const generated = generateRuleBasedCandidates(garments, {
        occasion: scenario.occasion,
        colorHint: scenario.colorHint || null,
        seasonHint: scenario.seasonHint || null,
        limit: poolLimit,
      });
      runRuleOnlyBaseline({ commonPool: generated.outfits, k });
    },
    { warmupIterations, timedIterations: latencyIterations }
  );

  const fullEndToEndLatency = measureExecutionLatencies(
    () => {
      const generated = generateRuleBasedCandidates(garments, {
        occasion: scenario.occasion,
        colorHint: scenario.colorHint || null,
        seasonHint: scenario.seasonHint || null,
        limit: poolLimit,
      });
      runFullVybeBaseline({
        commonPool: generated.outfits,
        profile: fullVybeProfile,
        recentKeys,
        rejectedKeys,
        k,
      });
    },
    { warmupIterations, timedIterations: latencyIterations }
  );

  const fullPersonalizationOnlyLatency = measureExecutionLatencies(
    () => {
      runFullVybeBaseline({
        commonPool,
        profile: fullVybeProfile,
        recentKeys,
        rejectedKeys,
        k,
      });
    },
    { warmupIterations, timedIterations: latencyIterations }
  );

  const deltaKeys = [
    ...UNIVERSAL_METRIC_SPECS,
    ...REJECTION_METRIC_SPECS,
    ...FRESHNESS_METRIC_SPECS,
  ].map((s) => s.key);

  const pairedDeltas = {
    fullMinusRule: Object.fromEntries(
      deltaKeys.map((key) => [key, computePairedDiff(fullMetrics[key], ruleMetrics[key])])
    ),
    fullMinusRandom: Object.fromEntries(
      deltaKeys.map((key) => [key, computePairedDiff(fullMetrics[key], randomMeanMetrics[key])])
    ),
    ruleMinusRandom: Object.fromEntries(
      deltaKeys.map((key) => [key, computePairedDiff(ruleMetrics[key], randomMeanMetrics[key])])
    ),
  };

  return {
    scenarioId: scenario.scenarioId,
    personaId: persona.personaId,
    personaLabel: persona.personaLabel,
    isSynthetic: true,
    occasion: scenario.occasion,
    seasonHint: scenario.seasonHint,
    candidatePoolSize: commonPool.length,
    candidatePoolLimit: poolLimit,
    isSparseUnderK: commonPool.length < k,
    hasFeedback: scenario.hasFeedback,
    hasHistory: scenario.hasHistory,
    activeRejectedKeysCount: rejectedKeys.size,
    activeRejectionsInPool,
    activeRecentKeysCount: recentKeys.size,
    activeHistoryInPool,
    rejectionEligible: ruleMetrics.rejectionEligible,
    freshnessEligible: ruleMetrics.freshnessEligible,
    forceAllCandidatesRejected: Boolean(scenario.forceAllCandidatesRejected),
    allCandidatesRejectedFallbackTriggered: Boolean(fullRun.allCandidatesRejectedFallback),
    methods: {
      random: {
        trials: randomTrials,
        metrics: randomMeanMetrics,
        trialStdDev: randomStdMetrics,
        latency: randomEndToEndLatency,
      },
      ruleOnly: {
        metrics: ruleMetrics,
        returnedKeys: ruleRun.outfits.map(getCandidateCombinationKey),
        latency: ruleEndToEndLatency,
      },
      fullVybe: {
        metrics: fullMetrics,
        returnedKeys: fullRun.outfits.map(getCandidateCombinationKey),
        latency: fullEndToEndLatency,
        personalizationStageOnlyLatency: fullPersonalizationOnlyLatency,
      },
    },
    pairedDeltas,
  };
};

/**
 * Aggregates metric distributions and pooled numerator/denominator fractions strictly over eligible scenarios.
 */
const summarizeMetricSpecs = (scenarios = [], specs = [], accessor) => {
  const out = {};
  for (const spec of specs) {
    const eligibleEntries = scenarios
      .map(accessor)
      .filter((m) => m && typeof m[spec.key] === 'number' && Number.isFinite(m[spec.key]));
    const stats = computeDistributionStats(eligibleEntries.map((m) => m[spec.key]));

    let totalNumerator = null;
    let totalDenominator = null;
    let pooledRate = null;
    if (spec.numeratorKey && spec.denominatorKey) {
      totalNumerator = eligibleEntries.reduce(
        (sum, m) => sum + (Number(m[spec.numeratorKey]) || 0),
        0
      );
      totalDenominator = eligibleEntries.reduce(
        (sum, m) => sum + (Number(m[spec.denominatorKey]) || 0),
        0
      );
      pooledRate = totalDenominator > 0 ? totalNumerator / totalDenominator : null;
    }

    out[spec.key] = {
      eligibleScenarioCount: stats.count,
      totalNumerator,
      totalDenominator,
      pooledRate,
      ...stats,
    };
  }
  return out;
};

const summarizeDeltaSpecs = (scenarios = [], specs = [], accessor) => {
  const out = {};
  for (const spec of specs) {
    const values = scenarios
      .map((s) => accessor(s)?.[spec.key])
      .filter((v) => typeof v === 'number' && Number.isFinite(v));
    out[spec.key] = {
      eligibleScenarioCount: values.length,
      ...computeDistributionStats(values),
    };
  }
  return out;
};

/**
 * Evaluates resolvePreferredDefaultOccasion separately from fixed-occasion scenarios.
 */
export const evaluateAutoOccasionDiagnostic = (
  autoScenarios = AUTO_OCCASION_SCENARIOS,
  personasById = PERSONAS_BY_ID
) =>
  autoScenarios.map((item) => {
    const persona = personasById[item.personaId];
    const resolvedFull = resolvePreferredDefaultOccasion({
      garments: persona.garments,
      profile: persona.profile,
      explicitOccasion: 'auto',
      seasonHint: item.seasonHint,
    });
    const resolvedNeutral = resolvePreferredDefaultOccasion({
      garments: persona.garments,
      profile: { personalizationEnabled: false },
      explicitOccasion: 'auto',
      seasonHint: item.seasonHint,
    });
    return {
      scenarioId: item.scenarioId,
      personaId: persona.personaId,
      preferredOccasions: persona.profile.preferredOccasions,
      learnedAcceptedOccasions: persona.profile.learnedSignals?.acceptedOccasions || {},
      resolvedWithPersonalization: resolvedFull,
      resolvedWithoutPersonalization: resolvedNeutral,
      changedByPersonalization: resolvedFull !== resolvedNeutral,
    };
  });

/**
 * Runs the complete offline recommendation benchmark and returns structured deterministic results.
 */
export const runRecommendationBenchmark = ({
  k = DEFAULT_K,
  randomTrials = DEFAULT_RANDOM_TRIALS,
  seedStart = DEFAULT_SEED_START,
  warmupIterations = DEFAULT_WARMUP_ITERATIONS,
  latencyIterations = DEFAULT_LATENCY_ITERATIONS,
  scenarios = PRIMARY_SCENARIOS,
  personasById = PERSONAS_BY_ID,
  includeUncappedDiagnostic = true,
  includeAutoOccasionDiagnostic = true,
} = {}) => {
  const primaryResults = scenarios.map((scenario) =>
    evaluateScenario(scenario, {
      k,
      randomTrials,
      seedStart,
      warmupIterations,
      latencyIterations,
      personasById,
    })
  );

  // Strict mechanism-specific subsets (no mixing eligible and ineligible scenarios)
  const rejectionEligibleScenarios = primaryResults.filter((s) => s.rejectionEligible);
  const forcedFallbackScenarios = primaryResults.filter(
    (s) => s.allCandidatesRejectedFallbackTriggered || s.forceAllCandidatesRejected
  );
  const historyEligibleScenarios = primaryResults.filter((s) => s.freshnessEligible);
  const sparseScenarios = primaryResults.filter((s) => s.isSparseUnderK);

  const summary = {
    overallUniversal: {
      note: 'Universal structural, preference-alignment, and diversity metrics defined across all evaluated scenarios. Mechanism-specific rejection and freshness rates are excluded here and reported strictly over eligible subsets.',
      scenarioCount: primaryResults.length,
      random: summarizeMetricSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.random.metrics),
      ruleOnly: summarizeMetricSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.ruleOnly.metrics),
      fullVybe: summarizeMetricSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.fullVybe.metrics),
      pairedDeltas: {
        fullMinusRule: summarizeDeltaSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.pairedDeltas.fullMinusRule),
        fullMinusRandom: summarizeDeltaSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.pairedDeltas.fullMinusRandom),
        ruleMinusRandom: summarizeDeltaSpecs(primaryResults, UNIVERSAL_METRIC_SPECS, (s) => s.pairedDeltas.ruleMinusRandom),
      },
      latencySummaryMs: {
        random: computeDistributionStats(primaryResults.map((s) => s.methods.random.latency.medianMs)),
        ruleOnly: computeDistributionStats(primaryResults.map((s) => s.methods.ruleOnly.latency.medianMs)),
        fullVybe: computeDistributionStats(primaryResults.map((s) => s.methods.fullVybe.latency.medianMs)),
        fullVybePersonalizationStageOnly: computeDistributionStats(
          primaryResults.map((s) => s.methods.fullVybe.personalizationStageOnlyLatency.medianMs)
        ),
      },
    },
    rejectionEligibleNonFallback: {
      note: 'Computed strictly over scenarios with >=1 active rejection in commonPool AND >=1 unrejected alternative.',
      eligibleScenarioCount: rejectionEligibleScenarios.length,
      excludedIneligibleCount: primaryResults.length - rejectionEligibleScenarios.length,
      random: summarizeMetricSpecs(
        rejectionEligibleScenarios,
        [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.random.metrics
      ),
      ruleOnly: summarizeMetricSpecs(
        rejectionEligibleScenarios,
        [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.ruleOnly.metrics
      ),
      fullVybe: summarizeMetricSpecs(
        rejectionEligibleScenarios,
        [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.fullVybe.metrics
      ),
      pairedDeltas: {
        fullMinusRule: summarizeDeltaSpecs(
          rejectionEligibleScenarios,
          [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.fullMinusRule
        ),
        fullMinusRandom: summarizeDeltaSpecs(
          rejectionEligibleScenarios,
          [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.fullMinusRandom
        ),
        ruleMinusRandom: summarizeDeltaSpecs(
          rejectionEligibleScenarios,
          [...REJECTION_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.ruleMinusRandom
        ),
      },
    },
    forcedAllRejectedFallback: {
      note: 'Separate diagnostic when 100% of commonPool is rejected. Excluded from normal rejection avoidance/leakage denominators.',
      scenarioCount: forcedFallbackScenarios.length,
      scenarios: forcedFallbackScenarios.map((s) => ({
        scenarioId: s.scenarioId,
        candidatePoolSize: s.candidatePoolSize,
        allCandidatesRejectedFallbackTriggered: s.allCandidatesRejectedFallbackTriggered,
        randomForcedFallbackRejectionLeakage: {
          numerator: s.methods.random.metrics.forcedFallbackRejectionLeakageCount,
          denominator: s.methods.random.metrics.forcedFallbackRejectionDenominator,
          rate: s.methods.random.metrics.forcedFallbackRejectionLeakageRate,
        },
        ruleOnlyForcedFallbackRejectionLeakage: {
          numerator: s.methods.ruleOnly.metrics.forcedFallbackRejectionLeakageCount,
          denominator: s.methods.ruleOnly.metrics.forcedFallbackRejectionDenominator,
          rate: s.methods.ruleOnly.metrics.forcedFallbackRejectionLeakageRate,
        },
        fullVybeForcedFallbackRejectionLeakage: {
          numerator: s.methods.fullVybe.metrics.forcedFallbackRejectionLeakageCount,
          denominator: s.methods.fullVybe.metrics.forcedFallbackRejectionDenominator,
          rate: s.methods.fullVybe.metrics.forcedFallbackRejectionLeakageRate,
        },
      })),
    },
    historyEligible: {
      note: 'Computed strictly over scenarios containing >=1 recent WearHistory item in commonPool.',
      eligibleScenarioCount: historyEligibleScenarios.length,
      excludedIneligibleCount: primaryResults.length - historyEligibleScenarios.length,
      random: summarizeMetricSpecs(
        historyEligibleScenarios,
        [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.random.metrics
      ),
      ruleOnly: summarizeMetricSpecs(
        historyEligibleScenarios,
        [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.ruleOnly.metrics
      ),
      fullVybe: summarizeMetricSpecs(
        historyEligibleScenarios,
        [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
        (s) => s.methods.fullVybe.metrics
      ),
      pairedDeltas: {
        fullMinusRule: summarizeDeltaSpecs(
          historyEligibleScenarios,
          [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.fullMinusRule
        ),
        fullMinusRandom: summarizeDeltaSpecs(
          historyEligibleScenarios,
          [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.fullMinusRandom
        ),
        ruleMinusRandom: summarizeDeltaSpecs(
          historyEligibleScenarios,
          [...FRESHNESS_METRIC_SPECS, ...UNIVERSAL_METRIC_SPECS],
          (s) => s.pairedDeltas.ruleMinusRandom
        ),
      },
    },
    sparseUnderK: {
      scenarioCount: sparseScenarios.length,
      scenarios: sparseScenarios.map((s) => ({
        scenarioId: s.scenarioId,
        candidatePoolSize: s.candidatePoolSize,
        randomReturned: s.methods.random.metrics.returnedCount,
        ruleOnlyReturned: s.methods.ruleOnly.metrics.returnedCount,
        fullVybeReturned: s.methods.fullVybe.metrics.returnedCount,
      })),
    },
  };

  // Optional segregated diagnostics (never mixed into primary summary)
  const diagnostics = {};
  if (includeUncappedDiagnostic) {
    const uncappedResults = scenarios.map((scenario) =>
      evaluateScenario(scenario, {
        k,
        randomTrials,
        seedStart,
        warmupIterations: 1,
        latencyIterations: 5,
        personasById,
        poolLimitOverride: 10000,
      })
    );
    diagnostics.uncappedPoolComparison = {
      note: 'Diagnostic only (limit=10000). Strictly separated from primary paired comparison (limit=Math.max(K*3, 12)).',
      random: summarizeMetricSpecs(uncappedResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.random.metrics),
      ruleOnly: summarizeMetricSpecs(uncappedResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.ruleOnly.metrics),
      fullVybe: summarizeMetricSpecs(uncappedResults, UNIVERSAL_METRIC_SPECS, (s) => s.methods.fullVybe.metrics),
    };
  }

  if (includeAutoOccasionDiagnostic) {
    diagnostics.autoOccasionResolution = {
      note: 'Diagnostic evaluating resolvePreferredDefaultOccasion separately from fixed explicit occasions.',
      personas: evaluateAutoOccasionDiagnostic(AUTO_OCCASION_SCENARIOS, personasById),
    };
  }

  return {
    metadata: {
      benchmarkName: 'VYBE Offline Recommendation Benchmark',
      generatedAt: new Date().toISOString(),
      referenceDate: BENCHMARK_REFERENCE_ISO,
      nodeVersion: process.version,
      syntheticDataDeclaration: SYNTHETIC_DATA_DECLARATION,
      isSynthetic: true,
      k,
      randomTrials,
      seedRange: { start: seedStart, end: seedStart + randomTrials - 1 },
      candidatePoolConfig: {
        formula: 'Math.max(K * 3, 12)',
        resolvedLimit: Math.max(k * 3, 12),
        sharedUniverse: true,
      },
      personaIds: Object.keys(personasById),
      scenarioIds: scenarios.map((s) => s.scenarioId),
      baselineConfigurations: {
        random: {
          prng: 'Mulberry32',
          sampling: 'without_replacement',
          usesProfileOrHistory: false,
          note: 'Samples uniformly from identical rule-engine candidate pool.',
        },
        ruleOnly: {
          entryPoint: 'generateRuleBasedCandidates',
          usesPersonalizationService: false,
          inseparableCouplingNote:
            'Garment-level wearCount/lastWornAt rotationPoints (0..14) and diversifyRankedCandidates are embedded inside generateRuleBasedCandidates() and preserved untouched.',
        },
        fullVybe: {
          entryPoint: 'generateRuleBasedCandidates -> resolveRejectedCombinationSet -> applyPersonalizationToCandidates',
          usesProfile: true,
          usesRecentWearHistory: true,
          usesRejectionMemory: true,
          usesDiversityPass: true,
        },
      },
      metricDefinitions: {
        nonFallbackRate: 'nonFallbackNumerator / nonFallbackDenominator: fraction of top-K outfits not marked Closest Available fallback.',
        completeLookRate: 'completeLookNumerator / completeLookDenominator: fraction of top-K outfits with zero missingItems.',
        criticalCompleteRate: 'criticalCompleteNumerator / criticalCompleteDenominator: fraction of top-K outfits with zero priority=high missingItems.',
        preferenceAlignmentPrecisionAtK: 'preferenceAlignmentPrecisionNumerator / preferenceAlignmentPrecisionDenominator: fraction of top-K outfits meeting independent held-out preference gain >= 2 (uses targetColors, targetStyles, avoidColors, avoidCategories, expectedSeason, and !fallback only; excludes rejection and recent-wear signals; strictly a deterministic proxy, not human satisfaction).',
        preferenceAlignmentNdcgAtK: 'preferenceAlignmentNdcgDcg / preferenceAlignmentNdcgIdcg: nDCG@K from independent held-out preference-alignment oracle over shared candidate pool.',
        rejectionAvoidanceRate: 'rejectionAvoidanceNumerator / rejectionDenominator: calculated strictly over rejection-eligible non-fallback scenarios (activeRejectionsInPool > 0 and unrejected alternative exists); null otherwise.',
        rejectionLeakageRate: 'rejectionLeakageCount / rejectionDenominator: calculated strictly over rejection-eligible non-fallback scenarios; forced all-rejected fallback reported separately.',
        freshnessRate: 'freshnessNumerator / freshnessDenominator: calculated strictly over history-eligible scenarios (activeHistoryInPool > 0); null otherwise.',
        coreOutfitDiversity: 'coreOutfitDiversityNumerator / coreOutfitDiversityDenominator: unique getCoreCombinationKey(outfit) count / returnedCount.',
        latency: 'In-memory Node.js execution time (ms) via performance.now() after warm-up; excludes MongoDB/HTTP/fixture setup.',
      },
      statisticalNote:
        'Reports eligible scenario counts, pooled numerators/denominators, paired scenario differences, means, medians, stdDev, and IQR. No parametric p-values are claimed without separate hypothesis-test validation; synthetic oracle measures alignment with declared preference traits, not real human satisfaction.',
    },
    scenarios: primaryResults,
    summary,
    diagnostics,
  };
};

const escapeCsv = (value) => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const formatScenariosCsv = (results) => {
  const headers = [
    'is_synthetic',
    'scenario_id',
    'persona_id',
    'occasion',
    'season_hint',
    'candidate_pool_size',
    'is_sparse_under_k',
    'rejection_eligible',
    'freshness_eligible',
    'forced_all_rejected',
    'fallback_triggered',
    'method',
    'returned_count',
    'non_fallback_rate',
    'complete_look_rate',
    'fallback_count',
    'preference_alignment_precision_at_k',
    'preference_precision_num',
    'preference_precision_den',
    'preference_alignment_ndcg_at_k',
    'rejection_avoidance_rate',
    'rejection_avoidance_num',
    'rejection_leakage_rate',
    'rejection_leakage_num',
    'rejection_den',
    'forced_fallback_rejection_leakage_rate',
    'freshness_rate',
    'freshness_num',
    'freshness_den',
    'recent_repeat_count',
    'core_outfit_diversity',
    'median_latency_ms',
    'p95_latency_ms',
    'max_latency_ms',
  ];

  const rows = [headers.join(',')];

  for (const s of results.scenarios) {
    for (const [methodKey, methodLabel] of [
      ['random', 'Random'],
      ['ruleOnly', 'Rule-Only'],
      ['fullVybe', 'Full-VYBE'],
    ]) {
      const m = s.methods[methodKey].metrics;
      const lat = s.methods[methodKey].latency;
      rows.push(
        [
          'SYNTHETIC',
          s.scenarioId,
          s.personaId,
          s.occasion,
          s.seasonHint ?? 'none',
          s.candidatePoolSize,
          s.isSparseUnderK,
          s.rejectionEligible,
          s.freshnessEligible,
          s.forceAllCandidatesRejected,
          s.allCandidatesRejectedFallbackTriggered,
          methodLabel,
          roundMetric(m.returnedCount, 2),
          roundMetric(m.nonFallbackRate),
          roundMetric(m.completeLookRate),
          roundMetric(m.fallbackCount, 2),
          roundMetric(m.preferenceAlignmentPrecisionAtK),
          roundMetric(m.preferenceAlignmentPrecisionNumerator, 2),
          roundMetric(m.preferenceAlignmentPrecisionDenominator, 2),
          roundMetric(m.preferenceAlignmentNdcgAtK),
          roundMetric(m.rejectionAvoidanceRate),
          roundMetric(m.rejectionAvoidanceNumerator, 2),
          roundMetric(m.rejectionLeakageRate),
          roundMetric(m.rejectionLeakageCount, 2),
          roundMetric(m.rejectionDenominator, 2),
          roundMetric(m.forcedFallbackRejectionLeakageRate),
          roundMetric(m.freshnessRate),
          roundMetric(m.freshnessNumerator, 2),
          roundMetric(m.freshnessDenominator, 2),
          roundMetric(m.recentRepeatCount, 2),
          roundMetric(m.coreOutfitDiversity),
          roundMetric(lat.medianMs),
          roundMetric(lat.p95Ms),
          roundMetric(lat.maxMs),
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  return `${rows.join('\n')}\n`;
};

export const formatSummaryCsv = (results) => {
  const headers = [
    'is_synthetic',
    'subset',
    'eligible_scenario_count',
    'method',
    'metric',
    'total_numerator',
    'total_denominator',
    'pooled_rate',
    'mean',
    'median',
    'std_dev',
    'iqr',
    'min',
    'max',
  ];
  const rows = [headers.join(',')];

  const appendStats = (subsetName, methodLabel, metricStats) => {
    for (const [metric, st] of Object.entries(metricStats)) {
      rows.push(
        [
          'SYNTHETIC',
          subsetName,
          st.eligibleScenarioCount ?? st.count ?? 0,
          methodLabel,
          metric,
          roundMetric(st.totalNumerator, 2),
          roundMetric(st.totalDenominator, 2),
          roundMetric(st.pooledRate),
          roundMetric(st.mean),
          roundMetric(st.median),
          roundMetric(st.stdDev),
          roundMetric(st.iqr),
          roundMetric(st.min),
          roundMetric(st.max),
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  };

  const {
    overallUniversal,
    rejectionEligibleNonFallback,
    forcedAllRejectedFallback,
    historyEligible,
  } = results.summary;

  for (const [key, label] of [
    ['random', 'Random'],
    ['ruleOnly', 'Rule-Only'],
    ['fullVybe', 'Full-VYBE'],
  ]) {
    appendStats('overall_universal', label, overallUniversal[key]);
    appendStats('rejection_eligible_non_fallback', label, rejectionEligibleNonFallback[key]);
    appendStats('history_eligible', label, historyEligible[key]);
  }

  for (const [key, label] of [
    ['fullMinusRule', 'Delta(Full-Rule)'],
    ['fullMinusRandom', 'Delta(Full-Random)'],
    ['ruleMinusRandom', 'Delta(Rule-Random)'],
  ]) {
    appendStats('paired_deltas_universal', label, overallUniversal.pairedDeltas[key]);
    appendStats('paired_deltas_rejection_eligible', label, rejectionEligibleNonFallback.pairedDeltas[key]);
    appendStats('paired_deltas_history_eligible', label, historyEligible.pairedDeltas[key]);
  }

  for (const fb of forcedAllRejectedFallback.scenarios) {
    for (const [label, entry] of [
      ['Random', fb.randomForcedFallbackRejectionLeakage],
      ['Rule-Only', fb.ruleOnlyForcedFallbackRejectionLeakage],
      ['Full-VYBE', fb.fullVybeForcedFallbackRejectionLeakage],
    ]) {
      rows.push(
        [
          'SYNTHETIC',
          `forced_fallback_diagnostic:${fb.scenarioId}`,
          1,
          label,
          'forcedFallbackRejectionLeakageRate',
          roundMetric(entry.numerator, 2),
          roundMetric(entry.denominator, 2),
          roundMetric(entry.rate),
          roundMetric(entry.rate),
          roundMetric(entry.rate),
          0,
          0,
          roundMetric(entry.rate),
          roundMetric(entry.rate),
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  return `${rows.join('\n')}\n`;
};

/**
 * Strips non-deterministic timestamp and timing measurements for reproducibility verification.
 */
export const extractDeterministicSnapshot = (results) => ({
  referenceDate: results.metadata.referenceDate,
  k: results.metadata.k,
  randomTrials: results.metadata.randomTrials,
  seedRange: results.metadata.seedRange,
  personaIds: results.metadata.personaIds,
  scenarioIds: results.metadata.scenarioIds,
  scenarios: results.scenarios.map((s) => ({
    scenarioId: s.scenarioId,
    candidatePoolSize: s.candidatePoolSize,
    rejectionEligible: s.rejectionEligible,
    freshnessEligible: s.freshnessEligible,
    allCandidatesRejectedFallbackTriggered: s.allCandidatesRejectedFallbackTriggered,
    randomMetrics: s.methods.random.metrics,
    ruleOnlyMetrics: s.methods.ruleOnly.metrics,
    ruleOnlyReturnedKeys: s.methods.ruleOnly.returnedKeys,
    fullVybeMetrics: s.methods.fullVybe.metrics,
    fullVybeReturnedKeys: s.methods.fullVybe.returnedKeys,
    pairedDeltas: s.pairedDeltas,
  })),
  summary: {
    overallUniversal: {
      scenarioCount: results.summary.overallUniversal.scenarioCount,
      random: results.summary.overallUniversal.random,
      ruleOnly: results.summary.overallUniversal.ruleOnly,
      fullVybe: results.summary.overallUniversal.fullVybe,
      pairedDeltas: results.summary.overallUniversal.pairedDeltas,
    },
    rejectionEligibleNonFallback: results.summary.rejectionEligibleNonFallback,
    forcedAllRejectedFallback: results.summary.forcedAllRejectedFallback,
    historyEligible: results.summary.historyEligible,
    sparseUnderK: results.summary.sparseUnderK,
  },
  diagnostics: results.diagnostics,
});

export const writeBenchmarkArtifacts = async (
  results,
  outputDir = DEFAULT_OUTPUT_DIR
) => {
  await fs.mkdir(outputDir, { recursive: true });
  const jsonPath = path.join(outputDir, OUTPUT_FILENAMES.json);
  const scenariosCsvPath = path.join(outputDir, OUTPUT_FILENAMES.scenariosCsv);
  const summaryCsvPath = path.join(outputDir, OUTPUT_FILENAMES.summaryCsv);

  await Promise.all([
    fs.writeFile(jsonPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8'),
    fs.writeFile(scenariosCsvPath, formatScenariosCsv(results), 'utf8'),
    fs.writeFile(summaryCsvPath, formatSummaryCsv(results), 'utf8'),
  ]);

  return { jsonPath, scenariosCsvPath, summaryCsvPath };
};

export const main = async () => {
  const results = runRecommendationBenchmark();
  const paths = await writeBenchmarkArtifacts(results);
  console.log(
    JSON.stringify(
      {
        status: 'ok',
        synthetic: true,
        scenariosEvaluated: results.scenarios.length,
        k: results.metadata.k,
        randomTrials: results.metadata.randomTrials,
        outputFiles: paths,
      },
      null,
      2
    )
  );
  return { results, paths };
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('Benchmark execution failed:', err);
    process.exitCode = 1;
  });
}

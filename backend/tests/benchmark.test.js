import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_K,
  OUTPUT_FILENAMES,
  buildScenarioInputs,
  computeDcg,
  evaluateOutfitList,
  evaluateScenario,
  extractDeterministicSnapshot,
  runFullVybeBaseline,
  runRandomBaseline,
  runRecommendationBenchmark,
  runRuleOnlyBaseline,
  scorePreferenceAlignment,
  writeBenchmarkArtifacts,
} from '../benchmarks/recommendationBenchmark.js';
import {
  PERSONAS_BY_ID,
  PRIMARY_SCENARIOS,
  SYNTHETIC_DATA_DECLARATION,
  SYNTHETIC_PERSONAS,
} from '../benchmarks/personas.fixtures.js';
import { generateRuleBasedCandidates } from '../src/services/recommendationEngine.js';
import { getCandidateCombinationKey } from '../src/services/personalizationService.js';

const getKeys = (outfits) => outfits.map(getCandidateCombinationKey);

test('1. Fixed seeds produce identical Random baseline outputs', () => {
  const scenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p1_office_feedback');
  const { commonPool } = buildScenarioInputs(scenario, { k: DEFAULT_K });

  const runA = runRandomBaseline({ commonPool, k: DEFAULT_K, seed: 17 });
  const runB = runRandomBaseline({ commonPool, k: DEFAULT_K, seed: 17 });
  const runOther = runRandomBaseline({ commonPool, k: DEFAULT_K, seed: 99 });

  assert.deepEqual(getKeys(runA.outfits), getKeys(runB.outfits));
  assert.notDeepEqual(getKeys(runA.outfits), getKeys(runOther.outfits));
});

test('2. Random baseline samples without replacement and never returns duplicates', () => {
  for (const scenario of PRIMARY_SCENARIOS.slice(0, 6)) {
    const { commonPool } = buildScenarioInputs(scenario, { k: DEFAULT_K });
    for (let seed = 1; seed <= 10; seed += 1) {
      const { outfits } = runRandomBaseline({ commonPool, k: DEFAULT_K, seed });
      const keys = getKeys(outfits);
      assert.equal(new Set(keys).size, keys.length);
      assert.ok(keys.every((key) => commonPool.some((c) => getCandidateCombinationKey(c) === key)));
    }
  }
});

test('3. All three methods share the exact same Math.max(K * 3, 12) candidate universe', () => {
  const scenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p2_college_feedback');
  const inputs = buildScenarioInputs(scenario, { k: DEFAULT_K });
  const expectedPool = generateRuleBasedCandidates(inputs.garments, {
    occasion: scenario.occasion,
    colorHint: scenario.colorHint,
    seasonHint: scenario.seasonHint,
    limit: Math.max(DEFAULT_K * 3, 12),
  }).outfits;

  assert.equal(inputs.poolLimit, Math.max(DEFAULT_K * 3, 12));
  assert.deepEqual(getKeys(inputs.commonPool), getKeys(expectedPool));

  const poolKeySet = new Set(getKeys(inputs.commonPool));
  const randomKeys = getKeys(runRandomBaseline({ commonPool: inputs.commonPool, k: DEFAULT_K, seed: 3 }).outfits);
  const ruleKeys = getKeys(runRuleOnlyBaseline({ commonPool: inputs.commonPool, k: DEFAULT_K }).outfits);
  const fullKeys = getKeys(
    runFullVybeBaseline({
      commonPool: inputs.commonPool,
      profile: inputs.fullVybeProfile,
      recentKeys: inputs.recentKeys,
      rejectedKeys: inputs.rejectedKeys,
      k: DEFAULT_K,
    }).outfits
  );

  for (const keyList of [randomKeys, ruleKeys, fullKeys]) {
    assert.ok(keyList.every((k) => poolKeySet.has(k)));
  }
});

test('4. Rule-only baseline does not apply personalization deltas', () => {
  const scenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p1_formal_clean');
  const inputs = buildScenarioInputs(scenario, { k: DEFAULT_K });

  const ruleDirect = generateRuleBasedCandidates(inputs.garments, {
    occasion: scenario.occasion,
    seasonHint: scenario.seasonHint,
    limit: DEFAULT_K,
  }).outfits;
  const ruleFromBenchmark = runRuleOnlyBaseline({ commonPool: inputs.commonPool, k: DEFAULT_K }).outfits;
  const fullFromBenchmark = runFullVybeBaseline({
    commonPool: inputs.commonPool,
    profile: inputs.fullVybeProfile,
    recentKeys: inputs.recentKeys,
    rejectedKeys: inputs.rejectedKeys,
    k: DEFAULT_K,
  }).outfits;

  assert.deepEqual(getKeys(ruleFromBenchmark), getKeys(ruleDirect));
  assert.ok(ruleFromBenchmark.every((o) => o.source === 'rule-engine'));
  assert.ok(fullFromBenchmark.every((o) => o.source === 'personalized-engine'));
});

test('5. Random and Rule-only remain invariant when rejection feedback and wear history change', () => {
  const baseScenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p4_casual_heavy_rejection');
  const baseInputs = buildScenarioInputs(baseScenario, { k: DEFAULT_K });
  const baseRuleKeys = getKeys(
    runRuleOnlyBaseline({ commonPool: baseInputs.commonPool, k: DEFAULT_K }).outfits
  );
  const baseRandomKeys = getKeys(
    runRandomBaseline({ commonPool: baseInputs.commonPool, k: DEFAULT_K, seed: 5 }).outfits
  );

  const cleanScenario = { ...baseScenario, hasFeedback: false, hasHistory: false };
  const cleanInputs = buildScenarioInputs(cleanScenario, { k: DEFAULT_K });
  const cleanRuleKeys = getKeys(
    runRuleOnlyBaseline({ commonPool: cleanInputs.commonPool, k: DEFAULT_K }).outfits
  );
  const cleanRandomKeys = getKeys(
    runRandomBaseline({ commonPool: cleanInputs.commonPool, k: DEFAULT_K, seed: 5 }).outfits
  );

  assert.deepEqual(baseRuleKeys, cleanRuleKeys);
  assert.deepEqual(baseRandomKeys, cleanRandomKeys);
});

test('6. Full VYBE suppresses rejected combinations when unrejected alternatives exist', () => {
  const scenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p4_casual_heavy_rejection');
  const inputs = buildScenarioInputs(scenario, { k: DEFAULT_K });
  assert.ok(inputs.rejectedKeys.size > 0);

  const fullResult = runFullVybeBaseline({
    commonPool: inputs.commonPool,
    profile: inputs.fullVybeProfile,
    recentKeys: inputs.recentKeys,
    rejectedKeys: inputs.rejectedKeys,
    k: DEFAULT_K,
  });

  assert.equal(fullResult.allCandidatesRejectedFallback, false);
  for (const outfit of fullResult.outfits) {
    assert.equal(inputs.rejectedKeys.has(getCandidateCombinationKey(outfit)), false);
  }
});

test('7. Forced all-rejected fallback is excluded from normal rejection metrics and reported separately', () => {
  const fallbackScenario = PRIMARY_SCENARIOS.find(
    (s) => s.scenarioId === 'p4_formal_all_rejected_fallback'
  );
  const result = evaluateScenario(fallbackScenario, {
    k: DEFAULT_K,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
  });

  assert.equal(result.rejectionEligible, false);
  assert.equal(result.allCandidatesRejectedFallbackTriggered, true);
  assert.equal(result.methods.fullVybe.metrics.rejectionAvoidanceRate, null);
  assert.equal(result.methods.fullVybe.metrics.rejectionLeakageRate, null);
  assert.equal(result.methods.fullVybe.metrics.rejectionDenominator, 0);
  assert.equal(result.methods.fullVybe.metrics.forcedFallbackRejectionLeakageRate, 1);

  const fullBenchmark = runRecommendationBenchmark({
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
    includeUncappedDiagnostic: false,
    includeAutoOccasionDiagnostic: false,
  });

  assert.equal(fullBenchmark.summary.forcedAllRejectedFallback.scenarioCount, 1);
  assert.equal(fullBenchmark.summary.rejectionEligibleNonFallback.eligibleScenarioCount, 6);
  assert.equal(
    fullBenchmark.summary.rejectionEligibleNonFallback.fullVybe.rejectionAvoidanceRate.pooledRate,
    1
  );
  // Confirm overallUniversal does not mix rejection or freshness metrics
  assert.equal(
    fullBenchmark.summary.overallUniversal.fullVybe.rejectionAvoidanceRate,
    undefined
  );
  assert.equal(fullBenchmark.summary.overallUniversal.fullVybe.freshnessRate, undefined);
});

test('8. K limits and sparse wardrobes (< K) are respected without fabricating candidates', () => {
  const capped = runRecommendationBenchmark({
    k: 3,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
    includeUncappedDiagnostic: false,
    includeAutoOccasionDiagnostic: false,
  });

  for (const s of capped.scenarios) {
    assert.ok(s.methods.ruleOnly.returnedKeys.length <= 3);
    assert.ok(s.methods.fullVybe.returnedKeys.length <= 3);
    assert.ok(s.methods.random.metrics.returnedCount <= 3);
  }

  const sparseScenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p7_casual_sparse_lt_k');
  const inputs = buildScenarioInputs(sparseScenario, { k: DEFAULT_K });
  assert.ok(inputs.commonPool.length > 0 && inputs.commonPool.length < DEFAULT_K);

  assert.equal(
    runRandomBaseline({ commonPool: inputs.commonPool, k: DEFAULT_K, seed: 1 }).outfits.length,
    inputs.commonPool.length
  );
  assert.equal(
    runRuleOnlyBaseline({ commonPool: inputs.commonPool, k: DEFAULT_K }).outfits.length,
    inputs.commonPool.length
  );
  assert.equal(
    runFullVybeBaseline({
      commonPool: inputs.commonPool,
      profile: inputs.fullVybeProfile,
      recentKeys: inputs.recentKeys,
      rejectedKeys: inputs.rejectedKeys,
      k: DEFAULT_K,
    }).outfits.length,
    inputs.commonPool.length
  );
});

test('9. Ineligible rejection and no-history scenarios do not pollute numerators, denominators, or rates', () => {
  const cleanScenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p1_formal_clean');
  const cleanResult = evaluateScenario(cleanScenario, {
    k: DEFAULT_K,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
  });

  assert.equal(cleanResult.rejectionEligible, false);
  assert.equal(cleanResult.freshnessEligible, false);
  assert.equal(cleanResult.methods.random.metrics.rejectionAvoidanceRate, null);
  assert.equal(cleanResult.methods.ruleOnly.metrics.rejectionAvoidanceRate, null);
  assert.equal(cleanResult.methods.fullVybe.metrics.rejectionAvoidanceRate, null);
  assert.equal(cleanResult.methods.fullVybe.metrics.rejectionDenominator, 0);
  assert.equal(cleanResult.methods.random.metrics.freshnessRate, null);
  assert.equal(cleanResult.methods.ruleOnly.metrics.freshnessRate, null);
  assert.equal(cleanResult.methods.fullVybe.metrics.freshnessRate, null);
  assert.equal(cleanResult.methods.fullVybe.metrics.freshnessDenominator, 0);
  assert.equal(cleanResult.pairedDeltas.fullMinusRule.rejectionAvoidanceRate, null);
  assert.equal(cleanResult.pairedDeltas.fullMinusRule.freshnessRate, null);

  // Verify aggregate denominators match strictly eligible scenario sums
  const subset = [
    PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p1_formal_clean'),
    PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p4_casual_heavy_rejection'),
  ];
  const subRun = runRecommendationBenchmark({
    scenarios: subset,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
    includeUncappedDiagnostic: false,
    includeAutoOccasionDiagnostic: false,
  });

  assert.equal(subRun.summary.rejectionEligibleNonFallback.eligibleScenarioCount, 1);
  assert.equal(subRun.summary.rejectionEligibleNonFallback.excludedIneligibleCount, 1);
  assert.equal(
    subRun.summary.rejectionEligibleNonFallback.fullVybe.rejectionAvoidanceRate.totalDenominator,
    DEFAULT_K
  );
  assert.equal(
    subRun.summary.rejectionEligibleNonFallback.fullVybe.rejectionAvoidanceRate.totalNumerator,
    DEFAULT_K
  );
  assert.equal(subRun.summary.historyEligible.eligibleScenarioCount, 0);
  assert.equal(subRun.summary.historyEligible.fullVybe.freshnessRate.totalDenominator, 0);
  assert.equal(subRun.summary.historyEligible.fullVybe.freshnessRate.pooledRate, null);
});

test('10. Independent preference oracle ignores rejection/recent-wear data and never influences recommendations', () => {
  const oracle = {
    targetColors: ['navy'],
    targetStyles: ['formal'],
    avoidColors: ['orange'],
    avoidCategories: ['jeans'],
    expectedSeason: 'all-season',
  };

  const outfitNavyFormal = {
    combinationKey: 'g1-g2',
    title: 'Navy Formal',
    titleSuffix: null,
    missingItems: [],
    items: [
      { slot: 'top', garment: { _id: 'g1', category: 'Shirt', color: 'Navy', style: 'formal', season: 'all-season' } },
      { slot: 'bottom', garment: { _id: 'g2', category: 'Trousers', color: 'Black', style: 'formal', season: 'all-season' } },
    ],
  };

  // Extra rejected/recent arguments passed deliberately must have zero effect on oracle score
  const cleanScore = scorePreferenceAlignment(outfitNavyFormal, oracle);
  const extraIgnoredScore = scorePreferenceAlignment(outfitNavyFormal, oracle, {
    rejectedKeys: new Set(['g1-g2']),
    recentKeys: new Set(['g1-g2']),
    allCandidatesRejectedFallback: false,
  });
  assert.deepEqual(cleanScore, { gain: 3, binaryRel: 1 });
  assert.deepEqual(extraIgnoredScore, cleanScore);

  // Changing heldOutOracle metadata must NEVER alter any baseline's recommended keys
  const baseScenario = PRIMARY_SCENARIOS.find((s) => s.scenarioId === 'p1_office_feedback');
  const mutatedScenario = {
    ...baseScenario,
    heldOutOracle: {
      targetColors: ['orange'],
      targetStyles: ['casual'],
      avoidColors: ['navy', 'white'],
      avoidCategories: ['trousers'],
      expectedSeason: 'summer',
    },
  };

  const resBase = evaluateScenario(baseScenario, {
    k: DEFAULT_K,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
  });
  const resMutated = evaluateScenario(mutatedScenario, {
    k: DEFAULT_K,
    randomTrials: 5,
    warmupIterations: 0,
    latencyIterations: 1,
  });

  assert.deepEqual(
    resBase.methods.ruleOnly.returnedKeys,
    resMutated.methods.ruleOnly.returnedKeys
  );
  assert.deepEqual(
    resBase.methods.fullVybe.returnedKeys,
    resMutated.methods.fullVybe.returnedKeys
  );
  assert.notEqual(
    resBase.methods.fullVybe.metrics.preferenceAlignmentPrecisionAtK,
    resMutated.methods.fullVybe.metrics.preferenceAlignmentPrecisionAtK
  );
});

test('11. Corrected numerator, denominator, and rate calculations match exact hand-computed values', () => {
  const mkOutfit = (idSuffix, { color = 'Navy', style = 'formal', missing = [], suffix = null } = {}) => ({
    combinationKey: `g1-${idSuffix}`,
    title: suffix ? `Look (${suffix})` : `Look ${idSuffix}`,
    titleSuffix: suffix,
    missingItems: missing,
    items: [
      { slot: 'top', garment: { _id: 'g1', category: 'Shirt', color, style, season: 'all-season' } },
      { slot: 'bottom', garment: { _id: idSuffix, category: 'Trousers', color: 'Black', style, season: 'all-season' } },
    ],
  });

  const oracle = {
    targetColors: ['navy'],
    targetStyles: ['formal'],
    avoidColors: ['orange'],
    avoidCategories: ['jeans'],
    expectedSeason: 'all-season',
  };

  // c1 matches target color + target style (gain=3, rel=1), also happens to be in recentKeys
  const c1 = mkOutfit('g2', { color: 'Navy', style: 'formal', missing: [] });
  // c2 matches target color + style (gain=3, rel=1), NOT rejected or recent
  const c2 = mkOutfit('g3', { color: 'Navy', style: 'formal', missing: [{ slot: 'accessory', priority: 'low' }] });
  // c3 is fallback (gain=0, rel=0)
  const c3 = mkOutfit('g4', { color: 'Navy', missing: [{ slot: 'outerwear', priority: 'high' }], suffix: 'Closest Available' });
  // c4 unreturned pool option that is rejected (gain=0 due to avoidColor Orange)
  const c4 = mkOutfit('g5', { color: 'Orange' });

  const commonPool = [c1, c2, c3, c4];
  const rejectedKeys = new Set(['g1-g5']);
  const recentKeys = new Set(['g1-g2']);

  // Independent oracle scores c1=3 despite recentKeys, c2=3, c3=0, c4=0
  assert.equal(scorePreferenceAlignment(c1, oracle).gain, 3);
  assert.equal(scorePreferenceAlignment(c2, oracle).gain, 3);
  assert.equal(scorePreferenceAlignment(c3, oracle).gain, 0);
  assert.equal(scorePreferenceAlignment(c4, oracle).gain, 0);

  const metrics = evaluateOutfitList({
    outfits: [c1, c2, c3],
    commonPool,
    k: 3,
    heldOutOracle: oracle,
    rejectedKeys,
    recentKeys,
  });

  assert.equal(metrics.rejectionEligible, true);
  assert.equal(metrics.freshnessEligible, true);
  assert.equal(metrics.nonFallbackNumerator, 2);
  assert.equal(metrics.nonFallbackDenominator, 3);
  assert.equal(metrics.completeLookNumerator, 1);
  assert.equal(metrics.completeLookDenominator, 3);
  assert.equal(metrics.preferenceAlignmentPrecisionNumerator, 2);
  assert.equal(metrics.preferenceAlignmentPrecisionDenominator, 3);
  assert.ok(Math.abs(metrics.preferenceAlignmentPrecisionAtK - 2 / 3) < 1e-9);

  assert.equal(metrics.rejectionAvoidanceNumerator, 3);
  assert.equal(metrics.rejectionLeakageCount, 0);
  assert.equal(metrics.rejectionDenominator, 3);
  assert.equal(metrics.rejectionAvoidanceRate, 1);
  assert.equal(metrics.rejectionLeakageRate, 0);

  assert.equal(metrics.freshnessNumerator, 2);
  assert.equal(metrics.recentRepeatCount, 1);
  assert.equal(metrics.freshnessDenominator, 3);
  assert.ok(Math.abs(metrics.freshnessRate - 2 / 3) < 1e-9);

  const expectedIdcg = computeDcg([3, 3, 0]);
  const expectedDcg = computeDcg([3, 3, 0]);
  assert.ok(Math.abs(metrics.preferenceAlignmentNdcgAtK - expectedDcg / expectedIdcg) < 1e-9);
});

test('12. Benchmark artifacts write cleanly and deterministic snapshots are reproducible across runs', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vybe-benchmark-test-'));
  try {
    const run1 = runRecommendationBenchmark({
      randomTrials: 5,
      warmupIterations: 0,
      latencyIterations: 2,
      includeUncappedDiagnostic: false,
      includeAutoOccasionDiagnostic: true,
    });
    const run2 = runRecommendationBenchmark({
      randomTrials: 5,
      warmupIterations: 0,
      latencyIterations: 2,
      includeUncappedDiagnostic: false,
      includeAutoOccasionDiagnostic: true,
    });

    assert.equal(SYNTHETIC_PERSONAS.length, 8);
    assert.equal(Object.keys(PERSONAS_BY_ID).length, 8);
    assert.equal(run1.metadata.isSynthetic, true);
    assert.equal(run1.metadata.syntheticDataDeclaration, SYNTHETIC_DATA_DECLARATION);

    assert.deepEqual(extractDeterministicSnapshot(run1), extractDeterministicSnapshot(run2));

    const written = await writeBenchmarkArtifacts(run1, tempDir);
    for (const key of ['jsonPath', 'scenariosCsvPath', 'summaryCsvPath']) {
      const stat = await fs.stat(written[key]);
      assert.ok(stat.size > 0);
    }

    assert.equal(path.basename(written.jsonPath), OUTPUT_FILENAMES.json);
    assert.equal(path.basename(written.scenariosCsvPath), OUTPUT_FILENAMES.scenariosCsv);
    assert.equal(path.basename(written.summaryCsvPath), OUTPUT_FILENAMES.summaryCsv);

    const parsedJson = JSON.parse(await fs.readFile(written.jsonPath, 'utf8'));
    assert.equal(parsedJson.scenarios.length, PRIMARY_SCENARIOS.length);
    assert.ok(parsedJson.summary.overallUniversal);
    assert.equal(parsedJson.summary.historyEligible.eligibleScenarioCount, 8);
    assert.equal(parsedJson.summary.rejectionEligibleNonFallback.eligibleScenarioCount, 6);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

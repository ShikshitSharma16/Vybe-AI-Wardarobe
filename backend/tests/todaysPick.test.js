import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import {
  generateRuleBasedCandidates,
  selectBestOutfitForContext,
} from '../src/services/recommendationEngine.js';
import {
  applyPersonalizationToCandidates,
  resolvePreferredDefaultOccasion,
} from '../src/services/personalizationService.js';
import {
  TODAY_SEASONS,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
  selectTodaysPick,
} from '../../frontend/src/utils/todaysPick.ts';
import UserProfile from '../src/models/UserProfile.js';
import { updateProfile } from '../src/controllers/profileController.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SAMPLE_WARDROBE = [
  {
    _id: '6b0a81819ae135ee51993432',
    name: 'Orange Blue Jacket',
    category: 'Jacket',
    color: 'Orange Blue',
    style: 'Casual',
    season: 'Winter',
    wearCount: 0,
  },
  {
    _id: '6b0a86c99ae135ee51993433',
    name: 'White check Shirt',
    category: 'Shirt',
    color: 'White',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a883a9ae135ee51993434',
    name: 'Grey baggy trackpant',
    category: 'Trackpants',
    color: 'Grey',
    style: 'Streetwear',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a88e39ae135ee51993435',
    name: 'Black Jeans',
    category: 'Jeans',
    color: 'Black',
    style: 'Casual',
    season: 'All-Season',
    wearCount: 0,
  },
];

test('Occasion learning selects accepted Party occasion when suitable Party outfits exist', () => {
  const profile = {
    personalizationEnabled: true,
    preferredOccasions: ['Casual', 'Office'],
    learnedSignals: {
      acceptedOccasions: { party: 4, college: 1 },
    },
  };

  const chosen = resolvePreferredDefaultOccasion({
    garments: SAMPLE_WARDROBE,
    profile,
  });
  assert.equal(chosen, 'Party');

  const partyCandidates = generateRuleBasedCandidates(SAMPLE_WARDROBE, {
    occasion: chosen,
    limit: 6,
  });
  assert.ok(
    partyCandidates.outfits.some((o) => !o.title.includes('Closest Available'))
  );
});

test('Preferred occasions influence default occasion when no learned history exists', () => {
  const profile = {
    personalizationEnabled: true,
    preferredOccasions: ['College', 'Casual'],
    learnedSignals: { acceptedOccasions: {} },
  };

  assert.equal(
    resolvePreferredDefaultOccasion({ garments: SAMPLE_WARDROBE, profile }),
    'College'
  );
});

test('High learning counts do not override suitability when only Closest Available exists', () => {
  const profile = {
    personalizationEnabled: true,
    preferredOccasions: ['Office', 'Casual'],
    learnedSignals: {
      // User accepted Formal 15 times, but owns no trousers or blazer
      acceptedOccasions: { formal: 15, gym: 10 },
    },
  };

  const chosen = resolvePreferredDefaultOccasion({
    garments: SAMPLE_WARDROBE,
    profile,
  });
  // Formal and Gym only have Closest Available looks, Office lacks trousers -> picks suitable Casual
  assert.equal(chosen, 'Casual');
});

test('Disabled personalization, empty history, and explicit occasion choice behave cleanly', () => {
  const partyProfile = {
    personalizationEnabled: false,
    preferredOccasions: ['Party'],
    learnedSignals: { acceptedOccasions: { party: 8 } },
  };
  assert.equal(
    resolvePreferredDefaultOccasion({
      garments: SAMPLE_WARDROBE,
      profile: partyProfile,
    }),
    'Casual'
  );

  // Empty history falls back sensibly to Casual
  assert.equal(
    resolvePreferredDefaultOccasion({
      garments: SAMPLE_WARDROBE,
      profile: {
        personalizationEnabled: true,
        preferredOccasions: [],
        learnedSignals: {},
      },
    }),
    'Casual'
  );

  // Explicit user occasion choice always takes precedence
  assert.equal(
    resolvePreferredDefaultOccasion({
      garments: SAMPLE_WARDROBE,
      profile: { ...partyProfile, personalizationEnabled: true },
      explicitOccasion: 'Formal',
    }),
    'Formal'
  );
});

test('Season selection handles All-Season, Summer, Winter, Monsoon and missing tags consistently', () => {
  assert.deepEqual([...TODAY_SEASONS], [
    'All-Season',
    'Summer',
    'Winter',
    'Monsoon',
  ]);
  assert.equal(resolveSeasonQueryParam('All-Season'), undefined);
  assert.equal(resolveSeasonQueryParam('Summer'), 'Summer');
  assert.equal(resolveSeasonQueryParam('Winter'), 'Winter');
  assert.equal(resolveSeasonQueryParam('Monsoon'), 'Monsoon');

  const profile = {
    personalizationEnabled: true,
    favoriteColors: ['White'],
    dislikedColors: [],
    stylePreferences: ['Casual'],
    preferredOccasions: ['Casual'],
    learnedSignals: {},
  };

  // All-Season preserves default top pick
  const allSeasonRule = generateRuleBasedCandidates(SAMPLE_WARDROBE, {
    occasion: 'Casual',
    seasonHint: resolveSeasonQueryParam('All-Season') ?? null,
    limit: 6,
  });
  const allSeasonPers = applyPersonalizationToCandidates({
    candidates: allSeasonRule.outfits,
    profile,
  });
  const defaultPick = selectTodaysPick(allSeasonPers.outfits, 'All-Season');
  assert.equal(defaultPick?.combinationKey, allSeasonPers.outfits[0].combinationKey);

  // Summer avoids Winter-only jacket
  const summerRule = generateRuleBasedCandidates(SAMPLE_WARDROBE, {
    occasion: 'Casual',
    seasonHint: 'Summer',
    limit: 6,
  });
  const summerPers = applyPersonalizationToCandidates({
    candidates: summerRule.outfits,
    profile,
  });
  const summerPick = selectTodaysPick(summerPers.outfits, 'Summer');
  assert.ok(summerPick);
  assert.equal(
    summerPick.items.some((i) => i.garment.season === 'Winter'),
    false
  );
  assert.equal(
    selectBestOutfitForContext(summerPers.outfits, { seasonHint: 'Summer' })?.combinationKey,
    summerPick.combinationKey
  );
  // Missing Summer tags returns false from hasExactSeasonMatch so UI does not falsely claim Summer tags
  assert.equal(hasExactSeasonMatch(summerPick, 'Summer'), false);

  // Winter selects Winter-tagged jacket
  const winterRule = generateRuleBasedCandidates(SAMPLE_WARDROBE, {
    occasion: 'Casual',
    seasonHint: 'Winter',
    limit: 6,
  });
  const winterPers = applyPersonalizationToCandidates({
    candidates: winterRule.outfits,
    profile,
  });
  const winterPick = selectTodaysPick(winterPers.outfits, 'Winter');
  assert.ok(winterPick?.items.some((i) => i.garment.season === 'Winter'));
  assert.equal(hasExactSeasonMatch(winterPick, 'Winter'), true);

  // Monsoon selects Monsoon-tagged items when present and skips Winter-only fallback when absent
  const monsoonWardrobe = [
    ...SAMPLE_WARDROBE,
    {
      _id: 'rain-j',
      name: 'Olive Rain Shell',
      category: 'Jacket',
      color: 'Olive',
      style: 'Casual',
      season: 'Monsoon',
      wearCount: 0,
    },
  ];
  const monsoonRule = generateRuleBasedCandidates(monsoonWardrobe, {
    occasion: 'Casual',
    seasonHint: 'Monsoon',
    limit: 6,
  });
  const monsoonPers = applyPersonalizationToCandidates({
    candidates: monsoonRule.outfits,
    profile,
  });
  const monsoonPick = selectTodaysPick(monsoonPers.outfits, 'Monsoon');
  assert.ok(monsoonPick?.items.some((i) => i.garment._id === 'rain-j'));
  assert.equal(hasExactSeasonMatch(monsoonPick, 'Monsoon'), true);

  // Without Monsoon-tagged items, Monsoon avoids Winter jacket when All-Season exists
  const noMonsoonRule = generateRuleBasedCandidates(SAMPLE_WARDROBE, {
    occasion: 'Casual',
    seasonHint: 'Monsoon',
    limit: 6,
  });
  const noMonsoonPick = selectTodaysPick(noMonsoonRule.outfits, 'Monsoon');
  assert.equal(
    noMonsoonPick?.items.some((i) => i.garment.season === 'Winter'),
    false
  );
  assert.equal(hasExactSeasonMatch(noMonsoonPick, 'Monsoon'), false);
});

test('HomeScreen source wires auto occasion and explicit season into API and selectTodaysPick', () => {
  const homePath = resolve(
    __dirname,
    '../../frontend/src/app/(tabs)/index.tsx'
  );
  const homeSource = fs.readFileSync(homePath, 'utf8');

  assert.match(homeSource, /recommendOutfits\(\s*'auto',\s*6,\s*resolveSeasonQueryParam/);
  assert.match(homeSource, /selectTodaysPick\(recRes\.outfits,\s*activeSeason\)/);
  assert.match(homeSource, /selectTodaysPick\(recRes\.outfits,\s*season\)/);
  assert.match(homeSource, /TODAY_SEASONS/);
  assert.match(homeSource, /resolveInitialTodaySeason\(/);
  assert.match(homeSource, /hasManualSeasonOverrideRef/);
});

test('resolveInitialTodaySeason normalizes valid seasons and falls back cleanly', () => {
  assert.equal(resolveInitialTodaySeason('All-Season'), 'All-Season');
  assert.equal(resolveInitialTodaySeason('Summer'), 'Summer');
  assert.equal(resolveInitialTodaySeason('Winter'), 'Winter');
  assert.equal(resolveInitialTodaySeason('Monsoon'), 'Monsoon');
  assert.equal(resolveInitialTodaySeason(' winter '), 'Winter');

  assert.equal(resolveInitialTodaySeason(undefined), 'All-Season');
  assert.equal(resolveInitialTodaySeason(null), 'All-Season');
  assert.equal(resolveInitialTodaySeason(''), 'All-Season');
  assert.equal(resolveInitialTodaySeason('Spring-Autumn'), 'All-Season');
  assert.equal(resolveInitialTodaySeason('Autumn'), 'All-Season');
});

test('UserProfile and updateProfile persist valid preferredSeason, preserve preferences, and reject invalid values', async () => {
  const originalFindOne = UserProfile.findOne;

  try {
    const profileDoc = new UserProfile({
      userId: 'season-test-user',
      name: 'Season Tester',
      stylePreferences: ['Smart Casual'],
      favoriteColors: ['Olive', 'Navy'],
      dislikedColors: ['Pink'],
      preferredOccasions: ['Party', 'Casual'],
      budgetPreference: '2000-5000',
      personalizationEnabled: true,
    });

    // Default schema value is All-Season
    assert.equal(profileDoc.preferredSeason, 'All-Season');

    // Validate before saving via in-memory mock (no MongoDB write)
    profileDoc.save = async function mockedSave() {
      await this.validate();
      return this;
    };

    UserProfile.findOne = async () => profileDoc;

    const createMockRes = () => ({
      statusCode: 200,
      payload: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.payload = body;
        return this;
      },
    });

    for (const season of ['Summer', 'Winter', 'Monsoon', 'All-Season']) {
      const res = createMockRes();
      await updateProfile(
        {
          userId: 'season-test-user',
          body: { preferredSeason: season },
        },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.payload.success, true);
      assert.equal(profileDoc.preferredSeason, season);
      assert.deepEqual(profileDoc.dislikedColors, ['Pink']);
      assert.deepEqual(profileDoc.favoriteColors, ['Olive', 'Navy']);
      assert.deepEqual(profileDoc.preferredOccasions, ['Party', 'Casual']);
      assert.equal(profileDoc.personalizationEnabled, true);
    }

    // Invalid preferredSeason returns HTTP 400 and preserves previous valid value
    profileDoc.preferredSeason = 'Winter';
    const invalidRes = createMockRes();
    await updateProfile(
      {
        userId: 'season-test-user',
        body: { preferredSeason: 'Spring-Autumn' },
      },
      invalidRes
    );
    assert.equal(invalidRes.statusCode, 400);
    assert.equal(invalidRes.payload.success, false);

    // Explicit All-Season query resolution still omits backend season parameter while preferredSeason works with auto occasion
    assert.equal(resolveSeasonQueryParam('All-Season'), undefined);
    const chosenOccasion = resolvePreferredDefaultOccasion({
      garments: SAMPLE_WARDROBE,
      profile: {
        personalizationEnabled: true,
        preferredOccasions: ['Party', 'Casual'],
        preferredSeason: 'Winter',
        learnedSignals: { acceptedOccasions: { party: 3 } },
      },
      seasonHint: 'Winter',
    });
    assert.equal(chosenOccasion, 'Party');
  } finally {
    UserProfile.findOne = originalFindOne;
  }
});

test('OutfitsScreen source wires preferredSeason sync, season selector, and assistant alternatives UI cleanly', () => {
  const outfitsPath = resolve(
    __dirname,
    '../../frontend/src/app/(tabs)/outfits.tsx'
  );
  const generateSectionPath = resolve(
    __dirname,
    '../../frontend/src/components/vybe/OutfitsGenerateSection.tsx'
  );
  const threadSectionPath = resolve(
    __dirname,
    '../../frontend/src/components/vybe/OutfitsAssistantThread.tsx'
  );
  const outfitsSource = fs.readFileSync(outfitsPath, 'utf8');
  const generateSectionSource = fs.readFileSync(generateSectionPath, 'utf8');
  const threadSectionSource = fs.readFileSync(threadSectionPath, 'utf8');

  assert.match(generateSectionSource, /TODAY_SEASONS/);
  assert.match(outfitsSource, /resolveInitialTodaySeason\(/);
  assert.match(outfitsSource, /resolveSeasonQueryParam\(/);
  assert.match(outfitsSource, /vybeApi\.recommendOutfits\([\s\S]*resolveSeasonQueryParam\(/);
  assert.match(outfitsSource, /vybeApi\.getProfile\(\)/);
  assert.match(outfitsSource, /selectedAlternativeIndex/);
  assert.match(threadSectionSource, /ALTERNATIVE OPTIONS/);
  assert.match(threadSectionSource, /Back to Top Pick/);
});


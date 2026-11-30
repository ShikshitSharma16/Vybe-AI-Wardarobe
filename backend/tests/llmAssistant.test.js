import test from 'node:test';
import assert from 'node:assert/strict';

import { handleConversationalStylingTurn } from '../src/services/assistantService.js';
import {
  LLM_RATE_LIMIT,
  composeGroundedReplyWithLlm,
  interpretStylingRequestWithLlm,
  resetLlmRateLimitsForTests,
  resetOpenAiClientForTests,
  validateGroundedReply,
  validateStructuredIntent,
} from '../src/services/llmStylingService.js';
import { normalizeCombinationKey } from '../src/services/personalizationService.js';

const WARDROBE = [
  {
    _id: '6b0a86c99ae135ee51993433',
    name: 'White Formal Shirt',
    category: 'Shirt',
    color: 'White',
    style: 'Formal',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a86c99ae135ee51993440',
    name: 'Blue Oxford Shirt',
    category: 'Shirt',
    color: 'Blue',
    style: 'Smart Casual',
    season: 'All-Season',
    wearCount: 0,
  },
  {
    _id: '6b0a8a819ae135ee51993438',
    name: 'Charcoal Trousers',
    category: 'Trousers',
    color: 'Charcoal',
    style: 'Formal',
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
  {
    _id: '6b0a8a819ae135ee51993439',
    name: 'Navy Blazer',
    category: 'Blazer',
    color: 'Navy',
    style: 'Formal',
    season: 'Winter',
    wearCount: 0,
  },
  {
    _id: '6b0a8a819ae135ee51993441',
    name: 'Black Oxfords',
    category: 'Formal Shoes',
    color: 'Black',
    style: 'Formal',
    season: 'All-Season',
    wearCount: 0,
  },
];

const PROFILE = {
  userId: 'llm-test-user',
  personalizationEnabled: true,
  favoriteColors: ['White', 'Navy'],
  dislikedColors: [],
  stylePreferences: ['Formal', 'Smart Casual'],
  preferredOccasions: ['Office', 'Formal'],
  preferredSeason: 'All-Season',
  budgetPreference: '2000-5000',
  learnedSignals: {},
};

const createMockLlmClient = (handlers = {}) => ({
  responses: {
    create: async (params, opts) => {
      if (handlers.onCreate) {
        return handlers.onCreate(params, opts);
      }
      const schemaName = params?.text?.format?.name;
      if (schemaName === 'vybe_styling_intent' && handlers.intentPayload) {
        return { output_text: JSON.stringify(handlers.intentPayload) };
      }
      if (schemaName === 'vybe_grounded_reply' && handlers.replyPayload) {
        return { output_text: JSON.stringify(handlers.replyPayload) };
      }
      throw new Error('Unhandled mock response schema');
    },
  },
});

const emptyIntent = (overrides = {}) => ({
  occasion: 'Formal',
  season: null,
  preferredColors: [],
  avoidColors: [],
  requiredCategories: [],
  removedCategories: [],
  pinGarmentIds: [],
  excludeGarmentIds: [],
  formalityShift: null,
  wantsAnotherOption: false,
  availabilityCheckCategories: [],
  clarificationNeeded: false,
  clarificationQuestion: null,
  clarificationOptions: [],
  claimedPreferenceChange: false,
  ...overrides,
});

test('Structured LLM intent and grounded reply integrate with deterministic candidates and continuity', async () => {
  resetLlmRateLimitsForTests();
  resetOpenAiClientForTests();

  const client = createMockLlmClient({
    intentPayload: emptyIntent({
      occasion: 'Office',
      pinGarmentIds: ['6b0a86c99ae135ee51993440'], // Blue Oxford Shirt
    }),
    replyPayload: {
      reply:
        'Your Blue Oxford Shirt pairs smoothly with Charcoal Trousers for a sharp office look today.',
      referencedGarmentIds: ['6b0a86c99ae135ee51993440', '6b0a8a819ae135ee51993438'],
      claimedPermanentLearning: false,
    },
  });

  const turn1 = await handleConversationalStylingTurn({
    userId: 'llm-user-1',
    garments: WARDROBE,
    prompt: 'Show me an office outfit with my blue shirt',
    profile: PROFILE,
    llmClient: client,
  });

  assert.equal(turn1.aiMode, 'llm-grounded');
  assert.equal(turn1.recommendedOutfit.occasion, 'Office');
  assert.ok(
    turn1.recommendedOutfit.items.some(
      (i) => String(i.garment._id) === '6b0a86c99ae135ee51993440'
    )
  );
  assert.match(turn1.reply, /Blue Oxford Shirt/);

  // Turn 2: "not that shirt" uses excludeGarmentIds and switches to White Formal Shirt
  const followClient = createMockLlmClient({
    intentPayload: emptyIntent({
      occasion: null,
      excludeGarmentIds: ['6b0a86c99ae135ee51993440'],
    }),
    replyPayload: {
      reply:
        'Switched to your White Formal Shirt with Charcoal Trousers while keeping your office context.',
      referencedGarmentIds: ['6b0a86c99ae135ee51993433', '6b0a8a819ae135ee51993438'],
      claimedPermanentLearning: false,
    },
  });

  const turn2 = await handleConversationalStylingTurn({
    userId: 'llm-user-1',
    garments: WARDROBE,
    prompt: 'Actually not that shirt',
    previousState: {
      currentOccasion: turn1.nextState.currentOccasion,
      currentSeason: turn1.nextState.currentSeason,
      constraints: turn1.nextState.constraints,
      latestRecommendation: turn1.nextState.latestRecommendation,
    },
    profile: PROFILE,
    llmClient: followClient,
  });

  assert.equal(turn2.recommendedOutfit.occasion, 'Office');
  assert.equal(
    turn2.recommendedOutfit.items.some(
      (i) => String(i.garment._id) === '6b0a86c99ae135ee51993440'
    ),
    false
  );
  assert.ok(
    turn2.recommendedOutfit.items.some(
      (i) => String(i.garment._id) === '6b0a86c99ae135ee51993433'
    )
  );
});

test('LLM validation rejects hallucinated garment IDs, malformed JSON, and false learning claims', async () => {
  const ownedSet = new Set(WARDROBE.map((g) => String(g._id)));

  // Unknown hallucinated ID is dropped while valid owned ID is kept
  const sanitized = validateStructuredIntent(
    emptyIntent({
      occasion: 'Formal',
      pinGarmentIds: ['hallucinated-999', '6b0a86c99ae135ee51993433'],
      excludeGarmentIds: ['fake-sku-123'],
    }),
    ownedSet
  );
  assert.deepEqual(sanitized.pinGarmentIds, ['6b0a86c99ae135ee51993433']);
  assert.deepEqual(sanitized.excludeGarmentIds, []);
  assert.deepEqual(sanitized.droppedUnknownIds, ['hallucinated-999', 'fake-sku-123']);

  // Unsupported/invented occasion causes schema rejection -> null
  assert.equal(
    validateStructuredIntent(emptyIntent({ occasion: 'Spacewalk' }), ownedSet),
    null
  );

  // Reply validation rejects ungrounded ID or permanent preference saving claim
  assert.deepEqual(
    validateGroundedReply(
      {
        reply: 'Wear Gucci Loafers instead.',
        referencedGarmentIds: ['invented-id-1'],
        claimedPermanentLearning: false,
      },
      ownedSet
    ),
    { valid: false, reason: 'ungrounded_garment_id' }
  );

  assert.deepEqual(
    validateGroundedReply(
      {
        reply: 'I have permanently saved your preference to your profile.',
        referencedGarmentIds: ['6b0a86c99ae135ee51993433'],
        claimedPermanentLearning: false,
      },
      ownedSet
    ),
    { valid: false, reason: 'claimed_permanent_learning' }
  );

  // End-to-end turn falls back safely when OpenAI returns invalid JSON
  resetLlmRateLimitsForTests();
  const brokenJsonClient = {
    responses: {
      create: async () => ({ output_text: '{not valid json' }),
    },
  };

  const fallbackTurn = await handleConversationalStylingTurn({
    userId: 'llm-fallback-user',
    garments: WARDROBE,
    prompt: 'I need a formal office outfit',
    profile: PROFILE,
    llmClient: brokenJsonClient,
  });

  assert.equal(fallbackTurn.aiMode, 'deterministic-fallback');
  assert.ok(fallbackTurn.recommendedOutfit);
  assert.ok(
    fallbackTurn.recommendedOutfit.items.every((item) =>
      ownedSet.has(String(item.garment._id))
    )
  );
});

test('LLM preserves rejection memory and falls back cleanly on timeout or rate limit', async () => {
  resetLlmRateLimitsForTests();

  const rejectedComboKey = normalizeCombinationKey([
    '6b0a86c99ae135ee51993433',
    '6b0a8a819ae135ee51993438',
    '6b0a8a819ae135ee51993439',
    '6b0a8a819ae135ee51993441',
  ]);

  const timeoutClient = {
    responses: {
      create: async () => {
        const err = new Error('Request timed out');
        err.name = 'APIConnectionTimeoutError';
        throw err;
      },
    },
  };

  const turnAfterTimeout = await handleConversationalStylingTurn({
    userId: 'llm-timeout-user',
    garments: WARDROBE,
    prompt: 'Suggest a formal outfit',
    profile: PROFILE,
    rejectedKeys: new Set([rejectedComboKey]),
    llmClient: timeoutClient,
  });

  assert.equal(turnAfterTimeout.aiMode, 'deterministic-fallback');
  assert.notEqual(
    turnAfterTimeout.recommendedOutfit.combinationKey,
    rejectedComboKey
  );

  // Local per-user LLM rate limit triggers clean rate_limited reason without crashing
  const noopClient = createMockLlmClient({
    intentPayload: emptyIntent({ occasion: 'Casual' }),
  });
  for (let i = 0; i < LLM_RATE_LIMIT.maxRequests; i += 1) {
    const okRes = await interpretStylingRequestWithLlm({
      userId: 'rate-limit-user',
      prompt: 'Casual look',
      garments: WARDROBE,
      clientOverride: noopClient,
    });
    assert.equal(okRes.ok, true);
  }
  const blockedRes = await interpretStylingRequestWithLlm({
    userId: 'rate-limit-user',
    prompt: 'Casual look',
    garments: WARDROBE,
    clientOverride: noopClient,
  });
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.reason, 'rate_limited');

  const synthBlocked = await composeGroundedReplyWithLlm({
    userId: 'rate-limit-user',
    primaryOutfit: turnAfterTimeout.recommendedOutfit,
    clientOverride: noopClient,
  });
  assert.equal(synthBlocked.ok, false);
  assert.equal(synthBlocked.reason, 'rate_limited');
});


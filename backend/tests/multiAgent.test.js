import test from 'node:test';
import assert from 'node:assert/strict';

import {
  classifyMultiAgentIntent,
  orchestrateMultiAgentRequest,
} from '../src/services/multiAgentCoordinator.js';
import { runShoppingAgent } from '../src/services/agents/shoppingAgent.js';
import { runStylistAgent } from '../src/services/agents/stylistAgent.js';
import { runWardrobeAgent } from '../src/services/agents/wardrobeAgent.js';
import {
  AGENT_ORCHESTRATE_RATE_LIMIT,
  createAgentOrchestrateHandler,
} from '../src/controllers/agentController.js';
import { createUserWindowRateLimiter } from '../src/services/llmStylingService.js';

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

const makeSnapshot = (userId = 'user-a') => ({
  userId,
  garments: [
    {
      _id: 'g1',
      userId,
      name: 'White Linen Shirt',
      category: 'Shirt',
      color: 'White',
      fabric: 'Linen',
      seasons: ['Summer', 'All-Season'],
      occasions: ['Casual', 'Office'],
      wearCount: 0,
    },
    {
      _id: 'g2',
      userId,
      name: 'Navy Chinos',
      category: 'Trousers',
      color: 'Navy',
      fabric: 'Cotton',
      seasons: ['All-Season'],
      occasions: ['Casual', 'Office'],
      wearCount: 3,
    },
  ],
  wearHistory: [
    { _id: 'wh1', userId, garmentIds: ['g2'], wornAt: new Date().toISOString() },
  ],
  savedOutfits: [
    { _id: 'so1', userId, occasion: 'Casual', garmentIds: ['g1', 'g2'] },
  ],
  categoryCounts: { Shirt: 1, Trousers: 1 },
  unwornGarments: [
    {
      _id: 'g1',
      userId,
      name: 'White Linen Shirt',
      category: 'Shirt',
      color: 'White',
    },
  ],
  mostWornGarments: [
    { _id: 'g2', userId, name: 'Navy Chinos', category: 'Trousers', wearCount: 3 },
  ],
});

test('1. Deterministic routing classifies Wardrobe-only, Stylist-only, Shopping-only, Parallel, and Sequential prompts', () => {
  const wOnly = classifyMultiAgentIntent('How many unworn shirts are in my wardrobe?');
  assert.equal(wOnly.primaryAgent, 'wardrobe');
  assert.equal(wOnly.executionMode, 'single');
  assert.deepEqual(wOnly.agents, ['wardrobe']);
  assert.equal(wOnly.shouldSearchLiveCatalog, false);

  const sOnly = classifyMultiAgentIntent('Suggest a wedding outfit');
  assert.equal(sOnly.primaryAgent, 'stylist');
  assert.equal(sOnly.executionMode, 'single');
  assert.deepEqual(sOnly.agents, ['stylist']);
  assert.equal(sOnly.shouldSearchLiveCatalog, false);

  const shOnly = classifyMultiAgentIntent('What is my remaining shopping budget?');
  assert.equal(shOnly.primaryAgent, 'shopping');
  assert.equal(shOnly.executionMode, 'single');
  assert.deepEqual(shOnly.agents, ['shopping']);
  assert.equal(shOnly.shouldSearchLiveCatalog, false);

  const parallel = classifyMultiAgentIntent(
    'Style an office outfit using my unworn wardrobe pieces'
  );
  assert.equal(parallel.executionMode, 'parallel');
  assert.deepEqual(parallel.agents, ['wardrobe', 'stylist']);

  const sequential = classifyMultiAgentIntent(
    'Check my wardrobe gaps, style a winter outfit, and find deals to buy'
  );
  assert.equal(sequential.executionMode, 'sequential');
  assert.deepEqual(sequential.agents, ['wardrobe', 'stylist', 'shopping']);
  assert.equal(sequential.shouldSearchLiveCatalog, true);
});

test('2. Wardrobe-only orchestration returns real snapshot insights without calling Stylist or Shopping', async () => {
  let stylistCalled = false;
  let shoppingCalled = false;
  const snapshot = makeSnapshot('user-1');

  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'How many unworn shirts are in my wardrobe?' },
    {
      loadWardrobeSnapshot: async (uid) => {
        assert.equal(uid, 'user-1');
        return snapshot;
      },
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Delhi' }),
      ConversationModel: null,
      runStylistAgent: async () => {
        stylistCalled = true;
        return {};
      },
      runShoppingAgent: async () => {
        shoppingCalled = true;
        return {};
      },
    }
  );

  assert.equal(stylistCalled, false);
  assert.equal(shoppingCalled, false);
  assert.equal(result.primaryAgent, 'wardrobe');
  assert.equal(result.wardrobeInsights.totalItems, 2);
  assert.equal(result.wardrobeInsights.unwornCount, 1);
  assert.equal(result.degradedAgents.length, 0);
});

test('3. Stylist-only prompt does NOT invoke Shopping or SerpApi', async () => {
  let shoppingCalled = false;
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Suggest an office outfit for today' },
    {
      loadWardrobeSnapshot: async () => makeSnapshot('user-1'),
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Mumbai' }),
      ConversationModel: null,
      runStylistAgent: async (ctx) => ({
        reply: 'Pair your White Linen Shirt with Navy Chinos.',
        outfit: {
          title: 'Crisp Office Look',
          occasion: 'Office',
          combinationKey: 'g1+g2',
          items: ctx.wardrobeSnapshot.garments.map((g) => ({ garment: g })),
        },
        intent: { occasion: 'Office', seasonHint: 'All-Season' },
      }),
      runShoppingAgent: async () => {
        shoppingCalled = true;
        return {};
      },
    }
  );

  assert.equal(shoppingCalled, false);
  assert.equal(result.primaryAgent, 'stylist');
  assert.equal(result.outfit.title, 'Crisp Office Look');
  assert.equal(result.shoppingRecommendations, null);
});

test('4. Sequential pipeline passes missing items from Stylist/Wardrobe to Shopping Agent', async () => {
  let receivedMissingItems = null;
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Suggest a cold winter outfit and buy what is missing' },
    {
      loadWardrobeSnapshot: async () => makeSnapshot('user-1'),
      getOrCreateUserProfile: async () => ({}),
      ConversationModel: null,
      runStylistAgent: async () => ({
        reply: 'Layer a warm coat over your shirt and chinos.',
        outfit: { title: 'Winter Layer', occasion: 'Casual', items: [] },
        missingItemsForShopping: ['Insulated Winter Coat'],
      }),
      runShoppingAgent: async (_ctx, opts) => {
        receivedMissingItems = opts.missingItems;
        return {
          reply: 'Found 1 coat deal within budget.',
          shoppingRecommendations: {
            query: 'Insulated Winter Coat',
            liveSearchExecuted: true,
            providerStatus: 'live',
            suppressedDuplicates: 0,
            deals: [{ id: 'd1', title: 'Wool Blend Coat', priceInr: 2499, withinBudget: true }],
            retailerSearchLinks: [],
          },
          budgetContext: {
            activeMonthlyBudgetInr: 5000,
            currentMonthSpentInr: 1000,
            remainingMonthlyBudgetInr: 4000,
          },
        };
      },
    }
  );

  assert.equal(result.executionMode, 'sequential');
  assert.deepEqual(receivedMissingItems, ['Insulated Winter Coat']);
  assert.equal(result.shoppingRecommendations.deals.length, 1);
  assert.equal(result.budgetContext.remainingMonthlyBudgetInr, 4000);
});

test('5. Shared context preserves userId, profile, and wardrobe snapshot across agents', async () => {
  const seenUserIds = [];
  const profileObj = { defaultLocation: 'Bengaluru', preferredStyle: 'Minimal' };
  const snapshot = makeSnapshot('user-xyz');

  await orchestrateMultiAgentRequest(
    'user-xyz',
    { prompt: 'Style a casual outfit using my unworn wardrobe pieces' },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => profileObj,
      ConversationModel: null,
      runWardrobeAgent: async (ctx) => {
        seenUserIds.push(['wardrobe', ctx.userId, ctx.profileSnapshot?.defaultLocation]);
        return runWardrobeAgent(ctx);
      },
      runStylistAgent: async (ctx) => {
        seenUserIds.push(['stylist', ctx.userId, ctx.wardrobeSnapshot.garments.length]);
        return { reply: 'Styled from shared snapshot.', outfit: null };
      },
    }
  );

  assert.deepEqual(seenUserIds, [
    ['wardrobe', 'user-xyz', 'Bengaluru'],
    ['stylist', 'user-xyz', 2],
  ]);
});

test('6. Shopping Agent enforces remaining monthly budget cap and suppresses owned/recent duplicates', async () => {
  let queriedBudgetCap = null;
  const ctx = {
    userId: 'user-1',
    wardrobeSnapshot: {
      garments: [
        { _id: 'g1', name: 'White Linen Shirt', category: 'Shirt', color: 'White' },
      ],
    },
  };

  const res = await runShoppingAgent(ctx, {
    missingItems: ['White Linen Shirt', 'Black Derby Shoes', 'Leather Belt'],
    shouldSearchLiveCatalog: true,
    deps: {
      getUserSpendingAndBudgetSummary: async () => ({
        spending: { currentMonthSpentInr: 3500 },
        budget: { activeMonthlyBudgetInr: 5000, remainingMonthlyBudgetInr: 1500 },
      }),
      listPurchaseRecords: async () => [
        {
          status: 'Delivered',
          items: [{ name: 'Black Derby Shoes' }],
        },
      ],
      findWardrobeAwareDeals: async (_uid, opts) => {
        queriedBudgetCap = opts.maxBudgetInr;
        return {
          query: opts.query,
          providerStatus: 'live',
          deals: [{ id: 'belt-1', title: 'Tan Leather Belt', priceInr: 999 }],
          retailerSearchLinks: [],
          filteredOutDuplicates: 0,
        };
      },
    },
  });

  assert.equal(queriedBudgetCap, 1500);
  assert.deepEqual(res.shoppingRecommendations.suppressedDuplicates, [
    'White Linen Shirt',
    'Black Derby Shoes',
  ]);
  assert.equal(res.shoppingRecommendations.query, 'Leather Belt');
  assert.equal(res.shoppingRecommendations.liveSearchExecuted, true);
});

test('7. Shopping Agent does NOT call findWardrobeAwareDeals when shouldSearchLiveCatalog is false', async () => {
  let liveCalled = false;
  const res = await runShoppingAgent(
    { userId: 'user-1', wardrobeSnapshot: { garments: [] } },
    {
      shouldSearchLiveCatalog: false,
      deps: {
        getUserSpendingAndBudgetSummary: async () => ({
          spending: { currentMonthSpentInr: 1200 },
          budget: { activeMonthlyBudgetInr: 4000, remainingMonthlyBudgetInr: 2800 },
        }),
        listPurchaseRecords: async () => [],
        findWardrobeAwareDeals: async () => {
          liveCalled = true;
          return { deals: [] };
        },
      },
    }
  );

  assert.equal(liveCalled, false);
  assert.equal(res.shoppingRecommendations.liveSearchExecuted, false);
  assert.equal(res.shoppingRecommendations.providerStatus, 'not_requested');
  assert.match(res.summary, /2,800|2800/);
});

test('8. Shopping Agent passes onlyVerifiedDiscounts flag through to deal discovery', async () => {
  let seenVerifiedFlag = false;
  await runShoppingAgent(
    { userId: 'user-1', wardrobeSnapshot: { garments: [] } },
    {
      shouldSearchLiveCatalog: true,
      onlyVerifiedDiscounts: true,
      searchQuery: 'Beige Blazer',
      deps: {
        getUserSpendingAndBudgetSummary: async () => ({
          spending: { currentMonthSpentInr: 0 },
          budget: { activeMonthlyBudgetInr: 6000, remainingMonthlyBudgetInr: 6000 },
        }),
        listPurchaseRecords: async () => [],
        findWardrobeAwareDeals: async (_uid, opts) => {
          seenVerifiedFlag = opts.onlyVerifiedDiscounts;
          return {
            query: opts.query,
            providerStatus: 'live',
            deals: [],
            retailerSearchLinks: [],
          };
        },
      },
    }
  );

  assert.equal(seenVerifiedFlag, true);
});

test('9. Partial agent failure degrades gracefully and preserves successful agents output', async () => {
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Style a casual outfit using my unworn wardrobe pieces' },
    {
      loadWardrobeSnapshot: async () => makeSnapshot('user-1'),
      getOrCreateUserProfile: async () => ({}),
      ConversationModel: null,
      runWardrobeAgent: async () => {
        throw new Error('Wardrobe insight temporarily failed');
      },
      runStylistAgent: async () => ({
        reply: 'Wear your White Linen Shirt with Navy Chinos.',
        outfit: { title: 'Clean Casual', occasion: 'Casual', items: [] },
      }),
    }
  );

  assert.equal(result.degradedAgents.length, 1);
  assert.equal(result.degradedAgents[0].agent, 'wardrobe');
  assert.match(result.degradedAgents[0].reason, /temporarily failed/i);
  assert.equal(result.outfit.title, 'Clean Casual');
  assert.match(result.reply, /White Linen Shirt/);
});

test('10. Coordinator persists multi-agent turns into StylingConversation', async () => {
  let createdPayload = null;
  const FakeConversationModel = {
    create: async (doc) => {
      createdPayload = doc;
      return { _id: '675000000000000000000099', ...doc };
    },
  };

  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Suggest an office outfit' },
    {
      loadWardrobeSnapshot: async () => makeSnapshot('user-1'),
      getOrCreateUserProfile: async () => ({}),
      ConversationModel: FakeConversationModel,
      runStylistAgent: async () => ({
        reply: 'Try the Crisp Office Look.',
        outfit: {
          title: 'Crisp Office Look',
          occasion: 'Office',
          combinationKey: 'g1+g2',
          items: [],
        },
        intent: { occasion: 'Office', seasonHint: 'All-Season' },
      }),
    }
  );

  assert.equal(result.conversationId, '675000000000000000000099');
  assert.equal(createdPayload.userId, 'user-1');
  assert.equal(createdPayload.messages.length, 2);
  assert.equal(createdPayload.messages[0].role, 'user');
  assert.equal(createdPayload.messages[1].role, 'assistant');
});

test('11. Unauthenticated request (missing req.userId) returns HTTP 401', async () => {
  const handler = createAgentOrchestrateHandler({
    orchestrateFn: async () => {
      throw new Error('Should not run');
    },
  });
  const req = { body: { prompt: 'Suggest an outfit' } };
  const res = createMockRes();
  await handler(req, res, () => {});

  assert.equal(res.statusCode, 401);
  assert.equal(res.body.code, 'AUTHENTICATION_REQUIRED');
});

test('12. Cross-user isolation: forged req.body.userId is ignored and conversation lookup scopes to req.userId', async () => {
  let queriedFilter = null;
  const FakeConversationModel = {
    findOne: async (filter) => {
      queriedFilter = filter;
      return null;
    },
  };

  await assert.rejects(
    () =>
      orchestrateMultiAgentRequest(
        'real-auth-user',
        {
          prompt: 'Suggest an outfit',
          conversationId: '675000000000000000000011',
          userId: 'forged-other-user',
        },
        {
          ConversationModel: FakeConversationModel,
        }
      ),
    (err) => err?.statusCode === 404
  );

  assert.deepEqual(queriedFilter, {
    _id: '675000000000000000000011',
    userId: 'real-auth-user',
  });
});

test('13. Per-user rate limiter returns HTTP 429 after exceeding maxRequests', async () => {
  const limiter = createUserWindowRateLimiter({ maxRequests: 2, windowMs: 60_000 });
  const handler = createAgentOrchestrateHandler({
    rateLimiter: limiter,
    orchestrateFn: async () => ({ reply: 'ok', agentsInvoked: ['stylist'] }),
  });

  for (let i = 0; i < 2; i += 1) {
    const res = createMockRes();
    await handler({ userId: 'u-rate', body: { prompt: 'Hello' } }, res, () => {});
    assert.equal(res.statusCode, 200);
  }

  const blockedRes = createMockRes();
  await handler({ userId: 'u-rate', body: { prompt: 'Hello' } }, blockedRes, () => {});
  assert.equal(blockedRes.statusCode, 429);
  assert.equal(blockedRes.body.code, 'AGENT_RATE_LIMITED');
  assert.equal(AGENT_ORCHESTRATE_RATE_LIMIT.maxRequests, 20);
});

test('14. Agent timeout marks timed-out specialist as degraded without crashing coordinator', async () => {
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'How many unworn shirts are in my wardrobe?' },
    {
      agentTimeoutMs: 25,
      loadWardrobeSnapshot: async () => makeSnapshot('user-1'),
      getOrCreateUserProfile: async () => ({}),
      ConversationModel: null,
      runWardrobeAgent: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ reply: 'too late' }), 200);
        }),
    }
  );

  assert.equal(result.degradedAgents.length, 1);
  assert.equal(result.degradedAgents[0].agent, 'wardrobe');
  assert.match(result.degradedAgents[0].reason, /timed out/i);
  assert.equal(result.agentTrace[0].status, 'degraded');
});

test('15. Stylist Agent handles missingAdditions as empty array cleanly', async () => {
  const snapshot = makeSnapshot('user-1');
  const res = await runStylistAgent(
    {
      userId: 'user-1',
      prompt: 'Suggest a casual outfit',
      wardrobeSnapshot: snapshot,
      profileSnapshot: { defaultLocation: 'Jammu' },
      weatherContext: { ok: true, conditionLabel: 'Clear', tempBand: 'mild', flags: {} },
    },
    {
      wardrobeInsights: { totalItems: 2, missingAdditions: [] },
      deps: {
        handleStylingAssistantRequest: async () => ({
          reply: 'Wear White Linen Shirt with Navy Chinos.',
          recommendedOutfit: {
            title: 'Everyday Smart',
            occasion: 'Casual',
            items: snapshot.garments.map((g) => ({ garment: g })),
            missingItems: [],
          },
        }),
        analyzeWeatherWardrobeNeeds: () => ({ missingAdditions: [] }),
        mergeWeatherMissingItems: (existing) => existing,
        enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
      },
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.outfit.title, 'Everyday Smart');
  assert.deepEqual(res.missingItemsForShopping, []);
});

test('16. Stylist Agent handles missingAdditions as null cleanly', async () => {
  const snapshot = makeSnapshot('user-1');
  const res = await runStylistAgent(
    {
      userId: 'user-1',
      prompt: 'Suggest a casual outfit',
      wardrobeSnapshot: snapshot,
      weatherContext: { ok: true, conditionLabel: 'Clear', tempBand: 'mild', flags: {} },
    },
    {
      wardrobeInsights: { totalItems: 2, missingAdditions: null },
      deps: {
        handleStylingAssistantRequest: async () => ({
          reply: 'Wear White Linen Shirt with Navy Chinos.',
          recommendedOutfit: {
            title: 'Everyday Smart',
            occasion: 'Casual',
            items: snapshot.garments.map((g) => ({ garment: g })),
          },
        }),
        analyzeWeatherWardrobeNeeds: () => ({ missingAdditions: null }),
        mergeWeatherMissingItems: (existing) => existing,
        enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
      },
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.outfit.title, 'Everyday Smart');
  assert.deepEqual(res.missingItemsForShopping, []);
});

test('17. Stylist Agent handles null weather analysis and null wardrobeInsights without crashing', async () => {
  const snapshot = makeSnapshot('user-1');
  // Reproduces exact physical-device failure: liveWeather is { ok: false } so real analyzeWeatherWardrobeNeeds returns null
  const res = await runStylistAgent(
    {
      userId: 'user-1',
      prompt: 'Suggest a casual outfit',
      wardrobeSnapshot: snapshot,
      weatherContext: { ok: false, summaryText: 'Unavailable' },
    },
    {
      wardrobeInsights: null,
      deps: {
        handleStylingAssistantRequest: async () => ({
          reply: 'Wear White Linen Shirt with Navy Chinos.',
          recommendedOutfit: {
            title: 'Fallback Look',
            occasion: 'Casual',
            items: snapshot.garments.map((g) => ({ garment: g })),
            missingItems: [{ slot: 'footwear', label: 'White Sneakers' }],
          },
        }),
        enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
      },
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.outfit.title, 'Fallback Look');
  assert.equal(res.outfit.missingItems.length, 1);
});

test('18. Stylist Agent handles wardrobeInsights missing optional fields cleanly', async () => {
  const snapshot = makeSnapshot('user-1');
  const res = await runStylistAgent(
    {
      userId: 'user-1',
      prompt: 'Suggest an office outfit',
      wardrobeSnapshot: snapshot,
    },
    {
      wardrobeInsights: { totalItems: 2 },
      deps: {
        handleStylingAssistantRequest: async () => ({
          reply: 'Crisp office pairing.',
          recommendedOutfit: {
            title: 'Office Look',
            occasion: 'Office',
            items: snapshot.garments.map((g) => ({ garment: g })),
          },
        }),
        enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
      },
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.outfit.title, 'Office Look');
  assert.deepEqual(res.missingItemsForShopping, []);
});

test('19. Sequential pipeline continues Stylist Agent when Wardrobe Agent fails and reports degradedAgents accurately', async () => {
  const snapshot = makeSnapshot('user-1');
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    {
      prompt: 'Check my wardrobe gaps, style a cold outfit, and buy missing items',
      weatherContext: {
        ok: true,
        conditionLabel: 'Cold',
        tempBand: 'cold',
        flags: { isCold: true, isVeryCold: false, isRainy: false, isHot: false, isHumid: false, isWindy: false },
      },
    },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Jammu' }),
      ConversationModel: null,
      runWardrobeAgent: async () => {
        throw new Error('Wardrobe DB read failed');
      },
      runStylistAgent: (ctx, opts) =>
        runStylistAgent(ctx, {
          ...opts,
          deps: {
            handleStylingAssistantRequest: async () => ({
              reply: 'Layer up with your shirt and chinos.',
              recommendedOutfit: {
                title: 'Warm Layer Look',
                occasion: 'Casual',
                items: snapshot.garments.map((g) => ({ garment: g })),
              },
            }),
            enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
          },
        }),
      runShoppingAgent: async (ctx, opts) =>
        runShoppingAgent(ctx, {
          ...opts,
          deps: {
            getUserSpendingAndBudgetSummary: async () => ({
              spending: { currentMonthSpentInr: 0 },
              budget: { activeMonthlyBudgetInr: 5000, remainingMonthlyBudgetInr: 5000 },
            }),
            listPurchaseRecords: async () => [],
            findWardrobeAwareDeals: async () => ({
              query: opts.missingItems?.[0]?.label || 'Jacket',
              providerStatus: 'live',
              deals: [],
              retailerSearchLinks: [],
            }),
          },
        }),
    }
  );

  assert.equal(result.degradedAgents.length, 1);
  assert.equal(result.degradedAgents[0].agent, 'wardrobe');
  assert.equal(result.outfit.title, 'Warm Layer Look');
  assert.match(result.reply, /Layer up/);
});

test('20. Real Wardrobe -> Stylist -> Shopping sequential handoff passes weather-enriched missing items cleanly', async () => {
  const snapshot = makeSnapshot('user-1');
  let shoppingReceivedMissing = null;

  const result = await orchestrateMultiAgentRequest(
    'user-1',
    {
      prompt: 'Check my wardrobe gaps, style a winter outfit, and find deals to buy',
      weatherContext: {
        ok: true,
        conditionLabel: 'Cold',
        tempBand: 'cold',
        summaryText: '10°C Cold',
        flags: { isCold: true, isVeryCold: false, isRainy: false, isHot: false, isHumid: false, isWindy: false },
      },
    },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Jammu' }),
      ConversationModel: null,
      runWardrobeAgent: (ctx) => runWardrobeAgent(ctx),
      runStylistAgent: (ctx, opts) =>
        runStylistAgent(ctx, {
          ...opts,
          deps: {
            handleStylingAssistantRequest: async () => ({
              reply: 'Pair your White Linen Shirt and Navy Chinos.',
              recommendedOutfit: {
                title: 'Winter Smart',
                occasion: 'Casual',
                items: snapshot.garments.map((g) => ({ garment: g })),
              },
            }),
            enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
          },
        }),
      runShoppingAgent: async (ctx, opts) => {
        shoppingReceivedMissing = opts.missingItems;
        return runShoppingAgent(ctx, {
          ...opts,
          deps: {
            getUserSpendingAndBudgetSummary: async () => ({
              spending: { currentMonthSpentInr: 500 },
              budget: { activeMonthlyBudgetInr: 4000, remainingMonthlyBudgetInr: 3500 },
            }),
            listPurchaseRecords: async () => [],
            findWardrobeAwareDeals: async (_uid, dealOpts) => ({
              query: dealOpts.query,
              providerStatus: 'live',
              deals: [{ id: 'j1', title: 'Warm Jacket', priceInr: 1999, withinBudget: true }],
              retailerSearchLinks: [],
            }),
          },
        });
      },
    }
  );

  assert.equal(result.executionMode, 'sequential');
  assert.equal(result.degradedAgents.length, 0);
  assert.ok(Array.isArray(shoppingReceivedMissing));
  assert.ok(shoppingReceivedMissing.length > 0);
  assert.equal(result.shoppingRecommendations.deals.length, 1);
});

test('21. Existing successful stylist-only request works with real weather analysis', async () => {
  const snapshot = makeSnapshot('user-1');
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    {
      prompt: 'Suggest an office outfit for today',
      weatherContext: {
        ok: true,
        conditionLabel: 'Clear',
        tempBand: 'mild',
        summaryText: '22°C Clear',
        flags: { isCold: false, isVeryCold: false, isRainy: false, isHot: false, isHumid: false, isWindy: false },
      },
    },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Jammu' }),
      ConversationModel: null,
      runStylistAgent: (ctx, opts) =>
        runStylistAgent(ctx, {
          ...opts,
          deps: {
            handleStylingAssistantRequest: async () => ({
              reply: 'White Linen Shirt with Navy Chinos is ideal for the office.',
              recommendedOutfit: {
                title: 'Office Tailored',
                occasion: 'Office',
                items: snapshot.garments.map((g) => ({ garment: g })),
              },
            }),
            enrichOutfitWithStylistIntelligence: ({ outfit }) => outfit,
          },
        }),
    }
  );

  assert.equal(result.primaryAgent, 'stylist');
  assert.equal(result.degradedAgents.length, 0);
  assert.equal(result.outfit.title, 'Office Tailored');
  assert.ok(result.outfit.weatherGuidance);
});

test('22. Parallel partial failure reports degraded agent accurately while keeping surviving agent', async () => {
  const snapshot = makeSnapshot('user-1');
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Style an office outfit using my unworn wardrobe pieces' },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({}),
      ConversationModel: null,
      runWardrobeAgent: (ctx) => runWardrobeAgent(ctx),
      runStylistAgent: async () => {
        throw new Error('Stylist engine unavailable');
      },
    }
  );

  assert.equal(result.executionMode, 'parallel');
  assert.equal(result.degradedAgents.length, 1);
  assert.equal(result.degradedAgents[0].agent, 'stylist');
  assert.equal(result.wardrobeInsights.totalItems, 2);
});

test('23. Real runStylistAgent + real enrichOutfitWithStylistIntelligence preserves structured outfit, garment images, fabric, accessories, fragrance, and alternatives', async () => {
  const snapshot = {
    userId: 'user-1',
    garments: [
      {
        _id: 'g-shirt',
        userId: 'user-1',
        name: 'White Linen Shirt',
        category: 'Shirt',
        color: 'White',
        fabric: 'Linen',
        imageUrl: 'https://example.com/shirt.jpg',
        seasons: ['Summer', 'All-Season'],
        occasions: ['Casual', 'Office'],
      },
      {
        _id: 'g-trousers',
        userId: 'user-1',
        name: 'Navy Chinos',
        category: 'Trousers',
        color: 'Navy',
        fabric: 'Cotton',
        imageUrl: 'https://example.com/chinos.jpg',
        seasons: ['All-Season'],
        occasions: ['Casual', 'Office'],
      },
    ],
    wearHistory: [],
    savedOutfits: [],
    categoryCounts: { Shirt: 1, Trousers: 1 },
    unwornGarments: [],
    mostWornGarments: [],
  };

  const res = await runStylistAgent({
    userId: 'user-1',
    prompt: 'Suggest an office outfit',
    wardrobeSnapshot: snapshot,
    profileSnapshot: { defaultLocation: 'Jammu' },
    weatherContext: {
      ok: true,
      conditionLabel: 'Clear',
      tempBand: 'mild',
      summaryText: '22°C Clear',
      flags: { isCold: false, isVeryCold: false, isRainy: false, isHot: false, isHumid: false, isWindy: false },
    },
  });

  assert.equal(res.ok, true);
  assert.ok(res.outfit, 'Expected structured outfit to be preserved');
  assert.ok(Array.isArray(res.outfit.items) && res.outfit.items.length >= 2);
  assert.equal(res.outfit.items[0].garment.imageUrl.startsWith('https://'), true);
  assert.ok(res.outfit.fabricGuidance);
  assert.ok(res.outfit.accessoryGuidance);
  assert.ok(res.outfit.fragranceGuidance);
  assert.ok(Array.isArray(res.alternatives));
});

test('24. Coordinator preserves structured outfit, alternatives, weather, intent, and garment refs across sequential handoff', async () => {
  const snapshot = {
    userId: 'user-1',
    garments: [
      {
        _id: 'g-shirt',
        userId: 'user-1',
        name: 'White Linen Shirt',
        category: 'Shirt',
        color: 'White',
        fabric: 'Linen',
        imageUrl: 'https://example.com/shirt.jpg',
        seasons: ['All-Season'],
        occasions: ['Casual', 'Office', 'Wedding'],
      },
      {
        _id: 'g-trousers',
        userId: 'user-1',
        name: 'Navy Chinos',
        category: 'Trousers',
        color: 'Navy',
        fabric: 'Cotton',
        imageUrl: 'https://example.com/chinos.jpg',
        seasons: ['All-Season'],
        occasions: ['Casual', 'Office', 'Wedding'],
      },
    ],
    wearHistory: [],
    savedOutfits: [],
    categoryCounts: { Shirt: 1, Trousers: 1 },
    unwornGarments: [],
    mostWornGarments: [],
  };

  const result = await orchestrateMultiAgentRequest(
    'user-1',
    {
      prompt: 'Suggest an office outfit and buy missing items',
      weatherContext: {
        ok: true,
        conditionLabel: 'Cold',
        tempBand: 'cold',
        summaryText: '11°C Cold',
        flags: { isCold: true, isVeryCold: false, isRainy: false, isHot: false, isHumid: false, isWindy: false },
      },
    },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Jammu' }),
      ConversationModel: null,
      runShoppingAgent: async (ctx, opts) =>
        runShoppingAgent(ctx, {
          ...opts,
          deps: {
            getUserSpendingAndBudgetSummary: async () => ({
              spending: { currentMonthSpentInr: 0 },
              budget: { activeMonthlyBudgetInr: 5000, remainingMonthlyBudgetInr: 5000 },
            }),
            listPurchaseRecords: async () => [],
            findWardrobeAwareDeals: async (_uid, dealOpts) => ({
              query: dealOpts.query,
              providerStatus: 'live',
              deals: [{ id: 'deal-1', title: 'Warm Blazer', priceInr: 2499, withinBudget: true }],
              retailerSearchLinks: [],
            }),
          },
        }),
    }
  );

  assert.equal(result.degradedAgents.length, 0);
  assert.ok(result.outfit);
  assert.ok(result.outfit.items.length >= 2);
  assert.ok(result.outfit.fabricGuidance);
  assert.ok(result.outfit.accessoryGuidance);
  assert.ok(result.outfit.fragranceGuidance);
  assert.ok(result.weather);
  assert.ok(result.intent);
  assert.ok(Array.isArray(result.alternatives));
  assert.equal(result.shoppingRecommendations.deals.length, 1);
});

test('25. Partial Shopping Agent failure preserves structured Stylist outfit, fabric, accessories, and fragrance', async () => {
  const snapshot = makeSnapshot('user-1');
  const result = await orchestrateMultiAgentRequest(
    'user-1',
    { prompt: 'Suggest an office outfit and buy missing items' },
    {
      loadWardrobeSnapshot: async () => snapshot,
      getOrCreateUserProfile: async () => ({ defaultLocation: 'Jammu' }),
      ConversationModel: null,
      runShoppingAgent: async () => {
        throw new Error('Shopping service down');
      },
    }
  );

  assert.equal(result.degradedAgents.length, 1);
  assert.equal(result.degradedAgents[0].agent, 'shopping');
  assert.ok(result.outfit);
  assert.ok(result.outfit.fabricGuidance);
  assert.ok(result.outfit.accessoryGuidance);
  assert.ok(result.outfit.fragranceGuidance);
});

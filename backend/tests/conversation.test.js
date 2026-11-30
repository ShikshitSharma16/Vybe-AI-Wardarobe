import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import StylingConversation, {
  MAX_CONVERSATION_MESSAGES,
} from '../src/models/StylingConversation.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import {
  askStylingAssistant,
  createConversation,
  deleteConversation,
  getConversation,
  sendConversationMessage,
} from '../src/controllers/assistantController.js';
import { normalizeCombinationKey } from '../src/services/personalizationService.js';
import {
  handleConversationalStylingTurn,
  handleStylingAssistantRequest,
} from '../src/services/assistantService.js';

const G_WHITE_SHIRT = '6b0a86c99ae135ee51993433';
const G_NAVY_SHIRT = '6b0a86c99ae135ee51993440';
const G_BLACK_JEANS = '6b0a88e39ae135ee51993435';
const G_BLUE_JEANS = '6b0a893d9ae135ee51993436';
const G_ORANGE_JACKET = '6b0a81819ae135ee51993432';
const G_BLUE_JACKET = '6b0a8a819ae135ee51993437';
const G_TROUSERS = '6b0a8a819ae135ee51993438';
const G_BLAZER = '6b0a8a819ae135ee51993439';

const CONV_WARDROBE = [
  { _id: G_WHITE_SHIRT, name: 'White check Shirt', category: 'Shirt', color: 'White', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G_NAVY_SHIRT, name: 'Navy Dress Shirt', category: 'Shirt', color: 'Navy', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: G_BLACK_JEANS, name: 'Black Jeans', category: 'Jeans', color: 'Black', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G_BLUE_JEANS, name: 'Dark Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: G_TROUSERS, name: 'Grey Tailored Trousers', category: 'Trousers', color: 'Grey', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: G_BLAZER, name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal', season: 'Winter', wearCount: 0 },
  { _id: G_ORANGE_JACKET, name: 'Orange Blue Jacket', category: 'Jacket', color: 'Orange Blue', style: 'Casual', season: 'Winter', wearCount: 0 },
  { _id: G_BLUE_JACKET, name: 'Blue jacket', category: 'Jacket', color: 'Blue', style: 'Sporty', season: 'Winter', wearCount: 0 },
];

const createChainableQuery = (result) => ({
  sort() {
    return this;
  },
  limit(n) {
    if (Array.isArray(result) && typeof n === 'number') {
      return createChainableQuery(result.slice(0, n));
    }
    return this;
  },
  lean() {
    return Promise.resolve(result);
  },
  then(resolve, reject) {
    return Promise.resolve(result).then(resolve, reject);
  },
});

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

const createConversationHarness = ({
  initialFeedback = [],
  wardrobe = CONV_WARDROBE,
} = {}) => {
  const originals = {
    garmentFind: Garment.find,
    feedbackFind: PreferenceFeedback.find,
    profileFindOne: UserProfile.findOne,
    wearFind: WearHistory.find,
    convFindOne: StylingConversation.findOne,
    convFindOneAndDelete: StylingConversation.findOneAndDelete,
    convProtoSave: StylingConversation.prototype.save,
  };

  const convStore = new Map();
  let seq = 1;

  Garment.find = (filter) => {
    const idFilter = filter?._id?.$in;
    if (Array.isArray(idFilter)) {
      const set = new Set(idFilter.map(String));
      return createChainableQuery(wardrobe.filter((g) => set.has(String(g._id))));
    }
    return createChainableQuery(wardrobe);
  };
  PreferenceFeedback.find = () => createChainableQuery(initialFeedback);
  WearHistory.find = () => createChainableQuery([]);
  UserProfile.findOne = async () => ({
    userId: 'user-conv-1',
    personalizationEnabled: true,
    favoriteColors: ['White', 'Navy'],
    dislikedColors: [],
    stylePreferences: ['Casual', 'Formal'],
    preferredOccasions: ['Casual', 'Office'],
    budgetPreference: '2000-5000',
    learnedSignals: {},
    async save() {
      return this;
    },
  });

  StylingConversation.prototype.save = async function mockSave() {
    if (!this._id) {
      this._id = `6b0a77779ae135ee5199000${seq++}`;
    }
    convStore.set(String(this._id), this);
    return this;
  };

  StylingConversation.findOne = (query) => {
    const doc = convStore.get(String(query?._id));
    if (!doc || String(doc.userId) !== String(query?.userId)) {
      return createChainableQuery(null);
    }
    return createChainableQuery(doc);
  };

  StylingConversation.findOneAndDelete = async (query) => {
    const doc = convStore.get(String(query?._id));
    if (!doc || String(doc.userId) !== String(query?.userId)) {
      return null;
    }
    convStore.delete(String(query?._id));
    return doc;
  };

  return {
    convStore,
    restore() {
      Garment.find = originals.garmentFind;
      PreferenceFeedback.find = originals.feedbackFind;
      UserProfile.findOne = originals.profileFindOne;
      WearHistory.find = originals.wearFind;
      StylingConversation.findOne = originals.convFindOne;
      StylingConversation.findOneAndDelete = originals.convFindOneAndDelete;
      StylingConversation.prototype.save = originals.convProtoSave;
    },
  };
};

test('Conversation creation, ownership isolation, invalid ID, and missing ID handling', async () => {
  const harness = createConversationHarness();
  try {
    const createRes = createMockRes();
    await createConversation(
      {
        userId: 'user-conv-1',
        body: { prompt: 'Casual college outfit for today' },
      },
      createRes
    );
    assert.equal(createRes.statusCode, 201);
    assert.equal(createRes.payload.success, true);
    const convId = String(createRes.payload.conversation._id);
    assert.equal(createRes.payload.conversation.userId, 'user-conv-1');
    assert.equal(createRes.payload.conversation.currentOccasion, 'College');
    assert.equal(createRes.payload.conversation.messages.length, 2);

    // Owner can retrieve conversation, hydrated outfit, and diversified alternatives
    const getOwnerRes = createMockRes();
    await getConversation(
      { userId: 'user-conv-1', params: { id: convId } },
      getOwnerRes
    );
    assert.equal(getOwnerRes.statusCode, 200);
    assert.equal(getOwnerRes.payload.conversation.currentOccasion, 'College');
    assert.ok(getOwnerRes.payload.recommendedOutfit);
    assert.ok(Array.isArray(getOwnerRes.payload.alternatives));
    assert.ok(
      getOwnerRes.payload.alternatives.length > 0,
      'getConversation should hydrate distinct alternatives for saved sessions'
    );
    assert.equal(
      getOwnerRes.payload.alternatives.some(
        (alt) =>
          alt.combinationKey ===
          getOwnerRes.payload.recommendedOutfit.combinationKey
      ),
      false
    );

    // Different user cannot access, continue, or delete another user's conversation
    const otherGetRes = createMockRes();
    await getConversation(
      { userId: 'intruder-user', params: { id: convId } },
      otherGetRes
    );
    assert.equal(otherGetRes.statusCode, 404);

    const otherMsgRes = createMockRes();
    await sendConversationMessage(
      {
        userId: 'intruder-user',
        params: { id: convId },
        body: { prompt: 'Avoid black' },
      },
      otherMsgRes
    );
    assert.equal(otherMsgRes.statusCode, 404);

    const otherDelRes = createMockRes();
    await deleteConversation(
      { userId: 'intruder-user', params: { id: convId } },
      otherDelRes
    );
    assert.equal(otherDelRes.statusCode, 404);

    // Invalid and non-existent IDs return clean 400 / 404
    const invalidRes = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: 'not-an-object-id' },
        body: { prompt: 'Make it formal' },
      },
      invalidRes
    );
    assert.equal(invalidRes.statusCode, 400);

    const missingRes = createMockRes();
    await getConversation(
      { userId: 'user-conv-1', params: { id: '6b0a81819ae135ee51999999' } },
      missingRes
    );
    assert.equal(missingRes.statusCode, 404);
  } finally {
    harness.restore();
  }
});

test('Multi-turn follow-ups preserve context, update season/occasion/color/item constraints, and cap history length', async () => {
  const harness = createConversationHarness();
  try {
    // Turn 1: Office event
    const t1 = createMockRes();
    await createConversation(
      {
        userId: 'user-conv-1',
        body: { prompt: 'I need an office outfit' },
      },
      t1
    );
    const convId = String(t1.payload.conversation._id);
    assert.equal(t1.payload.conversation.currentOccasion, 'Office');

    // Turn 2: "Make it suitable for winter." -> preserves Office occasion and updates season to Winter
    const t2 = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Make it suitable for winter.' },
      },
      t2
    );
    assert.equal(t2.statusCode, 200);
    assert.equal(t2.payload.conversation.currentOccasion, 'Office');
    assert.equal(t2.payload.conversation.currentSeason, 'Winter');
    assert.equal(t2.payload.conversation.messages.length, 4);

    // Turn 3: "Avoid black." -> adds black avoidance, never sets preferredColor to black, preserves Office & Winter
    const t3 = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Avoid black.' },
      },
      t3
    );
    assert.equal(t3.payload.conversation.currentOccasion, 'Office');
    assert.equal(t3.payload.conversation.currentSeason, 'Winter');
    assert.deepEqual(t3.payload.conversation.constraints.avoidColors, ['black']);
    assert.equal(
      t3.payload.recommendedOutfit.items.some((i) =>
        i.garment.color.toLowerCase().includes('black')
      ),
      false
    );

    // Turn 4: "Make it more formal." -> shifts occasion to Formal, preserves Winter & avoid black
    const t4 = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Make it more formal.' },
      },
      t4
    );
    assert.equal(t4.payload.conversation.currentOccasion, 'Formal');
    assert.equal(t4.payload.conversation.currentSeason, 'Winter');
    assert.deepEqual(t4.payload.conversation.constraints.avoidColors, ['black']);

    // Turn 5: "Show me something casual instead." -> explicitly switches to Casual, preserves Winter & avoid black
    const t5 = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Show me something casual instead.' },
      },
      t5
    );
    assert.equal(t5.payload.conversation.currentOccasion, 'Casual');
    assert.equal(t5.payload.conversation.currentSeason, 'Winter');
    assert.deepEqual(t5.payload.conversation.constraints.avoidColors, ['black']);

    // Turn 6: "Use my jacket." -> selects an actual owned jacket combination without inventing items
    const t6 = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Use my jacket.' },
      },
      t6
    );
    assert.equal(
      t6.payload.conversation.constraints.requiredCategories.includes('jacket'),
      true
    );
    assert.equal(
      t6.payload.recommendedOutfit.items.some(
        (i) => i.garment.category === 'Jacket'
      ),
      true
    );

    // Bounded message history check: 20 follow-up turns stay capped at MAX_CONVERSATION_MESSAGES (30)
    for (let i = 0; i < 16; i += 1) {
      const loopRes = createMockRes();
      await sendConversationMessage(
        {
          userId: 'user-conv-1',
          params: { id: convId },
          body: { prompt: 'Suggest another option.' },
        },
        loopRes
      );
      assert.equal(loopRes.statusCode, 200);
    }
    const storedConv = harness.convStore.get(convId);
    assert.equal(storedConv.messages.length, MAX_CONVERSATION_MESSAGES);
  } finally {
    harness.restore();
  }
});

test('"Suggest another option" respects rejection memory and skips globally rejected combos', async () => {
  const rejectedComboKey = normalizeCombinationKey([G_WHITE_SHIRT, G_BLUE_JEANS]);
  const harness = createConversationHarness({
    initialFeedback: [
      {
        userId: 'user-conv-1',
        action: 'rejected',
        rating: 2,
        garmentIds: [G_WHITE_SHIRT, G_BLUE_JEANS],
        createdAt: new Date(),
      },
    ],
  });

  try {
    const startRes = createMockRes();
    await createConversation(
      {
        userId: 'user-conv-1',
        body: { prompt: 'Casual college outfit in white or navy avoiding black' },
      },
      startRes
    );
    const convId = String(startRes.payload.conversation._id);
    const firstKey = startRes.payload.conversation.latestRecommendation.combinationKey;
    assert.notEqual(firstKey, rejectedComboKey);

    const nextRes = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Suggest another option.' },
      },
      nextRes
    );
    const secondKey = nextRes.payload.conversation.latestRecommendation.combinationKey;
    assert.notEqual(secondKey, firstKey);
    assert.notEqual(secondKey, rejectedComboKey);
  } finally {
    harness.restore();
  }
});

test('Ambiguous follow-up asks clarification while preserving state, and one-shot /api/assistant/recommend stays compatible', async () => {
  const harness = createConversationHarness();
  try {
    const startRes = createMockRes();
    await createConversation(
      {
        userId: 'user-conv-1',
        body: { prompt: 'Office outfit for winter' },
      },
      startRes
    );
    const convId = String(startRes.payload.conversation._id);

    const ambigRes = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Make it nicer' },
      },
      ambigRes
    );
    assert.equal(ambigRes.statusCode, 200);
    assert.equal(ambigRes.payload.clarificationRequired, true);
    assert.ok(ambigRes.payload.clarificationOptions.length > 0);
    // Preserved previous occasion & season even when clarifying
    assert.equal(ambigRes.payload.conversation.currentOccasion, 'Office');
    assert.equal(ambigRes.payload.conversation.currentSeason, 'Winter');

    // Conflicting follow-up choices ("office or a wedding") also trigger clarification cleanly
    const conflictRes = createMockRes();
    await sendConversationMessage(
      {
        userId: 'user-conv-1',
        params: { id: convId },
        body: { prompt: 'Actually maybe office or wedding?' },
      },
      conflictRes
    );
    assert.equal(conflictRes.statusCode, 200);
    assert.equal(conflictRes.payload.clarificationRequired, true);
    assert.ok(conflictRes.payload.clarificationOptions.includes('Office'));
    assert.ok(conflictRes.payload.clarificationOptions.includes('Wedding'));

    // Legacy one-shot endpoint still works identically without conversationId
    const oneShotRes = createMockRes();
    await askStylingAssistant(
      {
        userId: 'user-conv-1',
        body: { prompt: 'I have a wedding tomorrow.' },
      },
      oneShotRes
    );
    assert.equal(oneShotRes.statusCode, 200);
    assert.equal(oneShotRes.payload.success, true);
    assert.equal(oneShotRes.payload.intent.occasion, 'Wedding');
    assert.ok(oneShotRes.payload.recommendedOutfit);
  } finally {
    harness.restore();
  }
});

const NO_BLAZER_OXFORD_WARDROBE = [
  { _id: '6b0a90019ae135ee51994001', name: 'White Oxford Shirt', category: 'Shirt', color: 'White', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994002', name: 'Navy Dress Shirt', category: 'Shirt', color: 'Navy', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994003', name: 'Grey Tailored Trousers', category: 'Trousers', color: 'Grey', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994004', name: 'Beige Chinos', category: 'Chinos', color: 'Beige', style: 'Smart Casual', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994005', name: 'Black Leather Loafers', category: 'Loafers', color: 'Black', style: 'Formal', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994006', name: 'White Minimalist Tee', category: 'T-shirt', color: 'White', style: 'Casual', season: 'All-Season', wearCount: 0 },
  { _id: '6b0a90019ae135ee51994007', name: 'Dark Blue Jeans', category: 'Jeans', color: 'Blue', style: 'Casual', season: 'All-Season', wearCount: 0 },
];

const TASK2_PROFILE = {
  personalizationEnabled: true,
  favoriteColors: ['White', 'Navy'],
  dislikedColors: [],
  stylePreferences: ['Formal', 'Smart Casual'],
  preferredOccasions: ['Office', 'Casual'],
  budgetPreference: '2000-5000',
  learnedSignals: {},
};

test('Task 2.1-2.5: Explicit unowned requested items become enriched missingItems without duplicates while preserving specific identity', async () => {
  // 1. Explicit unowned blazer -> { slot: 'outerwear', label: 'Blazer' }, enriched, no duplicate outerwear
  const blazerTurn = await handleConversationalStylingTurn({
    userId: 'task2-user',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Style me for office. I need a blazer.',
    profile: TASK2_PROFILE,
  });
  const blazerMissing = blazerTurn.recommendedOutfit.missingItems.filter(
    (m) => m.slot === 'outerwear'
  );
  assert.equal(blazerMissing.length, 1);
  assert.equal(blazerMissing[0].label, 'Blazer');
  assert.ok(blazerMissing[0].buyingTip);
  assert.ok(blazerMissing[0].budgetLabel);
  assert.ok(blazerMissing[0].catalogIntegration);
  assert.ok(
    Array.isArray(blazerMissing[0].catalogIntegration.searchLinks) &&
      blazerMissing[0].catalogIntegration.searchLinks.length > 0
  );
  // Alternatives also include the requested missing blazer enriched for shopping
  assert.ok(blazerTurn.alternatives.length >= 1);
  for (const alt of blazerTurn.alternatives) {
    const altBlazer = (alt.missingItems || []).filter((m) => m.slot === 'outerwear');
    assert.equal(altBlazer.length, 1);
    assert.equal(altBlazer[0].label, 'Blazer');
    assert.ok(altBlazer[0].buyingTip);
    assert.ok(altBlazer[0].catalogIntegration);
  }

  // 2. Explicit unowned oxfords -> Loafers do not satisfy Oxfords, and label stays 'Oxfords'
  const oxfordsTurn = await handleConversationalStylingTurn({
    userId: 'task2-user',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Wear a Formal outfit with oxfords.',
    profile: TASK2_PROFILE,
  });
  const oxfordsMissing = oxfordsTurn.recommendedOutfit.missingItems.filter(
    (m) => m.slot === 'shoes'
  );
  assert.equal(oxfordsMissing.length, 1);
  assert.equal(oxfordsMissing[0].label, 'Oxfords');
  assert.ok(oxfordsMissing[0].buyingTip);

  // 3. Explicit unowned hoodie -> adds actionable top missing item with label 'Hoodie'
  const hoodieTurn = await handleConversationalStylingTurn({
    userId: 'task2-user',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Give me a casual outfit with a hoodie.',
    profile: TASK2_PROFILE,
  });
  const hoodieMissing = hoodieTurn.recommendedOutfit.missingItems.filter(
    (m) => m.label === 'Hoodie'
  );
  assert.equal(hoodieMissing.length, 1);
  assert.equal(hoodieMissing[0].slot, 'top');
  assert.ok(hoodieMissing[0].buyingTip);

  // 4. Color + category specificity ("white shirt with black trousers")
  const navyShirtOnlyWardrobe = NO_BLAZER_OXFORD_WARDROBE.filter(
    (g) => g._id !== '6b0a90019ae135ee51994001'
  );
  const colorSpecificTurn = await handleConversationalStylingTurn({
    userId: 'task2-user',
    garments: navyShirtOnlyWardrobe,
    prompt: 'I want a white shirt with black trousers for office.',
    profile: TASK2_PROFILE,
  });
  const labels = colorSpecificTurn.recommendedOutfit.missingItems.map((m) => m.label);
  assert.ok(labels.includes('White Shirt'));
  assert.ok(labels.includes('Black Trousers'));

  // 5. Owned requested category is NOT synthesized as missing
  const ownedBlazerTurn = await handleConversationalStylingTurn({
    userId: 'task2-user',
    garments: CONV_WARDROBE, // includes Navy Blazer
    prompt: 'Style me for office with a blazer.',
    profile: TASK2_PROFILE,
  });
  assert.equal(
    ownedBlazerTurn.recommendedOutfit.missingItems.some(
      (m) => m.slot === 'outerwear' && /blazer/i.test(m.label)
    ),
    false
  );
});

test('Task 2.6: Pure informational availability queries do not synthesize requested missingItems; outfit-intent checks do', async () => {
  const pureOxInfo = await handleConversationalStylingTurn({
    userId: 'task2-info',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Do I own oxfords?',
    profile: TASK2_PROFILE,
  });
  assert.equal(
    pureOxInfo.recommendedOutfit.missingItems.some((m) => /oxford/i.test(m.label)),
    false
  );
  assert.equal(
    pureOxInfo.nextState.constraints.requiredCategories.includes('oxfords'),
    false
  );
  assert.match(pureOxInfo.reply, /do not currently have oxfords saved/i);

  const pureTieInfo = await handleConversationalStylingTurn({
    userId: 'task2-info',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Do I have a tie?',
    profile: TASK2_PROFILE,
  });
  assert.equal(
    pureTieInfo.recommendedOutfit.missingItems.some((m) => m.label === 'Tie'),
    false
  );
  assert.equal(
    pureTieInfo.nextState.constraints.requiredCategories.includes('tie'),
    false
  );
  assert.match(pureTieInfo.reply, /do not currently have tie saved/i);

  // One-shot /api/assistant/recommend path also merges requested missingItems and enriches alternatives
  const oneShot = await handleStylingAssistantRequest({
    userId: 'task2-info',
    garments: NO_BLAZER_OXFORD_WARDROBE,
    prompt: 'Style me for office. I need a blazer.',
    profile: TASK2_PROFILE,
  });
  assert.ok(
    oneShot.recommendedOutfit.missingItems.some((m) => m.label === 'Blazer' && m.buyingTip)
  );
  assert.ok(
    oneShot.alternatives.every((alt) =>
      (alt.missingItems || []).some((m) => m.label === 'Blazer' && m.buyingTip)
    )
  );
});

test('Task 2.7: Legacy persisted conversations hydrate safely and enrich legacy missingItems', async () => {
  const harness = createConversationHarness({
    wardrobe: NO_BLAZER_OXFORD_WARDROBE,
  });
  try {
    // Simulate a legacy stored conversation missing catalogIntegration / buyingTip / combinationKey
    const legacyConv = new StylingConversation({
      userId: 'user-legacy-1',
      title: 'Office Styling Session',
      currentOccasion: 'Office',
      constraints: {
        requiredCategories: ['blazer'],
      },
      latestRecommendation: {
        title: 'Tailored Office Pair',
        occasion: 'Office',
        score: 84,
        garmentIds: ['6b0a90019ae135ee51994001', '6b0a90019ae135ee51994003'],
        missingItems: [
          {
            slot: 'shoes',
            label: 'Formal Dress Shoes',
            reason: 'Required for complete office polish.',
            priority: 'essential',
          },
        ],
      },
      messages: [
        { role: 'user', text: 'Style me for office with a blazer.' },
        { role: 'assistant', text: 'Pair your shirt and trousers.' },
      ],
    });
    await legacyConv.save();

    const getRes = createMockRes();
    await getConversation(
      { userId: 'user-legacy-1', params: { id: String(legacyConv._id) } },
      getRes
    );
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.payload.success, true);

    const hydratedMissing = getRes.payload.recommendedOutfit.missingItems;
    const labels = hydratedMissing.map((m) => m.label);
    assert.ok(labels.includes('Formal Dress Shoes'));
    assert.ok(labels.includes('Blazer'));
    for (const item of hydratedMissing) {
      assert.ok(item.buyingTip, `Expected buyingTip on ${item.label}`);
      assert.ok(item.catalogIntegration, `Expected catalogIntegration on ${item.label}`);
      assert.ok(
        Array.isArray(item.catalogIntegration.searchLinks) &&
          item.catalogIntegration.searchLinks.length > 0,
        `Expected searchLinks on ${item.label}`
      );
    }

    assert.ok(getRes.payload.alternatives.length >= 1);
    for (const alt of getRes.payload.alternatives) {
      assert.ok((alt.missingItems || []).some((m) => m.label === 'Blazer' && m.buyingTip));
    }
  } finally {
    harness.restore();
  }
});

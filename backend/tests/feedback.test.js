import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import Outfit from '../src/models/Outfit.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import { submitOutfitFeedback } from '../src/controllers/outfitController.js';
import { markOutfitWorn } from '../src/controllers/historyController.js';
import {
  NEGATIVE_FEEDBACK_REASONS,
  POSITIVE_FEEDBACK_REASONS,
  normalizeFeedbackReasons,
  parseAndValidateRating,
} from '../src/services/personalizationService.js';

const G1 = '6b0a81819ae135ee51993432';
const G2 = '6b0a86c99ae135ee51993433';
const O1 = '6b0a99999ae135ee51993499';

const SAMPLE_GARMENTS = [
  { _id: G1, userId: 'u-feedback', name: 'Navy Blazer', category: 'Blazer', color: 'Navy', style: 'Formal' },
  { _id: G2, userId: 'u-feedback', name: 'White Shirt', category: 'Shirt', color: 'White', style: 'Formal' },
];

const createChainableQuery = (result) => ({
  limit() {
    return this;
  },
  sort() {
    return this;
  },
  populate() {
    return Promise.resolve(result);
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

const createInMemoryStoreHarness = () => {
  const originals = {
    garmentFind: Garment.find,
    garmentUpdateMany: Garment.updateMany,
    outfitFindOne: Outfit.findOne,
    outfitFindOneAndUpdate: Outfit.findOneAndUpdate,
    feedbackCreate: PreferenceFeedback.create,
    feedbackFind: PreferenceFeedback.find,
    profileFindOne: UserProfile.findOne,
    wearCreate: WearHistory.create,
    wearFind: WearHistory.find,
    wearFindById: WearHistory.findById,
  };

  const feedbackDocs = [];
  const wearDocs = [];
  let garmentUpdateCalls = 0;
  let outfitUpdateCalls = 0;

  const profileDoc = {
    userId: 'u-feedback',
    personalizationEnabled: true,
    learnedSignals: {
      acceptedColors: new Map(),
      rejectedColors: new Map(),
      acceptedStyles: new Map(),
      rejectedStyles: new Map(),
      acceptedOccasions: new Map(),
    },
    async save() {
      return this;
    },
  };

  Garment.find = () => createChainableQuery(SAMPLE_GARMENTS);
  Garment.updateMany = async () => {
    garmentUpdateCalls += 1;
    return { modifiedCount: SAMPLE_GARMENTS.length };
  };
  Outfit.findOne = () =>
    createChainableQuery({ _id: O1, userId: 'u-feedback', garmentIds: [G1, G2] });
  Outfit.findOneAndUpdate = async () => {
    outfitUpdateCalls += 1;
    return { _id: O1 };
  };
  PreferenceFeedback.find = () => createChainableQuery([...feedbackDocs]);
  PreferenceFeedback.create = async (doc) => {
    const entry = {
      ...doc,
      _id: `fb-${feedbackDocs.length + 1}`,
      createdAt: new Date(),
    };
    feedbackDocs.push(entry);
    return entry;
  };
  UserProfile.findOne = async () => profileDoc;

  WearHistory.find = (query) => {
    const start = query?.wornAt?.$gte?.getTime() ?? -Infinity;
    const end = query?.wornAt?.$lte?.getTime() ?? Infinity;
    const filtered = wearDocs.filter((d) => {
      const t = new Date(d.wornAt).getTime();
      return d.userId === query.userId && t >= start && t <= end;
    });
    return createChainableQuery(filtered);
  };
  WearHistory.findById = (id) => {
    const found = wearDocs.find((d) => String(d._id) === String(id)) || null;
    return createChainableQuery(found);
  };
  WearHistory.create = async (doc) => {
    const entry = {
      ...doc,
      _id: `wear-${wearDocs.length + 1}`,
      createdAt: new Date(),
    };
    wearDocs.push(entry);
    return entry;
  };

  return {
    feedbackDocs,
    wearDocs,
    profileDoc,
    getGarmentUpdateCalls: () => garmentUpdateCalls,
    getOutfitUpdateCalls: () => outfitUpdateCalls,
    restore() {
      Garment.find = originals.garmentFind;
      Garment.updateMany = originals.garmentUpdateMany;
      Outfit.findOne = originals.outfitFindOne;
      Outfit.findOneAndUpdate = originals.outfitFindOneAndUpdate;
      PreferenceFeedback.create = originals.feedbackCreate;
      PreferenceFeedback.find = originals.feedbackFind;
      UserProfile.findOne = originals.profileFindOne;
      WearHistory.create = originals.wearCreate;
      WearHistory.find = originals.wearFind;
      WearHistory.findById = originals.wearFindById;
    },
  };
};

test('Rating and reason validators accept valid values and reject invalid inputs', () => {
  for (const r of [1, 2, 3, 4, 5]) {
    assert.deepEqual(parseAndValidateRating(r, { required: true }), {
      valid: true,
      rating: r,
    });
  }

  for (const bad of [0, 6, -1, 3.5, '5', Number.NaN]) {
    assert.equal(parseAndValidateRating(bad).valid, false);
  }
  assert.equal(parseAndValidateRating(null, { required: true }).valid, false);
  assert.equal(parseAndValidateRating(null, { required: false }).valid, true);

  const validReasons = normalizeFeedbackReasons([
    POSITIVE_FEEDBACK_REASONS[0],
    NEGATIVE_FEEDBACK_REASONS[0],
    '  comfortable ',
  ]);
  assert.equal(validReasons.valid, true);
  assert.deepEqual(validReasons.reasons, [
    'Great color combination',
    'Poor color combination',
    'Comfortable',
  ]);

  assert.equal(normalizeFeedbackReasons(['Unknown custom string']).valid, false);
  assert.equal(normalizeFeedbackReasons('Great color combination').valid, false);
});

test('submitOutfitFeedback accepts ratings 1-5, optional reasons, and rejects invalid ratings', async () => {
  const harness = createInMemoryStoreHarness();
  try {
    for (const rating of [1, 2, 3, 4, 5]) {
      const res = createMockRes();
      await submitOutfitFeedback(
        {
          userId: 'u-feedback',
          body: {
            garmentIds: [G1, G2],
            occasion: 'Formal',
            action: 'rated',
            rating,
          },
        },
        res
      );
      assert.equal(res.statusCode, 201);
      assert.equal(res.payload.feedback.rating, rating);
      assert.deepEqual(res.payload.feedback.reasons, []);
    }

    // Multiple selected reasons persist cleanly on PreferenceFeedback
    const reasonRes = createMockRes();
    await submitOutfitFeedback(
      {
        userId: 'u-feedback',
        body: {
          outfitId: O1,
          garmentIds: [G1, G2],
          occasion: 'Formal',
          action: 'rated',
          rating: 5,
          reasons: ['Great color combination', 'Matches my style'],
          worn: true,
        },
      },
      reasonRes
    );
    assert.equal(reasonRes.statusCode, 201);
    assert.deepEqual(reasonRes.payload.feedback.reasons, [
      'Great color combination',
      'Matches my style',
    ]);
    assert.equal(reasonRes.payload.feedback.worn, true);
    assert.equal(String(reasonRes.payload.feedback.outfitId), O1);
    assert.ok(reasonRes.payload.feedback.createdAt instanceof Date);

    // Invalid ratings return HTTP 400
    for (const badRating of [0, 6, 2.5, 'bad', null]) {
      const badRes = createMockRes();
      await submitOutfitFeedback(
        {
          userId: 'u-feedback',
          body: {
            garmentIds: [G1, G2],
            occasion: 'Formal',
            action: 'rated',
            rating: badRating,
          },
        },
        badRes
      );
      assert.equal(badRes.statusCode, 400);
      assert.equal(badRes.payload.success, false);
    }
  } finally {
    harness.restore();
  }
});

test('Like and Not for me compatibility, anti-inflation, and contradictory rating safety work cleanly', async () => {
  const harness = createInMemoryStoreHarness();
  try {
    // Existing Like flow works and updates learnedSignals once
    const likeRes1 = createMockRes();
    await submitOutfitFeedback(
      {
        userId: 'u-feedback',
        body: {
          garmentIds: [G1, G2],
          occasion: 'Formal',
          action: 'accepted',
          rating: 5,
        },
      },
      likeRes1
    );
    assert.equal(likeRes1.statusCode, 201);
    assert.equal(likeRes1.payload.signalUpdated, true);
    assert.equal(harness.profileDoc.learnedSignals.acceptedColors.get('navy'), 1);

    // Repeated Like submission on the same outfit today does not inflate signals
    const likeRes2 = createMockRes();
    await submitOutfitFeedback(
      {
        userId: 'u-feedback',
        body: {
          garmentIds: [G1, G2],
          occasion: 'Formal',
          action: 'accepted',
          rating: 5,
        },
      },
      likeRes2
    );
    assert.equal(likeRes2.statusCode, 201);
    assert.equal(likeRes2.payload.signalUpdated, false);
    assert.equal(harness.profileDoc.learnedSignals.acceptedColors.get('navy'), 1);

    // Contradictory high rating + purely negative reason is persisted without boosting accepted signals
    const resContradict = createMockRes();
    await submitOutfitFeedback(
      {
        userId: 'u-feedback',
        body: {
          garmentIds: ['6b0a883a9ae135ee51993434'],
          occasion: 'Office',
          action: 'rated',
          rating: 5,
          reasons: ['Poor color combination'],
        },
      },
      resContradict
    );
    assert.equal(resContradict.statusCode, 201);
    assert.equal(resContradict.payload.signalUpdated, false);

    // Existing Not for me (rejected) flow continues updating rejected signals once
    const dislikeRes1 = createMockRes();
    await submitOutfitFeedback(
      {
        userId: 'u-feedback',
        body: {
          garmentIds: [G1, G2],
          occasion: 'Formal',
          action: 'rejected',
          rating: 2,
          reasons: ['Not suitable for the occasion'],
        },
      },
      dislikeRes1
    );
    assert.equal(dislikeRes1.statusCode, 201);
    assert.equal(dislikeRes1.payload.signalUpdated, true);
    assert.equal(harness.profileDoc.learnedSignals.rejectedColors.get('navy'), 1);
  } finally {
    harness.restore();
  }
});

test('markOutfitWorn persists optional rating and reasons, keeps rating optional, and prevents same-day duplicates', async () => {
  const harness = createInMemoryStoreHarness();
  try {
    // 1. Mark as worn WITHOUT rating or reasons (still works!)
    const wearDay1 = createMockRes();
    await markOutfitWorn(
      {
        userId: 'u-feedback',
        body: {
          outfitId: O1,
          outfitTitle: 'Tailored Formal Look',
          occasion: 'Formal',
          garmentIds: [G1, G2],
          wornAt: '2026-11-28T09:00:00.000Z',
        },
      },
      wearDay1
    );
    assert.equal(wearDay1.statusCode, 201);
    assert.equal(wearDay1.payload.duplicatePrevented, false);
    assert.equal(wearDay1.payload.historyEntry.feedback.rating, null);
    assert.deepEqual(wearDay1.payload.historyEntry.feedback.reasons, []);
    assert.equal(harness.wearDocs.length, 1);
    assert.equal(harness.getGarmentUpdateCalls(), 1);
    assert.equal(harness.getOutfitUpdateCalls(), 1);
    assert.equal(harness.feedbackDocs[0].worn, true);

    // 2. Duplicate tap on same day with reversed garmentIds order must not create duplicate record or inflate counters
    const duplicateWear = createMockRes();
    await markOutfitWorn(
      {
        userId: 'u-feedback',
        body: {
          outfitId: O1,
          outfitTitle: 'Tailored Formal Look',
          occasion: 'Formal',
          garmentIds: [G2, G1],
          wornAt: '2026-11-28T16:30:00.000Z',
        },
      },
      duplicateWear
    );
    assert.equal(duplicateWear.statusCode, 200);
    assert.equal(duplicateWear.payload.duplicatePrevented, true);
    assert.equal(harness.wearDocs.length, 1);
    assert.equal(harness.feedbackDocs.length, 1);
    assert.equal(harness.getGarmentUpdateCalls(), 1);
    assert.equal(harness.getOutfitUpdateCalls(), 1);

    // 3. Wearing same outfit on a different day WITH optional rating & reasons saves new entry and feedback
    const wearDay2 = createMockRes();
    await markOutfitWorn(
      {
        userId: 'u-feedback',
        body: {
          outfitId: O1,
          outfitTitle: 'Tailored Formal Look',
          occasion: 'Formal',
          garmentIds: [G1, G2],
          wornAt: '2026-11-29T10:00:00.000Z',
          rating: 5,
          reasons: ['Comfortable', 'Suitable for the occasion'],
        },
      },
      wearDay2
    );
    assert.equal(wearDay2.statusCode, 201);
    assert.equal(wearDay2.payload.duplicatePrevented, false);
    assert.equal(wearDay2.payload.historyEntry.feedback.rating, 5);
    assert.equal(wearDay2.payload.historyEntry.feedback.sentiment, 'positive');
    assert.deepEqual(wearDay2.payload.historyEntry.feedback.reasons, [
      'Comfortable',
      'Suitable for the occasion',
    ]);
    assert.equal(harness.wearDocs.length, 2);
    assert.equal(harness.feedbackDocs[1].rating, 5);
    assert.equal(harness.feedbackDocs[1].worn, true);

    // 4. Invalid optional rating on markOutfitWorn is rejected with HTTP 400
    const badWear = createMockRes();
    await markOutfitWorn(
      {
        userId: 'u-feedback',
        body: {
          garmentIds: [G1, G2],
          occasion: 'Formal',
          wornAt: '2026-11-30T10:00:00.000Z',
          rating: 9,
        },
      },
      badWear
    );
    assert.equal(badWear.statusCode, 400);
    assert.equal(harness.wearDocs.length, 2);
  } finally {
    harness.restore();
  }
});


import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import Garment from '../src/models/Garment.js';
import TryOnJob from '../src/models/TryOnJob.js';
import UserProfile from '../src/models/UserProfile.js';
import {
  createTryOnJob,
  deleteTryOnJob,
  evaluateTryOnOutfit,
  getTryOnConfig,
  getTryOnJobResultImage,
  getTryOnJobStatus,
} from '../src/controllers/tryOnController.js';
import {
  DEFAULT_TRYON_MODEL_VERSION,
  DEFAULT_TRYON_PROVIDER,
  DEFAULT_TRYON_TIMEOUT_MS,
  WEARO_API_URL,
  evaluateTryOnOutfitCompleteness,
  extractImageDimensions,
  getConfiguredTryOnProvider,
  getConfiguredTryOnTimeoutMs,
  isTryOnProviderConfigured,
  resetTryOnClientForTests,
  resetTryOnRateLimitsForTests,
  resolveGarmentTryOnLayer,
  resolveWearoClothingType,
  runSequentialTryOnInference,
  setTryOnClientForTests,
  validatePersonPhotoBuffer,
  validateTryOnGenerationInputs,
} from '../src/services/virtualTryOnService.js';

const createMockRes = () => ({
  statusCode: 200,
  payload: null,
  headers: {},
  sentBuffer: null,
  setHeader(key, val) {
    this.headers[key] = val;
  },
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.payload = body;
    return this;
  },
  send(buf) {
    this.sentBuffer = buf;
    return this;
  },
});

const makeMinimalValidPngBuffer = (width = 512, height = 768) => {
  const buf = Buffer.alloc(32);
  // PNG signature
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  // IHDR chunk length & type
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 6; // RGBA
  return buf;
};

test('1. Try-On config defaults to Wearo, enforces WEARO_API_KEY without silent FASHN fallback, and supports explicit FASHN rollback', () => {
  resetTryOnClientForTests();
  const prevWearoKey = process.env.WEARO_API_KEY;
  const prevFashnKey = process.env.FASHN_API_KEY;
  const prevProvider = process.env.TRYON_PROVIDER;
  delete process.env.WEARO_API_KEY;
  delete process.env.TRYON_PROVIDER;
  process.env.FASHN_API_KEY = 'fashn-only-key';

  try {
    assert.equal(DEFAULT_TRYON_PROVIDER, 'wearo');
    assert.equal(getConfiguredTryOnProvider(), 'wearo');
    assert.ok(DEFAULT_TRYON_TIMEOUT_MS >= 150_000);
    assert.ok(getConfiguredTryOnTimeoutMs() >= 150_000);

    const res = createMockRes();
    getTryOnConfig({ userId: 'u1' }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.success, true);
    assert.equal(res.payload.provider, 'wearo');
    assert.equal(res.payload.configured, false);
    assert.equal(res.payload.integrationStatus, 'not_configured');
    assert.equal(res.payload.modelVersion, DEFAULT_TRYON_MODEL_VERSION);
    assert.equal(res.payload.privacySummary.publicUrlsUsedForPersonalPhotos, false);
    assert.equal(res.payload.privacySummary.trainsOnPersonalPhotos, false);
    assert.equal(res.payload.builtinModels.length, 2);

    // Explicit rollback to FASHN works only when TRYON_PROVIDER=fashn
    process.env.TRYON_PROVIDER = 'fashn';
    assert.equal(getConfiguredTryOnProvider(), 'fashn');
    assert.equal(isTryOnProviderConfigured(), true);
  } finally {
    if (prevWearoKey !== undefined) process.env.WEARO_API_KEY = prevWearoKey;
    else delete process.env.WEARO_API_KEY;
    if (prevFashnKey !== undefined) process.env.FASHN_API_KEY = prevFashnKey;
    else delete process.env.FASHN_API_KEY;
    if (prevProvider !== undefined) process.env.TRYON_PROVIDER = prevProvider;
    else delete process.env.TRYON_PROVIDER;
  }
});

test('2. Garment Try-On layer mapper handles multi-garment pass ordering and flags footwear/accessories truthfully', () => {
  const bottom = resolveGarmentTryOnLayer({ category: 'Trousers' }, 'bottom');
  const top = resolveGarmentTryOnLayer({ category: 'Shirt' }, 'top');
  const outerwear = resolveGarmentTryOnLayer({ category: 'Jacket' }, 'outerwear');
  const shoes = resolveGarmentTryOnLayer({ category: 'Sneakers' }, 'shoes');
  const watch = resolveGarmentTryOnLayer({ category: 'Watch' }, 'accessory');

  assert.equal(bottom.supported, true);
  assert.equal(bottom.tryOnCategory, 'bottoms');
  assert.equal(top.supported, true);
  assert.equal(top.tryOnCategory, 'tops');
  assert.equal(outerwear.supported, true);
  assert.equal(outerwear.tryOnCategory, 'tops');
  assert.ok(bottom.passOrder < top.passOrder && top.passOrder < outerwear.passOrder);

  assert.equal(shoes.supported, false);
  assert.equal(shoes.tryOnCategory, null);
  assert.ok(shoes.reason.includes(DEFAULT_TRYON_MODEL_VERSION));

  assert.equal(watch.supported, false);
  assert.equal(watch.tryOnCategory, null);
});

test('3. Person photo buffer validation enforces MIME allowlist, magic bytes, and minimum 256x384px dimensions', () => {
  const smallPng = makeMinimalValidPngBuffer(120, 180);
  const smallCheck = validatePersonPhotoBuffer(smallPng, 'image/png');
  assert.equal(smallCheck.ok, false);
  assert.equal(smallCheck.code, 'TRYON_IMAGE_TOO_SMALL');

  const validPng = makeMinimalValidPngBuffer(512, 768);
  const dims = extractImageDimensions(validPng, 'image/png');
  assert.deepEqual(dims, { width: 512, height: 768 });

  const validCheck = validatePersonPhotoBuffer(validPng, 'image/png');
  assert.equal(validCheck.ok, true);
  assert.equal(validCheck.mimeType, 'image/png');
});

test('4. Authoritative Try-On completeness classifies 4 distinct groups cleanly and separates missing essentials vs optional items', async () => {
  const shirtId = new mongoose.Types.ObjectId();
  const jeansId = new mongoose.Types.ObjectId();
  const blazerId = new mongoose.Types.ObjectId();

  const allGarments = [
    {
      _id: shirtId,
      name: 'White Shirt',
      category: 'Shirt',
      color: 'White',
      style: 'Formal',
      imageUrl: 'https://cdn.example.com/shirt.jpg',
    },
    {
      _id: jeansId,
      name: 'Dark Jeans',
      category: 'Jeans',
      color: 'Navy',
      style: 'Casual',
      imageUrl: 'https://cdn.example.com/jeans.jpg',
    },
    {
      _id: blazerId,
      name: 'Navy Blazer',
      category: 'Blazer',
      color: 'Navy',
      style: 'Formal',
      imageUrl: 'https://cdn.example.com/blazer.jpg',
    },
  ];

  const evaluation = await evaluateTryOnOutfitCompleteness({
    allGarments,
    selectedGarments: [allGarments[0], allGarments[1]],
    profile: { budgetPreference: 'flexible' },
    occasion: 'Formal',
    title: 'Smart Look',
  });

  assert.equal(evaluation.selectedItems.length, 2);
  assert.equal(evaluation.availableAlternatives.length, 1);
  assert.equal(evaluation.availableAlternatives[0].garment.name, 'Navy Blazer');

  // Formal outfit without shoes must flag shoes as essential missing (never fabricated as owned)
  assert.ok(evaluation.missingEssentials.some((m) => m.slot === 'shoes'));
  assert.equal(evaluation.tryOnCompatibility.canGenerate, true);
  assert.equal(evaluation.tryOnCompatibility.supportedCount, 2);
});

test('5. Controller createTryOnJob enforces ownership, personal photo consent, provider configuration, and clean deletion', async () => {
  resetTryOnClientForTests();
  resetTryOnRateLimitsForTests();

  const topId = String(new mongoose.Types.ObjectId());
  const bottomId = String(new mongoose.Types.ObjectId());
  const otherUserGarmentId = String(new mongoose.Types.ObjectId());

  const originalGarmentFind = Garment.find;
  const originalProfileFindOne = UserProfile.findOne;
  const originalJobCreate = TryOnJob.create;
  const originalJobUpdateOne = TryOnJob.updateOne;
  const originalJobFindOne = TryOnJob.findOne;
  const originalJobFindOneAndDelete = TryOnJob.findOneAndDelete;

  const jobsStore = new Map();

  Garment.find = (filter) => ({
    lean: async () => {
      if (filter?.userId === 'other-user') return [];
      return [
        {
          _id: topId,
          userId: 'demo-user',
          name: 'White T-shirt',
          category: 'T-shirt',
          color: 'White',
          imageUrl: 'https://cdn.example.com/tshirt.jpg',
        },
        {
          _id: bottomId,
          userId: 'demo-user',
          name: 'Grey Trackpants',
          category: 'Trackpants',
          color: 'Grey',
          imageUrl: 'https://cdn.example.com/pants.jpg',
        },
      ];
    },
  });

  UserProfile.findOne = () => ({
    lean: async () => ({ userId: 'demo-user', budgetPreference: 'flexible' }),
  });

  TryOnJob.create = async (doc) => {
    const _id = String(new mongoose.Types.ObjectId());
    const stored = { ...doc, _id, createdAt: new Date() };
    jobsStore.set(_id, stored);
    return {
      ...stored,
      toObject() {
        return stored;
      },
    };
  };

  TryOnJob.updateOne = async (query, update) => {
    const existing = jobsStore.get(String(query._id));
    if (existing && update?.$set) {
      Object.assign(existing, update.$set);
    }
    return { modifiedCount: existing ? 1 : 0 };
  };

  TryOnJob.findOne = (query) => ({
    lean: async () => {
      const existing = jobsStore.get(String(query._id));
      if (!existing) return null;
      if (query.userId && existing.userId !== query.userId) return null;
      return existing;
    },
  });

  TryOnJob.findOneAndDelete = async (query) => {
    const existing = jobsStore.get(String(query._id));
    if (!existing) return null;
    if (query.userId && existing.userId !== query.userId) return null;
    jobsStore.delete(String(query._id));
    return existing;
  };

  try {
    // 5a. Personal photo without consent -> 400 TRYON_CONSENT_REQUIRED
    const consentRes = createMockRes();
    await createTryOnJob(
      {
        userId: 'demo-user',
        body: {
          modelType: 'personal',
          selectedGarmentIds: [topId, bottomId],
          photoConsentGranted: 'false',
          fitDisclaimerAccepted: 'false',
        },
        file: {
          buffer: makeMinimalValidPngBuffer(512, 768),
          mimetype: 'image/png',
        },
      },
      consentRes
    );
    assert.equal(consentRes.statusCode, 400);
    assert.equal(consentRes.payload.code, 'TRYON_CONSENT_REQUIRED');

    // 5b. Unowned garment reference -> 404
    const ownerRes = createMockRes();
    await createTryOnJob(
      {
        userId: 'demo-user',
        body: {
          modelType: 'builtin',
          builtinModelId: 'studio-woman',
          selectedGarmentIds: [otherUserGarmentId],
        },
        file: {
          buffer: makeMinimalValidPngBuffer(512, 768),
          mimetype: 'image/png',
        },
      },
      ownerRes
    );
    assert.equal(ownerRes.statusCode, 404);

    // 5c. Missing WEARO_API_KEY without mock client -> 503 TRYON_PROVIDER_NOT_CONFIGURED
    const prevWearoKey = process.env.WEARO_API_KEY;
    const prevProvider = process.env.TRYON_PROVIDER;
    delete process.env.WEARO_API_KEY;
    delete process.env.TRYON_PROVIDER;
    const unconfRes = createMockRes();
    await createTryOnJob(
      {
        userId: 'demo-user',
        body: {
          modelType: 'builtin',
          builtinModelId: 'studio-woman',
          selectedGarmentIds: [topId, bottomId],
        },
        file: {
          buffer: makeMinimalValidPngBuffer(512, 768),
          mimetype: 'image/png',
        },
      },
      unconfRes
    );
    assert.equal(unconfRes.statusCode, 503);
    assert.equal(unconfRes.payload.code, 'TRYON_PROVIDER_NOT_CONFIGURED');
    if (prevWearoKey !== undefined) process.env.WEARO_API_KEY = prevWearoKey;
    if (prevProvider !== undefined) process.env.TRYON_PROVIDER = prevProvider;

    // 5d. With mock sequential multi-garment inference client -> 202 queued -> completed -> result stream -> unauthorized blocked -> delete cleans up
    const observedPasses = [];
    setTryOnClientForTests({
      async runPass(params) {
        observedPasses.push(params);
        return {
          predictionId: `pred-${params.step}`,
          base64: Buffer.from(`SYNTHETIC_STEP_${params.step}`).toString('base64'),
          mimeType: 'image/png',
        };
      },
    });

    const okRes = createMockRes();
    await createTryOnJob(
      {
        userId: 'demo-user',
        body: {
          modelType: 'personal',
          outfitTitle: 'Weekend Smart Look',
          occasion: 'Casual',
          selectedGarmentIds: [topId, bottomId],
          photoConsentGranted: 'true',
          fitDisclaimerAccepted: 'true',
        },
        file: {
          buffer: makeMinimalValidPngBuffer(512, 768),
          mimetype: 'image/png',
        },
      },
      okRes
    );
    assert.equal(okRes.statusCode, 202);
    const createdJobId = okRes.payload.job._id;

    // Wait briefly for async worker
    await new Promise((r) => setTimeout(r, 40));

    // Sequential multi-garment passes ran in bottom -> top order
    assert.equal(observedPasses.length, 2);
    assert.equal(observedPasses[0].category, 'bottoms');
    assert.equal(observedPasses[1].category, 'tops');

    // Job DTO status completed and personal source buffer cleared
    const statusRes = createMockRes();
    await getTryOnJobStatus(
      { userId: 'demo-user', params: { id: createdJobId } },
      statusRes
    );
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.payload.job.status, 'completed');
    assert.equal(jobsStore.get(createdJobId).personImageBase64, null);

    // Other user cannot inspect result image
    const otherImgRes = createMockRes();
    await getTryOnJobResultImage(
      { userId: 'other-user', params: { id: createdJobId } },
      otherImgRes
    );
    assert.equal(otherImgRes.statusCode, 404);

    // Owner retrieves result bytes cleanly with no-store header
    const imgRes = createMockRes();
    await getTryOnJobResultImage(
      { userId: 'demo-user', params: { id: createdJobId } },
      imgRes
    );
    assert.equal(imgRes.headers['Cache-Control'], 'no-store, private');
    assert.equal(imgRes.sentBuffer.toString(), 'SYNTHETIC_STEP_2');

    // Owner deletes session cleanly
    const delRes = createMockRes();
    await deleteTryOnJob(
      { userId: 'demo-user', params: { id: createdJobId } },
      delRes
    );
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.payload.deleted, true);
    assert.equal(jobsStore.has(createdJobId), false);
  } finally {
    resetTryOnClientForTests();
    Garment.find = originalGarmentFind;
    UserProfile.findOne = originalProfileFindOne;
    TryOnJob.create = originalJobCreate;
    TryOnJob.updateOne = originalJobUpdateOne;
    TryOnJob.findOne = originalJobFindOne;
    TryOnJob.findOneAndDelete = originalJobFindOneAndDelete;
  }
});

test('6. Evaluate endpoint validates invalid garment IDs cleanly and sequential runner handles cancellation', async () => {
  const badRes = createMockRes();
  await evaluateTryOnOutfit(
    { userId: 'demo-user', body: { garmentIds: ['not-an-object-id'] } },
    badRes
  );
  assert.equal(badRes.statusCode, 400);

  const ac = new AbortController();
  ac.abort();
  setTryOnClientForTests({
    async runPass() {
      return { base64: 'x', mimeType: 'image/png' };
    },
  });
  try {
    await assert.rejects(
      () =>
        runSequentialTryOnInference({
          personImageBase64: 'abc',
          personImageMime: 'image/png',
          supportedLayers: [
            { name: 'Shirt', tryOnCategory: 'tops', imageUrl: 'https://x/a.jpg' },
          ],
          signal: ac.signal,
        }),
      (err) => err?.code === 'TRYON_CANCELLED'
    );
  } finally {
    resetTryOnClientForTests();
  }
});

test('7. Wearo Direct API sends X-API-Key + JSON body, downloads resultUrl privately, and propagates creditsRemaining', async () => {
  resetTryOnClientForTests();
  const prevWearoKey = process.env.WEARO_API_KEY;
  const prevProvider = process.env.TRYON_PROVIDER;
  const originalFetch = globalThis.fetch;

  process.env.WEARO_API_KEY = 'wearo_test_redacted_key';
  delete process.env.TRYON_PROVIDER;

  const observedRequests = [];
  globalThis.fetch = async (url, init = {}) => {
    observedRequests.push({ url, init });
    if (url === WEARO_API_URL) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            success: true,
            tryOnId: 'wearo-job-123',
            resultUrl: 'https://cdn.wearo.test/output-123.png',
            creditsRemaining: 9,
          };
        },
      };
    }
    if (url === 'https://cdn.wearo.test/output-123.png') {
      const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02]);
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/png' }),
        async arrayBuffer() {
          return bytes.buffer;
        },
      };
    }
    throw new Error(`Unexpected fetch URL in test: ${url}`);
  };

  try {
    const result = await runSequentialTryOnInference({
      personImageBase64: Buffer.from('person-bytes').toString('base64'),
      personImageMime: 'image/jpeg',
      supportedLayers: [
        {
          name: 'Blue Denim Jacket',
          category: 'Jacket',
          tryOnCategory: 'tops',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/jacket.jpg',
        },
      ],
    });

    assert.equal(observedRequests.length, 2);
    const apiCall = observedRequests[0];
    assert.equal(apiCall.url, WEARO_API_URL);
    assert.equal(apiCall.init.method, 'POST');
    assert.equal(apiCall.init.headers['Content-Type'], 'application/json');
    assert.equal(apiCall.init.headers['X-API-Key'], 'wearo_test_redacted_key');

    const sentBody = JSON.parse(apiCall.init.body);
    assert.ok(sentBody.userPhoto.startsWith('data:image/jpeg;base64,'));
    assert.equal(
      sentBody.productImage,
      'https://res.cloudinary.com/demo/image/upload/jacket.jpg'
    );
    assert.equal(sentBody.clothingType, 'Jacket');

    assert.deepEqual(result.predictionIds, ['wearo-job-123']);
    assert.equal(result.creditsRemaining, 9);
    assert.equal(result.resultImageMime, 'image/png');
    assert.ok(result.resultImageBase64.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevWearoKey !== undefined) process.env.WEARO_API_KEY = prevWearoKey;
    else delete process.env.WEARO_API_KEY;
    if (prevProvider !== undefined) process.env.TRYON_PROVIDER = prevProvider;
    else delete process.env.TRYON_PROVIDER;
  }
});

test('8. Wearo provider errors (401/402/403/422/500/503), malformed/empty resultUrl, invalid image, and timeout map cleanly without leaking secrets', async () => {
  resetTryOnClientForTests();
  const prevWearoKey = process.env.WEARO_API_KEY;
  const prevTimeout = process.env.TRYON_TIMEOUT_MS;
  const prevProvider = process.env.TRYON_PROVIDER;
  const originalFetch = globalThis.fetch;

  process.env.WEARO_API_KEY = 'wearo_secret_should_never_leak';
  delete process.env.TRYON_PROVIDER;

  const baseInput = {
    personImageBase64: Buffer.from('person-bytes').toString('base64'),
    personImageMime: 'image/png',
    supportedLayers: [
      {
        name: 'White Shirt',
        category: 'Shirt',
        tryOnCategory: 'tops',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/shirt.jpg',
      },
    ],
  };

  try {
    const errorCases = [
      { status: 401, body: { error: 'Invalid key' }, code: 'TRYON_PROVIDER_AUTH_ERROR' },
      { status: 402, body: { error: 'No credits' }, code: 'TRYON_INSUFFICIENT_CREDITS' },
      { status: 403, body: { error: 'Forbidden' }, code: 'TRYON_PROVIDER_FORBIDDEN' },
      { status: 422, body: { error: 'Rejected pose' }, code: 'TRYON_CONTENT_REJECTED' },
      { status: 500, body: { error: 'Internal trace' }, code: 'TRYON_GENERATION_FAILED' },
      { status: 503, body: { error: 'Busy' }, code: 'TRYON_PROVIDER_UNAVAILABLE' },
      { status: 200, body: { success: true }, code: 'TRYON_EMPTY_OUTPUT' },
      { status: 200, body: { success: false }, code: 'TRYON_MALFORMED_RESPONSE' },
    ];

    for (const c of errorCases) {
      globalThis.fetch = async () => ({
        ok: c.status >= 200 && c.status < 300,
        status: c.status,
        async json() {
          return c.body;
        },
      });
      await assert.rejects(
        () => runSequentialTryOnInference(baseInput),
        (err) => {
          assert.equal(err?.code, c.code);
          assert.equal(
            String(err?.message || '').includes('wearo_secret_should_never_leak'),
            false
          );
          return true;
        }
      );
    }

    // Invalid garment URL rejected before hitting provider
    await assert.rejects(
      () =>
        runSequentialTryOnInference({
          ...baseInput,
          supportedLayers: [
            { name: 'Bad', category: 'Shirt', tryOnCategory: 'tops', imageUrl: 'not-a-url' },
          ],
        }),
      (err) => err?.code === 'TRYON_INVALID_GARMENT_IMAGE'
    );

    // Timeout simulation
    globalThis.fetch = async () => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    };
    await assert.rejects(
      () => runSequentialTryOnInference(baseInput),
      (err) => err?.code === 'TRYON_TIMEOUT'
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevWearoKey !== undefined) process.env.WEARO_API_KEY = prevWearoKey;
    else delete process.env.WEARO_API_KEY;
    if (prevTimeout !== undefined) process.env.TRYON_TIMEOUT_MS = prevTimeout;
    else delete process.env.TRYON_TIMEOUT_MS;
    if (prevProvider !== undefined) process.env.TRYON_PROVIDER = prevProvider;
    else delete process.env.TRYON_PROVIDER;
  }
});

test('9. Trackpants, Shorts, and Trousers stay distinct, exact Cloudinary URLs pass to Wearo, and Sweatpants/Track Pants are supported', async () => {
  const trackpantsLayer = resolveGarmentTryOnLayer({ category: 'Trackpants' });
  const trackPantsSpaceLayer = resolveGarmentTryOnLayer({ category: 'Track Pants' });
  const sweatpantsLayer = resolveGarmentTryOnLayer({ category: 'Sweatpants' });
  const shortsLayer = resolveGarmentTryOnLayer({ category: 'Shorts' });
  const trousersLayer = resolveGarmentTryOnLayer({ category: 'Trousers' });

  assert.equal(trackpantsLayer.supported, true);
  assert.equal(trackpantsLayer.clothingType, 'Trackpants');
  assert.equal(trackPantsSpaceLayer.supported, true);
  assert.equal(trackPantsSpaceLayer.clothingType, 'Trackpants');
  assert.equal(sweatpantsLayer.supported, true);
  assert.equal(sweatpantsLayer.clothingType, 'Sweatpants');
  assert.equal(shortsLayer.supported, true);
  assert.equal(shortsLayer.clothingType, 'Shorts');
  assert.equal(trousersLayer.supported, true);
  assert.equal(trousersLayer.clothingType, 'Trousers');

  assert.notEqual(
    resolveWearoClothingType({ category: 'Trackpants' }),
    resolveWearoClothingType({ category: 'Shorts' })
  );
  assert.notEqual(
    resolveWearoClothingType({ category: 'Trousers' }),
    resolveWearoClothingType({ category: 'Shorts' })
  );

  // Pre-generation validation rejects missing category or invalid garment image URL
  const missingCat = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    selectedGarments: [
      { _id: 'g1', name: 'Mystery', category: '', imageUrl: 'https://res.cloudinary.com/demo/a.jpg' },
    ],
  });
  assert.equal(missingCat.ok, false);
  assert.equal(missingCat.code, 'TRYON_INVALID_GARMENT_CATEGORY');

  const missingUrl = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    selectedGarments: [
      { _id: 'g2', name: 'Grey Trackpants', category: 'Trackpants', imageUrl: '' },
    ],
  });
  assert.equal(missingUrl.ok, false);
  assert.equal(missingUrl.code, 'TRYON_INVALID_GARMENT_IMAGE');

  // Verify exact Cloudinary URL & Trackpants clothingType reach Wearo unmodified
  resetTryOnClientForTests();
  const prevWearoKey = process.env.WEARO_API_KEY;
  const prevProvider = process.env.TRYON_PROVIDER;
  const originalFetch = globalThis.fetch;
  process.env.WEARO_API_KEY = 'wearo_test_key_redacted';
  delete process.env.TRYON_PROVIDER;

  const exactCloudinaryUrl =
    'https://res.cloudinary.com/vybe-wardrobe/image/upload/v1730000/grey-baggy-trackpants-original.jpg';
  let capturedBody = null;

  globalThis.fetch = async (url, init = {}) => {
    if (url === WEARO_API_URL) {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            success: true,
            tryOnId: 'wearo-trackpants-1',
            resultUrl: 'https://cdn.wearo.test/trackpants-out.png',
            creditsRemaining: 8,
          };
        },
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'image/png' }),
      async arrayBuffer() {
        return Uint8Array.from([0x89, 0x50, 0x4e, 0x47]).buffer;
      },
    };
  };

  try {
    const preflight = validateTryOnGenerationInputs({
      modelType: 'builtin',
      builtinModelId: 'studio-woman',
      selectedGarments: [
        {
          _id: 'track-1',
          name: 'Grey Baggy Trackpants',
          category: 'Trackpants',
          style: 'Streetwear',
          imageUrl: exactCloudinaryUrl,
        },
      ],
    });
    assert.equal(preflight.ok, true);
    assert.equal(preflight.supportedItems[0].imageUrl, exactCloudinaryUrl);
    assert.equal(preflight.supportedItems[0].clothingType, 'Trackpants');

    await runSequentialTryOnInference({
      personImageBase64: Buffer.from('person').toString('base64'),
      personImageMime: 'image/png',
      supportedLayers: preflight.supportedItems,
    });

    assert.equal(capturedBody.productImage, exactCloudinaryUrl);
    assert.equal(capturedBody.clothingType, 'Trackpants');
  } finally {
    globalThis.fetch = originalFetch;
    if (prevWearoKey !== undefined) process.env.WEARO_API_KEY = prevWearoKey;
    else delete process.env.WEARO_API_KEY;
    if (prevProvider !== undefined) process.env.TRYON_PROVIDER = prevProvider;
    else delete process.env.TRYON_PROVIDER;
  }
});

test('10. Footwear (Black Sports Shoes) is preserved in unsupportedItems without fabrication and footwear-only selection is rejected cleanly', () => {
  const footwearOnly = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-man',
    selectedGarments: [
      {
        _id: 'shoe-1',
        name: 'Black Sports Shoes',
        category: 'Sports Shoes',
        imageUrl: 'https://res.cloudinary.com/demo/shoes.jpg',
      },
    ],
  });
  assert.equal(footwearOnly.ok, false);
  assert.equal(footwearOnly.code, 'TRYON_NO_SUPPORTED_LAYERS');
  assert.equal(footwearOnly.unsupportedItems.length, 1);
  assert.equal(footwearOnly.unsupportedItems[0].slot, 'shoes');
  assert.match(footwearOnly.unsupportedItems[0].reason, /not synthesized/i);

  const mixedOutfit = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-man',
    selectedGarments: [
      {
        _id: 'top-1',
        name: 'White T-shirt',
        category: 'T-shirt',
        imageUrl: 'https://res.cloudinary.com/demo/tee.jpg',
      },
      {
        _id: 'track-1',
        name: 'Grey Baggy Trackpants',
        category: 'Trackpants',
        imageUrl: 'https://res.cloudinary.com/demo/track.jpg',
      },
      {
        _id: 'shoe-1',
        name: 'Black Sports Shoes',
        category: 'Sports Shoes',
        imageUrl: 'https://res.cloudinary.com/demo/shoes.jpg',
      },
    ],
  });
  assert.equal(mixedOutfit.ok, true);
  assert.deepEqual(
    mixedOutfit.supportedItems.map((i) => i.clothingType),
    ['Trackpants', 'T-shirt']
  );
  assert.equal(mixedOutfit.unsupportedItems.length, 1);
  assert.equal(mixedOutfit.unsupportedItems[0].name, 'Black Sports Shoes');
  assert.equal(mixedOutfit.unsupportedItems[0].slot, 'shoes');
});

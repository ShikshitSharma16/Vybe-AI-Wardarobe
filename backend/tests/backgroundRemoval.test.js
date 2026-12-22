import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generateCataloguePresentationForGarment,
  isFreeCatalogueGeneratorConfigured,
  isPngBuffer,
  isSafePublicHttpsImageUrl,
  parsePngMetadata,
  removeBackgroundViaRemoveBgBd,
} from '../src/services/garmentCatalogueService.js';
import { selectGarmentsForCutoutBackfill } from '../scripts/backfillWardrobeCutouts.js';

// Minimal valid binary PNG chunk builder for deterministic header/alpha tests
function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); // parser checks structure, not CRC
  return Buffer.concat([len, typeBuf, data, crc]);
}

function makeTestPng({ width = 100, height = 120, colorType = 6, withTrns = false } = {}) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(colorType, 9);
  const chunks = [sig, makeChunk('IHDR', ihdr)];
  if (withTrns) chunks.push(makeChunk('tRNS', Buffer.from([0])));
  chunks.push(makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

const VALID_RGBA_PNG = makeTestPng({ width: 512, height: 640, colorType: 6 });
const OPAQUE_RGB_PNG = makeTestPng({ width: 512, height: 640, colorType: 2 });

test('isPngBuffer and parsePngMetadata validate PNG signature, dimensions, and alpha channel', () => {
  assert.equal(isPngBuffer(VALID_RGBA_PNG), true);
  assert.equal(isPngBuffer(Buffer.from('<html>error</html>')), false);
  assert.equal(isPngBuffer(null), false);

  const rgbaMeta = parsePngMetadata(VALID_RGBA_PNG);
  assert.equal(rgbaMeta.valid, true);
  assert.equal(rgbaMeta.width, 512);
  assert.equal(rgbaMeta.height, 640);
  assert.equal(rgbaMeta.hasAlpha, true);

  const trnsMeta = parsePngMetadata(makeTestPng({ width: 64, height: 64, colorType: 3, withTrns: true }));
  assert.equal(trnsMeta.valid, true);
  assert.equal(trnsMeta.hasAlpha, true);

  const rgbMeta = parsePngMetadata(OPAQUE_RGB_PNG);
  assert.equal(rgbMeta.valid, false);
  assert.equal(rgbMeta.hasAlpha, false);
  assert.match(rgbMeta.reason, /alpha/i);
});

test('isSafePublicHttpsImageUrl allows https public hosts and blocks SSRF targets', () => {
  assert.equal(isSafePublicHttpsImageUrl('https://res.cloudinary.com/demo/image/upload/shirt.jpg'), true);
  assert.equal(isSafePublicHttpsImageUrl('http://res.cloudinary.com/demo/shirt.jpg'), false);
  assert.equal(isSafePublicHttpsImageUrl('https://localhost/shirt.jpg'), false);
  assert.equal(isSafePublicHttpsImageUrl('https://127.0.0.1/shirt.jpg'), false);
  assert.equal(isSafePublicHttpsImageUrl('https://10.0.0.5/shirt.jpg'), false);
  assert.equal(isSafePublicHttpsImageUrl('https://192.168.1.10/shirt.jpg'), false);
  assert.equal(isSafePublicHttpsImageUrl('https://169.254.169.254/latest/meta-data'), false);
});

test('removeBackgroundViaRemoveBgBd sends Bearer auth + image field and uploads transparent PNG', async () => {
  const calls = [];
  const mockFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01]),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => VALID_RGBA_PNG,
    };
  };

  let uploadedId = null;
  const result = await removeBackgroundViaRemoveBgBd({
    garmentId: 'g-api-1',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
    apiKey: 'test-secret-token',
    fetchFn: mockFetch,
    uploadPngFn: async (pngBuf, id) => {
      assert.equal(parsePngMetadata(pngBuf).valid, true);
      uploadedId = id;
      return 'https://res.cloudinary.com/demo/image/upload/vybe-wardrobe-cutouts/g-api-1.png';
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, 'https://removebg.bd/api/process-image');
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].headers.Authorization, 'Bearer test-secret-token');
  assert.ok(calls[1].body instanceof FormData);
  assert.ok(calls[1].body.get('image'));
  assert.equal(uploadedId, 'g-api-1');
  assert.equal(result.provider, 'removebg-bd');
  assert.equal(result.width, 512);
  assert.equal(result.height, 640);
});

test('removeBackgroundViaRemoveBgBd rejects missing API key without calling provider or local fallback', async () => {
  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-nokey',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: '',
      }),
    /not configured/i
  );
});

test('removeBackgroundViaRemoveBgBd fails immediately without retry on 401 invalid API key', async () => {
  let postCount = 0;
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    postCount += 1;
    return { ok: false, status: 401, text: async () => 'Unauthorized' };
  };

  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-401',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: 'bad-key',
        fetchFn: mockFetch,
        retryDelayMs: 0,
      }),
    /authentication failed/i
  );
  assert.equal(postCount, 1);
});

test('removeBackgroundViaRemoveBgBd fails immediately without retry on 429 quota exhausted', async () => {
  let postCount = 0;
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    postCount += 1;
    return { ok: false, status: 429, text: async () => 'Too Many Requests' };
  };

  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-429',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: 'valid-key',
        fetchFn: mockFetch,
        retryDelayMs: 0,
      }),
    /quota exhausted/i
  );
  assert.equal(postCount, 1);
});

test('removeBackgroundViaRemoveBgBd retries once on transient 503 and succeeds', async () => {
  let postCount = 0;
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    postCount += 1;
    if (postCount === 1) return { ok: false, status: 503 };
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => VALID_RGBA_PNG,
    };
  };

  const res = await removeBackgroundViaRemoveBgBd({
    garmentId: 'g-503',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
    apiKey: 'valid-key',
    fetchFn: mockFetch,
    uploadPngFn: async () => 'https://res.cloudinary.com/demo/image/upload/cutout.png',
    retryDelayMs: 0,
  });
  assert.equal(postCount, 2);
  assert.equal(res.provider, 'removebg-bd');
});

test('removeBackgroundViaRemoveBgBd rejects timeout cleanly', async () => {
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    const err = new Error('aborted');
    err.name = 'AbortError';
    throw err;
  };

  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-timeout',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: 'valid-key',
        fetchFn: mockFetch,
      }),
    /timed out/i
  );
});

test('removeBackgroundViaRemoveBgBd rejects opaque RGB PNG missing alpha channel', async () => {
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => OPAQUE_RGB_PNG,
    };
  };

  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-noalpha',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: 'valid-key',
        fetchFn: mockFetch,
        uploadPngFn: async () => 'should-not-upload',
      }),
    /alpha/i
  );
});

test('removeBackgroundViaRemoveBgBd propagates Cloudinary upload failure cleanly', async () => {
  const mockFetch = async (_url, init = {}) => {
    if ((init.method || 'GET') === 'GET') {
      return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'image/jpeg']]),
        arrayBuffer: async () => Buffer.from([0xff, 0xd8, 0xff]),
      };
    }
    return {
      ok: true,
      status: 200,
      headers: new Map([['content-type', 'image/png']]),
      arrayBuffer: async () => VALID_RGBA_PNG,
    };
  };

  await assert.rejects(
    () =>
      removeBackgroundViaRemoveBgBd({
        garmentId: 'g-cld-fail',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
        apiKey: 'valid-key',
        fetchFn: mockFetch,
        uploadPngFn: async () => {
          throw new Error('Cloudinary upload failed');
        },
      }),
    /Cloudinary upload failed/
  );
});

test('isFreeCatalogueGeneratorConfigured ignores local AI_SERVICE_URL (no local fallback)', () => {
  const prevKey = process.env.REMOVEBG_BD_API_KEY;
  const prevCustom = process.env.FREE_CATALOGUE_GENERATOR_URL;
  const prevAi = process.env.AI_SERVICE_URL;
  delete process.env.REMOVEBG_BD_API_KEY;
  delete process.env.FREE_CATALOGUE_GENERATOR_URL;
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:8000';
  try {
    assert.equal(isFreeCatalogueGeneratorConfigured(), false);
  } finally {
    if (prevKey !== undefined) process.env.REMOVEBG_BD_API_KEY = prevKey;
    if (prevCustom !== undefined) process.env.FREE_CATALOGUE_GENERATOR_URL = prevCustom;
    if (prevAi !== undefined) process.env.AI_SERVICE_URL = prevAi;
    else delete process.env.AI_SERVICE_URL;
  }
});

test('failed retry preserves previously approved cutout and ownership scoping', async () => {
  const doc = {
    _id: 'g-approved',
    userId: 'u1',
    category: 'T-shirt',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/orig.jpg',
    catalogueImageUrl: 'https://res.cloudinary.com/demo/image/upload/cutout-u2net.png',
    cataloguePreviousImageUrl: 'https://res.cloudinary.com/demo/image/upload/cutout-u2netp.png',
    cataloguePresentationStatus: 'ready',
    catalogueProvider: 'rembg-u2net',
    catalogueGenerationError: null,
    async save() {
      return this;
    },
  };
  const FakeModel = {
    async findOne(filter) {
      if (filter._id === doc._id && filter.userId === doc.userId) return doc;
      return null;
    },
  };

  // Wrong userId cannot touch another user's garment
  const blocked = await generateCataloguePresentationForGarment('g-approved', {
    userId: 'other-user',
    forceRetry: true,
    GarmentModel: FakeModel,
    catalogueGeneratorFn: async () => {
      throw new Error('Should not run');
    },
  });
  assert.equal(blocked, null);

  // Forced retry failure keeps previous approved cutout and original imageUrl
  const res = await generateCataloguePresentationForGarment('g-approved', {
    userId: 'u1',
    forceRetry: true,
    GarmentModel: FakeModel,
    catalogueGeneratorFn: async () => {
      throw new Error('removebg.bd daily free quota exhausted (HTTP 429).');
    },
  });

  assert.equal(res.status, 'ready');
  assert.equal(res.preservedPrevious, true);
  assert.equal(doc.cataloguePresentationStatus, 'ready');
  assert.equal(doc.catalogueImageUrl, 'https://res.cloudinary.com/demo/image/upload/cutout-u2net.png');
  assert.equal(doc.imageUrl, 'https://res.cloudinary.com/demo/image/upload/orig.jpg');
  assert.match(doc.catalogueGenerationError, /429/);
});

test('selectGarmentsForCutoutBackfill applies userId scoping and limit', async () => {
  let capturedFilter = null;
  let capturedLimit = null;
  const FakeModel = {
    find(filter) {
      capturedFilter = filter;
      return {
        sort() {
          return {
            limit(n) {
              capturedLimit = n;
              return {
                lean: async () => [{ _id: 'abc', userId: 'u1', cataloguePresentationStatus: 'not_generated' }],
              };
            },
          };
        },
      };
    },
  };

  const rows = await selectGarmentsForCutoutBackfill({
    GarmentModel: FakeModel,
    limitCount: 3,
    targetUserId: 'u1',
  });

  assert.equal(rows.length, 1);
  assert.equal(capturedFilter.userId, 'u1');
  assert.equal(capturedLimit, 3);
  assert.ok(Array.isArray(capturedFilter.$or));
});

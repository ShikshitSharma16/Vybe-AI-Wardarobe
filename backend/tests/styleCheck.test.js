import test from 'node:test';
import assert from 'node:assert/strict';

import Garment from '../src/models/Garment.js';
import { checkOutfitStyling } from '../src/controllers/outfitController.js';
import { evaluateOutfitStyling } from '../src/services/outfitFeedbackService.js';
import {
  VISION_RATE_LIMIT,
  resetVisionClientForTests,
  resetVisionRateLimitsForTests,
  setVisionClientForTests,
} from '../src/services/visionStylingService.js';

const G_SHIRT = '6b0a86c99ae135ee51993433';
const G_TROUSERS = '6b0a8a819ae135ee51993438';
const G_BLAZER = '6b0a8a819ae135ee51993439';
const G_SHOES = '6b0a8a819ae135ee51993440';

const STYLE_GARMENTS = [
  { _id: G_SHIRT, userId: 'style-user', name: 'White Dress Shirt', category: 'Shirt', color: 'White' },
  { _id: G_TROUSERS, userId: 'style-user', name: 'Navy Trousers', category: 'Trousers', color: 'Navy' },
  { _id: G_BLAZER, userId: 'style-user', name: 'Charcoal Blazer', category: 'Blazer', color: 'Charcoal' },
  { _id: G_SHOES, userId: 'style-user', name: 'Black Formal Shoes', category: 'Formal Shoes', color: 'Black' },
];

// Realistic non-zero magic-byte buffers for offline unit tests
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x12, 0x34, 0x56, 0x78, 0xff, 0xd9,
]);

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x22, 0x44, 0x66, 0x88,
]);

const VALID_WEBP_BUFFER = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
  Buffer.from([0x10, 0x20, 0x30, 0x40]),
]);

const VALID_GEMINI_PAYLOAD = {
  overallScore: 89,
  summary:
    'The charcoal blazer over the crisp white shirt creates clean tonal contrast paired well with navy tailored trousers.',
  feedbackAreas: [
    {
      area: 'Color Coordination',
      observation: 'White, charcoal, and navy form a cohesive classic formal triad.',
      suggestion: 'Keep pockets and belt leather dark neutral to preserve crispness.',
    },
    {
      area: 'Layering & Combinations',
      observation: 'The structured blazer collar aligns neatly over the collared shirt.',
      suggestion: 'Ensure cuff reveal stays subtle when worn with a dress watch.',
    },
    {
      area: 'Occasion Appropriateness',
      observation: 'Well suited for a formal dinner or client presentation.',
      suggestion: 'Pair with dark Oxford shoes rather than relaxed sneakers.',
    },
  ],
  strengths: ['Balanced neutral palette', 'Structured upper layering'],
  improvements: ['Match belt buckle finish cleanly with watch hardware'],
  unobservableDetails: ['Footwear is cropped out of this flat-lay frame'],
  limitations: ['Back pleating and full hemline length are outside the visible crop'],
};

const wrapGeminiRestJson = (payloadObj) => ({
  candidates: [
    {
      content: {
        parts: [{ text: JSON.stringify(payloadObj) }],
      },
    },
  ],
});

const createChainableQuery = (result) => ({
  lean() {
    return Promise.resolve(result);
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

test('1 & 16: Successful visual evaluation with both confirmations returns vision-review provenance and normalized feedback', async () => {
  resetVisionRateLimitsForTests();
  resetVisionClientForTests();

  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-sentinel-key-not-logged';
  let capturedUrl = null;
  let capturedHeaders = null;
  let capturedBody = null;

  try {
    const result = await evaluateOutfitStyling({
      userId: 'vision-user-1',
      garments: STYLE_GARMENTS,
      occasion: 'Formal',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      notes: 'Evening gala',
      visionClientOverride: async (url, init) => {
        capturedUrl = url;
        capturedHeaders = init.headers;
        capturedBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => wrapGeminiRestJson(VALID_GEMINI_PAYLOAD),
        };
      },
    });

    // API key sent strictly via header, never query param
    assert.match(capturedUrl, /generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent$/);
    assert.equal(capturedUrl.includes('test-sentinel-key-not-logged'), false);
    assert.equal(capturedHeaders['x-goog-api-key'], 'test-sentinel-key-not-logged');
    assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
    assert.equal(capturedBody.contents[0].parts[0].inline_data.mime_type, 'image/jpeg');
    assert.equal(
      capturedBody.contents[0].parts[0].inline_data.data,
      VALID_JPEG_BUFFER.toString('base64')
    );

    assert.equal(result.mode, 'vision-review');
    assert.equal(result.analysisSource, 'vision-review');
    assert.equal(result.analysisLabel, 'Visual Outfit Analysis');
    assert.equal(result.photoSupplied, true);
    assert.equal(result.visualAnalysisPerformed, true);
    assert.equal(result.consentGranted, true);
    assert.equal(result.nonPersonalImageConfirmed, true);
    assert.equal(result.provider, 'gemini');
    assert.equal(result.model, 'gemini-2.5-flash');
    assert.equal(result.stylingScore, 89);
    assert.ok(result.analyzedInputs.includes('uploaded_outfit_photo'));
    assert.equal(result.feedbackAreas.length, 3);
    assert.deepEqual(result.strengths, VALID_GEMINI_PAYLOAD.strengths);
    assert.deepEqual(result.improvements, VALID_GEMINI_PAYLOAD.improvements);
    assert.deepEqual(result.unobservableDetails, VALID_GEMINI_PAYLOAD.unobservableDetails);
    assert.deepEqual(result.limitations, VALID_GEMINI_PAYLOAD.limitations);
  } finally {
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    resetVisionClientForTests();
  }
});

test('2, 3 & 4: Missing consent, missing non-personal attestation, or malformed flags never invoke provider', async () => {
  resetVisionRateLimitsForTests();
  let providerCalls = 0;

  const mockFetch = async () => {
    providerCalls += 1;
    return { ok: true, status: 200, json: async () => wrapGeminiRestJson(VALID_GEMINI_PAYLOAD) };
  };

  // No photoConsentGranted
  const noConsent = await evaluateOutfitStyling({
    userId: 'gate-user',
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: true,
    photoBuffer: VALID_PNG_BUFFER,
    photoMimeType: 'image/png',
    photoConsentGranted: false,
    nonPersonalImageConfirmed: true,
    visionClientOverride: mockFetch,
  });
  assert.equal(noConsent.analysisSource, 'metadata-fallback-review');
  assert.equal(noConsent.visualAnalysisPerformed, false);
  assert.match(noConsent.limitations[0], /consent/i);

  // No nonPersonalImageConfirmed
  const noAttestation = await evaluateOutfitStyling({
    userId: 'gate-user',
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: true,
    photoBuffer: VALID_WEBP_BUFFER,
    photoMimeType: 'image/webp',
    photoConsentGranted: true,
    nonPersonalImageConfirmed: false,
    visionClientOverride: mockFetch,
  });
  assert.equal(noAttestation.analysisSource, 'metadata-fallback-review');
  assert.equal(noAttestation.visualAnalysisPerformed, false);
  assert.match(noAttestation.limitations[0], /non-personal/i);

  // Malformed values via controller multipart body ("1", "yes", null)
  const originalFind = Garment.find;
  try {
    Garment.find = () => createChainableQuery(STYLE_GARMENTS);
    setVisionClientForTests(mockFetch);

    for (const malformedPair of [
      { photoConsentGranted: '1', nonPersonalImageConfirmed: 'true' },
      { photoConsentGranted: 'true', nonPersonalImageConfirmed: 'yes' },
      { photoConsentGranted: 'false', nonPersonalImageConfirmed: 'false' },
      { photoConsentGranted: null, nonPersonalImageConfirmed: undefined },
    ]) {
      const res = createMockRes();
      await checkOutfitStyling(
        {
          userId: 'gate-user',
          body: { occasion: 'Office', garmentIds: [G_SHIRT], ...malformedPair },
          file: {
            mimetype: 'image/jpeg',
            size: VALID_JPEG_BUFFER.length,
            buffer: VALID_JPEG_BUFFER,
          },
        },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.payload.evaluation.analysisSource, 'metadata-fallback-review');
      assert.equal(res.payload.evaluation.visualAnalysisPerformed, false);
    }
  } finally {
    Garment.find = originalFind;
    resetVisionClientForTests();
  }

  assert.equal(providerCalls, 0, 'External vision provider must never be called when gates fail');
});

test('5 & 6: Invalid MIME, magic-byte mismatch, empty buffer, and corrupt images fail safely without external call', async () => {
  resetVisionRateLimitsForTests();
  let providerCalls = 0;

  const mockFetch = async () => {
    providerCalls += 1;
    return { ok: true, status: 200, json: async () => wrapGeminiRestJson(VALID_GEMINI_PAYLOAD) };
  };

  const invalidCases = [
    { buffer: VALID_JPEG_BUFFER, mime: 'image/gif', matchRe: /JPEG, PNG, and WebP/i },
    { buffer: VALID_PNG_BUFFER, mime: 'image/jpeg', matchRe: /does not match/i },
    { buffer: Buffer.alloc(0), mime: 'image/jpeg', matchRe: /empty/i },
    { buffer: Buffer.from([0xff, 0xd8, 0xff]), mime: 'image/jpeg', matchRe: /corrupted|incomplete/i },
    {
      buffer: Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
        Buffer.alloc(32, 0x00),
      ]),
      mime: 'image/jpeg',
      matchRe: /corrupted|blank/i,
    },
  ];

  for (const item of invalidCases) {
    const out = await evaluateOutfitStyling({
      userId: 'bad-img-user',
      garments: STYLE_GARMENTS,
      occasion: 'Casual',
      hasPhoto: true,
      photoBuffer: item.buffer,
      photoMimeType: item.mime,
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: mockFetch,
    });
    assert.equal(out.analysisSource, 'metadata-fallback-review');
    assert.equal(out.visualAnalysisPerformed, false);
    assert.ok(out.limitations.some((l) => item.matchRe.test(l)));
  }

  assert.equal(providerCalls, 0);
});

test('7, 8, 9 & 10: Missing API key, timeouts, upstream/local 429 rate limits, and provider 500 fallback safely without rate-limiting metadata reviews', async () => {
  resetVisionRateLimitsForTests();
  resetVisionClientForTests();

  const origKey = process.env.GEMINI_API_KEY;
  const origTimeout = process.env.VISION_TIMEOUT_MS;

  try {
    // 7. Missing API key fallback
    delete process.env.GEMINI_API_KEY;
    const missingKeyOut = await evaluateOutfitStyling({
      userId: 'err-user',
      garments: STYLE_GARMENTS,
      occasion: 'Office',
      hasPhoto: true,
      photoBuffer: VALID_PNG_BUFFER,
      photoMimeType: 'image/png',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
    });
    assert.equal(missingKeyOut.analysisSource, 'metadata-fallback-review');
    assert.equal(missingKeyOut.visualAnalysisPerformed, false);
    assert.match(missingKeyOut.limitations[0], /not configured/i);

    process.env.GEMINI_API_KEY = 'dummy-key';

    // 8. Timeout fallback (AbortError)
    const timeoutOut = await evaluateOutfitStyling({
      userId: 'err-user-timeout',
      garments: STYLE_GARMENTS,
      occasion: 'Office',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: async () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      },
    });
    assert.equal(timeoutOut.analysisSource, 'metadata-fallback-review');
    assert.equal(timeoutOut.visualAnalysisPerformed, false);
    assert.match(timeoutOut.limitations[0], /timed out/i);

    // 9a. Upstream HTTP 429 fallback
    const http429Out = await evaluateOutfitStyling({
      userId: 'err-user-429',
      garments: STYLE_GARMENTS,
      occasion: 'Office',
      hasPhoto: true,
      photoBuffer: VALID_WEBP_BUFFER,
      photoMimeType: 'image/webp',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: async () => ({ ok: false, status: 429 }),
    });
    assert.equal(http429Out.analysisSource, 'metadata-fallback-review');
    assert.equal(http429Out.visualAnalysisPerformed, false);
    assert.match(http429Out.limitations[0], /quota|busy/i);

    // 10. Upstream HTTP 500 fallback
    const http500Out = await evaluateOutfitStyling({
      userId: 'err-user-500',
      garments: STYLE_GARMENTS,
      occasion: 'Office',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: async () => ({ ok: false, status: 500 }),
    });
    assert.equal(http500Out.analysisSource, 'metadata-fallback-review');
    assert.equal(http500Out.visualAnalysisPerformed, false);
    assert.match(http500Out.limitations[0], /HTTP 500/i);

    // 9b. Per-user local rate limiter caps bursts and leaves metadata-only calls unaffected
    resetVisionRateLimitsForTests();
    for (let i = 0; i < VISION_RATE_LIMIT.maxRequests; i += 1) {
      const okCall = await evaluateOutfitStyling({
        userId: 'burst-user',
        garments: STYLE_GARMENTS,
        occasion: 'Casual',
        hasPhoto: true,
        photoBuffer: VALID_JPEG_BUFFER,
        photoMimeType: 'image/jpeg',
        photoConsentGranted: true,
        nonPersonalImageConfirmed: true,
        visionClientOverride: async () => ({
          ok: true,
          status: 200,
          json: async () => wrapGeminiRestJson(VALID_GEMINI_PAYLOAD),
        }),
      });
      assert.equal(okCall.analysisSource, 'vision-review');
    }

    const throttledCall = await evaluateOutfitStyling({
      userId: 'burst-user',
      garments: STYLE_GARMENTS,
      occasion: 'Casual',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: async () => assert.fail('Throttled call must not reach provider'),
    });
    assert.equal(throttledCall.analysisSource, 'metadata-fallback-review');
    assert.match(throttledCall.limitations[0], /rate limit/i);

    // Metadata-only review never gets throttled
    const metaOnly = await evaluateOutfitStyling({
      userId: 'burst-user',
      garments: STYLE_GARMENTS,
      occasion: 'Casual',
      hasPhoto: false,
    });
    assert.equal(metaOnly.analysisSource, 'metadata-review');
  } finally {
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origTimeout === undefined) delete process.env.VISION_TIMEOUT_MS;
    else process.env.VISION_TIMEOUT_MS = origTimeout;
    resetVisionClientForTests();
  }
});

test('11, 12 & 13: Malformed JSON, invalid schema, out-of-range scores, and unsafe personal-appearance commentary are rejected', async () => {
  resetVisionRateLimitsForTests();

  const badPayloads = [
    // 11. Malformed JSON
    {
      label: 'malformed JSON',
      response: () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{bad-json' }] } }],
        }),
      }),
    },
    // 12a. Out-of-range score
    {
      label: 'score > 100',
      response: () => ({
        ok: true,
        status: 200,
        json: async () =>
          wrapGeminiRestJson({ ...VALID_GEMINI_PAYLOAD, overallScore: 145 }),
      }),
    },
    // 12b. Missing feedbackAreas / non-string entries
    {
      label: 'invalid schema',
      response: () => ({
        ok: true,
        status: 200,
        json: async () =>
          wrapGeminiRestJson({ ...VALID_GEMINI_PAYLOAD, feedbackAreas: [] }),
      }),
    },
    // 13a. Body judgment rejection
    {
      label: 'unsafe body commentary',
      response: () => ({
        ok: true,
        status: 200,
        json: async () =>
          wrapGeminiRestJson({
            ...VALID_GEMINI_PAYLOAD,
            summary: 'This blazer hides your overweight midsection nicely.',
          }),
      }),
    },
    // 13b. Skin tone / facial appearance commentary rejection
    {
      label: 'unsafe skin/facial commentary',
      response: () => ({
        ok: true,
        status: 200,
        json: async () =>
          wrapGeminiRestJson({
            ...VALID_GEMINI_PAYLOAD,
            improvements: ['Warm colors clash with your pale skin tone and face shape.'],
          }),
      }),
    },
  ];

  for (const item of badPayloads) {
    const res = await evaluateOutfitStyling({
      userId: 'validation-user',
      garments: STYLE_GARMENTS,
      occasion: 'Formal',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: item.response,
    });
    assert.equal(res.analysisSource, 'metadata-fallback-review', item.label);
    assert.equal(res.visualAnalysisPerformed, false, item.label);
    assert.equal(res.provider, null);
  }
});

test('14 & 15: No-image metadata evaluation preserved & standalone photo (garmentIds: []) works end-to-end', async () => {
  resetVisionRateLimitsForTests();
  resetVisionClientForTests();

  const noPhoto = await evaluateOutfitStyling({
    userId: 'meta-user',
    garments: STYLE_GARMENTS,
    occasion: 'Formal',
    hasPhoto: false,
    notes: 'Awards ceremony',
  });
  assert.equal(noPhoto.mode, 'metadata-review');
  assert.equal(noPhoto.analysisSource, 'metadata-review');
  assert.equal(noPhoto.visualAnalysisPerformed, false);
  assert.deepEqual(noPhoto.analyzedInputs, [
    'wardrobe_garment_metadata',
    'occasion',
    'user_notes',
  ]);
  assert.ok(noPhoto.stylingScore >= 60 && noPhoto.stylingScore <= 96);

  // Standalone photo through controller with garmentIds: [] and both flags true
  const originalFind = Garment.find;
  let findCalled = false;
  try {
    Garment.find = () => {
      findCalled = true;
      return createChainableQuery([]);
    };

    let sawStandaloneFlag = false;
    setVisionClientForTests(async (_url, init) => {
      const body = JSON.parse(init.body);
      sawStandaloneFlag = body.contents[0].parts[1].text.includes(
        'standalone_photo_no_linked_wardrobe_items'
      );
      return {
        ok: true,
        status: 200,
        json: async () => wrapGeminiRestJson(VALID_GEMINI_PAYLOAD),
      };
    });

    const controllerRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'standalone-user',
        body: {
          occasion: 'Party',
          garmentIds: '[]',
          notes: 'Flat-lay tryout',
          photoConsentGranted: 'true',
          nonPersonalImageConfirmed: 'true',
        },
        file: {
          mimetype: 'image/png',
          size: VALID_PNG_BUFFER.length,
          buffer: VALID_PNG_BUFFER,
        },
      },
      controllerRes
    );

    assert.equal(findCalled, false, 'Empty garmentIds should not query Garment collection unnecessarily');
    assert.equal(sawStandaloneFlag, true);
    assert.equal(controllerRes.statusCode, 200);
    assert.equal(controllerRes.payload.success, true);
    assert.equal(controllerRes.payload.evaluation.analysisSource, 'vision-review');
    assert.equal(controllerRes.payload.evaluation.visualAnalysisPerformed, true);
    assert.equal(controllerRes.payload.evaluation.occasion, 'Party');

    // Ownership enforcement verified when garmentIds are supplied
    let capturedQuery = null;
    Garment.find = (q) => {
      capturedQuery = q;
      return createChainableQuery(STYLE_GARMENTS.slice(0, 2));
    };
    const metaControllerRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'style-owner-99',
        body: { occasion: 'Office', garmentIds: [G_SHIRT, G_TROUSERS] },
        file: null,
      },
      metaControllerRes
    );
    assert.equal(capturedQuery.userId, 'style-owner-99');
    assert.equal(metaControllerRes.payload.evaluation.analysisSource, 'metadata-review');
  } finally {
    Garment.find = originalFind;
    resetVisionClientForTests();
  }
});

test('17: Logs emit only controlled error codes/provider/operation and never leak keys, base64, URLs, notes, or error messages', async () => {
  resetVisionRateLimitsForTests();
  resetVisionClientForTests();

  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;
  const origConsoleLog = console.log;
  const origConsoleInfo = console.info;
  const origKey = process.env.GEMINI_API_KEY;
  const originalFind = Garment.find;
  const capturedLogs = [];

  const capture = (...args) => {
    capturedLogs.push(
      args
        .map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg)))
        .join(' ')
    );
  };

  console.error = capture;
  console.warn = capture;
  console.log = capture;
  console.info = capture;

  const secretSentinel = 'AIzaSyTEST_SECRET_KEY_NEVER_LOG_12345';
  const base64Fragment = VALID_JPEG_BUFFER.toString('base64');
  const sensitiveNotes = 'Private home address photo context 9988';
  const leakedUrlSentinel =
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=LEAK';

  try {
    process.env.GEMINI_API_KEY = secretSentinel;

    // Case A: Noisy upstream provider Error containing key, base64, headers, URL, and notes in message & stack
    setVisionClientForTests(async () => {
      const err = new Error(
        `Provider failure at ${leakedUrlSentinel} x-goog-api-key=${secretSentinel} inline_data=${base64Fragment} notes="${sensitiveNotes}"`
      );
      err.stack = `Error: ${err.message}\n    at fetch (headers={"x-goog-api-key":"${secretSentinel}"})`;
      throw err;
    });

    const controllerRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'log-safety-user',
        body: {
          occasion: 'Formal',
          garmentIds: '[]',
          notes: sensitiveNotes,
          photoConsentGranted: 'true',
          nonPersonalImageConfirmed: 'true',
        },
        file: {
          mimetype: 'image/jpeg',
          size: VALID_JPEG_BUFFER.length,
          buffer: VALID_JPEG_BUFFER,
        },
      },
      controllerRes
    );

    assert.equal(controllerRes.statusCode, 200);
    assert.equal(controllerRes.payload.evaluation.analysisSource, 'metadata-fallback-review');

    // Also exercise controlled category logs for timeout, 429, malformed JSON, invalid image, and missing key
    const timeoutAbort = async () => {
      const err = new Error(`Timeout with key=${secretSentinel}`);
      err.name = 'AbortError';
      throw err;
    };
    await evaluateOutfitStyling({
      userId: 'log-safety-timeout',
      hasPhoto: true,
      photoBuffer: VALID_JPEG_BUFFER,
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
      visionClientOverride: timeoutAbort,
    });

    await evaluateOutfitStyling({
      userId: 'log-safety-invalid',
      hasPhoto: true,
      photoBuffer: Buffer.alloc(0),
      photoMimeType: 'image/jpeg',
      photoConsentGranted: true,
      nonPersonalImageConfirmed: true,
    });

    // Case B: Controller internal DB failure containing sensitive tokens in thrown Error
    Garment.find = () => {
      const dbErr = new Error(
        `DB boom key=${secretSentinel} img=${base64Fragment} url=${leakedUrlSentinel}`
      );
      dbErr.stack = `Stack leak ${secretSentinel} ${base64Fragment}`;
      throw dbErr;
    };
    const dbErrRes = createMockRes();
    await checkOutfitStyling(
      {
        userId: 'log-safety-controller',
        body: { occasion: 'Office', garmentIds: [G_SHIRT], notes: sensitiveNotes },
        file: null,
      },
      dbErrRes
    );
    assert.equal(dbErrRes.statusCode, 500);
    assert.equal(dbErrRes.payload.success, false);
    assert.equal(dbErrRes.payload.message, 'Unable to analyze outfit styling');

    const serializedPayload = JSON.stringify(controllerRes.payload);
    const serializedDbErrPayload = JSON.stringify(dbErrRes.payload);
    const serializedLogs = capturedLogs.join('\n');

    // Logs must include controlled error categories, provider identifier, and operation name
    assert.match(serializedLogs, /VISION_PROVIDER_ERROR/);
    assert.match(serializedLogs, /VISION_TIMEOUT/);
    assert.match(serializedLogs, /VISION_INVALID_IMAGE/);
    assert.match(serializedLogs, /STYLE_CHECK_INTERNAL_ERROR/);
    assert.match(serializedLogs, /analyzeOutfitImageWithVision/);
    assert.match(serializedLogs, /checkOutfitStyling/);
    assert.match(serializedLogs, /"provider":"gemini"/);

    // Logs must NEVER contain secrets, base64, URLs, arbitrary error messages, or user notes
    for (const forbiddenLogToken of [
      secretSentinel,
      base64Fragment,
      leakedUrlSentinel,
      sensitiveNotes,
      'x-goog-api-key',
      'Provider failure',
      'DB boom',
      'Stack leak',
    ]) {
      assert.equal(
        serializedLogs.includes(forbiddenLogToken),
        false,
        `Logs leaked: ${forbiddenLogToken}`
      );
    }

    // API error/fallback payloads must never leak keys, base64, URLs, headers, or stack traces
    for (const forbiddenPayloadToken of [
      secretSentinel,
      base64Fragment,
      leakedUrlSentinel,
      'x-goog-api-key',
      'Provider failure',
      'DB boom',
      'Stack leak',
    ]) {
      assert.equal(
        serializedPayload.includes(forbiddenPayloadToken),
        false,
        `Payload leaked: ${forbiddenPayloadToken}`
      );
      assert.equal(
        serializedDbErrPayload.includes(forbiddenPayloadToken),
        false,
        `DB error payload leaked: ${forbiddenPayloadToken}`
      );
    }
    assert.equal(serializedDbErrPayload.includes(sensitiveNotes), false);
  } finally {
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    console.log = origConsoleLog;
    console.info = origConsoleInfo;
    Garment.find = originalFind;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    resetVisionClientForTests();
  }
});

test('18: Style Check propagates garment context consistently for clean blue denim without penalizing Burgundy Shirt + Blue Jeans', async () => {
  const { generateRuleBasedCandidates } = await import('../src/services/recommendationEngine.js');

  const burgundyShirt = {
    _id: 'sc-burgundy-shirt',
    name: 'Burgundy Oxford Shirt',
    category: 'Shirt',
    color: 'Burgundy',
    style: 'Casual',
    wearCount: 0,
  };
  const cleanBlueJeans = {
    _id: 'sc-blue-jeans',
    name: 'Classic Blue Slim Jeans',
    category: 'Jeans',
    color: 'Blue',
    style: 'Casual',
    wearCount: 0,
  };
  const blueChinos = {
    _id: 'sc-blue-chinos',
    name: 'Blue Chinos',
    category: 'Trousers',
    color: 'Blue',
    style: 'Casual',
    wearCount: 0,
  };
  const distressedJeans = {
    _id: 'sc-dist-jeans',
    name: 'Distressed Medium Blue Jeans',
    category: 'Jeans',
    color: 'Medium Blue Distressed',
    style: 'Streetwear',
    wearCount: 0,
  };
  const beltNoColor = {
    _id: 'sc-belt',
    name: 'Everyday Leather Belt',
    category: 'Belt',
  };

  // Recommendation engine recognizes clean blue denim neutrality instead of bold contrast clash
  const recJeans = generateRuleBasedCandidates([burgundyShirt, cleanBlueJeans], {
    occasion: 'Casual',
    limit: 2,
  });
  assert.ok(recJeans.outfits.length > 0);
  assert.ok(
    recJeans.outfits[0].reasons.some((r) => r.includes('blue denim grounds the palette'))
  );

  // Style Check receives the same garments and avoids the negative -4 contrast penalty
  const styleJeans = await evaluateOutfitStyling({
    userId: 'style-denim-user',
    garments: [burgundyShirt, cleanBlueJeans],
    occasion: 'Casual',
  });
  const styleChinos = await evaluateOutfitStyling({
    userId: 'style-denim-user',
    garments: [burgundyShirt, blueChinos],
    occasion: 'Casual',
  });
  const styleDistressed = await evaluateOutfitStyling({
    userId: 'style-denim-user',
    garments: [burgundyShirt, distressedJeans],
    occasion: 'Casual',
  });
  const styleHarmonious = await evaluateOutfitStyling({
    userId: 'style-denim-user',
    garments: [STYLE_GARMENTS[0], STYLE_GARMENTS[1]], // White Shirt + Navy Trousers (+8 color bonus)
    occasion: 'Casual',
  });

  assert.equal(styleJeans.stylingScore, 90);
  assert.equal(styleChinos.stylingScore, 83);
  assert.equal(styleDistressed.stylingScore, 83);
  assert.equal(styleHarmonious.stylingScore, 95);
  assert.ok(styleJeans.stylingScore > styleChinos.stylingScore);
  assert.ok(styleHarmonious.stylingScore > styleJeans.stylingScore);
  assert.match(styleJeans.feedbackAreas[0].observation, /approachable combination/i);
  assert.match(styleChinos.feedbackAreas[0].observation, /high-contrast mix/i);

  // Leading garment lacking .color metadata must still align colorTaggedGarments to colors[]
  const styleWithUncoloredPrefix = await evaluateOutfitStyling({
    userId: 'style-denim-user',
    garments: [beltNoColor, burgundyShirt, cleanBlueJeans],
    occasion: 'Casual',
  });
  assert.equal(styleWithUncoloredPrefix.stylingScore, 90);
  assert.match(styleWithUncoloredPrefix.feedbackAreas[0].observation, /approachable combination/i);
});

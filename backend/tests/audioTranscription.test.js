import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

import assistantRoutes from '../src/routes/assistantRoutes.js';
import { transcribeAssistantAudio } from '../src/controllers/assistantController.js';
import {
  MAX_AUDIO_BYTES,
  normalizeAudioMimeType,
} from '../src/middleware/uploadMiddleware.js';
import {
  AUDIO_RATE_LIMIT,
  DEFAULT_AUDIO_MODEL,
  DEFAULT_AUDIO_TIMEOUT_MS,
  MAX_PROVIDER_ERROR_MESSAGE_CHARS,
  MAX_TRANSIENT_PROVIDER_RETRIES,
  RETRY_BASE_DELAY_MS,
  RETRY_MAX_JITTER_MS,
  computeTransientRetryDelayMs,
  getConfiguredAudioModel,
  getConfiguredAudioTimeoutMs,
  isTransientProviderHttpStatus,
  resetAudioRateLimitsForTests,
  resetAudioTranscriptionClientForTests,
  setAudioTranscriptionClientForTests,
  transcribeAudioClip,
} from '../src/services/audioTranscriptionService.js';

const FAKE_M4A_BYTES = Buffer.from([
  0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20,
  0x01, 0x02, 0x03, 0x04, 0x05, 0x06,
]);

const wrapGeminiTranscriptResponse = (transcript) => ({
  candidates: [
    {
      content: {
        parts: [{ text: JSON.stringify({ transcript }) }],
      },
    },
  ],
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

const withTestServer = async (userIdHeaderOrResolver, fn) => {
  const app = express();
  if (typeof userIdHeaderOrResolver === 'function') {
    app.use(userIdHeaderOrResolver);
  }
  app.use('/api/assistant', assistantRoutes);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
};

const postAudioMultipart = async (baseUrl, { fieldName = 'audio', bytes, mimeType, fileName = 'voice-note.m4a', omitFile = false } = {}) => {
  const form = new FormData();
  if (!omitFile) {
    const blob = new Blob([bytes], { type: mimeType });
    form.append(fieldName, blob, fileName);
  }
  const response = await fetch(`${baseUrl}/api/assistant/transcribe`, {
    method: 'POST',
    body: form,
  });
  const payload = await response.json();
  return { status: response.status, payload };
};

test('1. Valid audio transcription over POST /api/assistant/transcribe returns normalized transcript via mocked Gemini', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'secret-test-gemini-key-never-leak';
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  const capturedCalls = [];
  setAudioTranscriptionClientForTests(async (url, init) => {
    capturedCalls.push({
      url,
      method: init.method,
      headers: init.headers,
      body: JSON.parse(init.body),
    });
    return {
      ok: true,
      status: 200,
      json: async () =>
        wrapGeminiTranscriptResponse('  Suggest a smart casual navy office outfit  '),
    };
  });

  try {
    await withTestServer(
      (req, _res, next) => {
        req.userId = 'voice-user-1';
        next();
      },
      async (baseUrl) => {
        const res = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/x-m4a',
          fileName: 'prompt.m4a',
        });

        assert.equal(res.status, 200);
        assert.deepEqual(res.payload, {
          success: true,
          transcript: 'Suggest a smart casual navy office outfit',
        });

        assert.equal(capturedCalls.length, 1);
        const call = capturedCalls[0];
        assert.equal(
          call.url,
          `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_AUDIO_MODEL}:generateContent`
        );
        assert.equal(call.method, 'POST');
        assert.equal(call.headers['x-goog-api-key'], 'secret-test-gemini-key-never-leak');
        const inlinePart = call.body.contents[0].parts[0].inline_data;
        assert.equal(inlinePart.mime_type, 'audio/m4a');
        assert.equal(inlinePart.data, FAKE_M4A_BYTES.toString('base64'));
      }
    );
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('2. Parameterized audio MIME types normalize cleanly for Gemini inline_data', () => {
  assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
  assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/m4a');
  assert.equal(normalizeAudioMimeType('audio/mp4'), 'audio/mp4');
  assert.equal(normalizeAudioMimeType('audio/x-wav; charset=binary'), 'audio/wav');
  assert.equal(normalizeAudioMimeType('image/jpeg'), null);
  assert.equal(normalizeAudioMimeType('video/mp4'), null);
});

test('3. Unauthenticated request is rejected with 401 before invoking Gemini', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'secret-test-gemini-key';
  let providerCalled = false;
  setAudioTranscriptionClientForTests(async () => {
    providerCalled = true;
    return { ok: true, status: 200, json: async () => wrapGeminiTranscriptResponse('hi') };
  });

  try {
    // Route-level HTTP check without req.userId
    await withTestServer(null, async (baseUrl) => {
      const res = await postAudioMultipart(baseUrl, {
        bytes: FAKE_M4A_BYTES,
        mimeType: 'audio/mp4',
      });
      assert.equal(res.status, 401);
      assert.equal(res.payload.success, false);
      assert.equal(res.payload.code, 'AUTHENTICATION_REQUIRED');
    });

    // Direct controller check with blank userId
    const directRes = createMockRes();
    await transcribeAssistantAudio(
      { userId: '   ', file: { buffer: FAKE_M4A_BYTES, mimetype: 'audio/mp4' } },
      directRes
    );
    assert.equal(directRes.statusCode, 401);
    assert.equal(directRes.payload.code, 'AUTHENTICATION_REQUIRED');
    assert.equal(providerCalled, false);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
  }
});

test('4. Missing, wrong-field, empty, and corrupt zero-filled audio clips fail validation with 400', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'secret-test-gemini-key';
  let providerCalled = false;
  setAudioTranscriptionClientForTests(async () => {
    providerCalled = true;
    return { ok: true, status: 200, json: async () => wrapGeminiTranscriptResponse('hi') };
  });

  try {
    await withTestServer(
      (req, _res, next) => {
        req.userId = 'voice-user-2';
        next();
      },
      async (baseUrl) => {
        const missingRes = await postAudioMultipart(baseUrl, { omitFile: true });
        assert.equal(missingRes.status, 400);
        assert.equal(missingRes.payload.code, 'MISSING_AUDIO_FILE');

        const wrongFieldRes = await postAudioMultipart(baseUrl, {
          fieldName: 'file',
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(wrongFieldRes.status, 400);
        assert.equal(wrongFieldRes.payload.code, 'INVALID_AUDIO_UPLOAD');

        const emptyFileRes = await postAudioMultipart(baseUrl, {
          bytes: Buffer.alloc(0),
          mimeType: 'audio/mp4',
        });
        assert.equal(emptyFileRes.status, 400);
        assert.equal(emptyFileRes.payload.code, 'EMPTY_AUDIO_FILE');

        const zeroFilledRes = await postAudioMultipart(baseUrl, {
          bytes: Buffer.alloc(32, 0),
          mimeType: 'audio/mp4',
        });
        assert.equal(zeroFilledRes.status, 400);
        assert.equal(zeroFilledRes.payload.code, 'CORRUPT_AUDIO_FILE');
      }
    );
    assert.equal(providerCalled, false);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
  }
});

test('5. Unsupported MIME types reject with 415 and oversized files reject with 413 without hitting Gemini', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'secret-test-gemini-key';
  let providerCalled = false;
  setAudioTranscriptionClientForTests(async () => {
    providerCalled = true;
    return { ok: true, status: 200, json: async () => wrapGeminiTranscriptResponse('hi') };
  });

  try {
    await withTestServer(
      (req, _res, next) => {
        req.userId = 'voice-user-3';
        next();
      },
      async (baseUrl) => {
        for (const badMime of ['image/jpeg', 'text/plain', 'application/pdf', 'audio/midi']) {
          const badMimeRes = await postAudioMultipart(baseUrl, {
            bytes: FAKE_M4A_BYTES,
            mimeType: badMime,
            fileName: 'bad-upload.bin',
          });
          assert.equal(badMimeRes.status, 415);
          assert.equal(badMimeRes.payload.code, 'UNSUPPORTED_AUDIO_MIME');
        }

        const oversizedRes = await postAudioMultipart(baseUrl, {
          bytes: Buffer.alloc(MAX_AUDIO_BYTES + 1, 7),
          mimeType: 'audio/mp4',
          fileName: 'too-long.m4a',
        });
        assert.equal(oversizedRes.status, 413);
        assert.equal(oversizedRes.payload.code, 'AUDIO_TOO_LARGE');
      }
    );
    assert.equal(providerCalled, false);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
  }
});

test('6. Provider timeouts, HTTP errors, silent transcripts, missing key, and per-user rate limit fail safely without leaking secrets', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevTimeout = process.env.AUDIO_TIMEOUT_MS;
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  const capturedWarnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => capturedWarnings.push(JSON.stringify(args));

  try {
    // Missing GEMINI_API_KEY -> 503
    delete process.env.GEMINI_API_KEY;
    const unconfigured = await transcribeAudioClip({
      userId: 'voice-user-4',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(unconfigured.ok, false);
    assert.equal(unconfigured.statusCode, 503);
    assert.equal(unconfigured.code, 'TRANSCRIPTION_NOT_CONFIGURED');

    process.env.GEMINI_API_KEY = 'super-secret-do-not-expose-xyz';

    await withTestServer(
      (req, _res, next) => {
        req.userId = req.header('x-user-id') || 'voice-user-4';
        next();
      },
      async (baseUrl) => {
        // Timeout via AbortError -> 504
        setAudioTranscriptionClientForTests(async () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        });
        const timeoutRes = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(timeoutRes.status, 504);
        assert.equal(timeoutRes.payload.code, 'TRANSCRIPTION_TIMEOUT');

        // Upstream HTTP 500 -> 502 without leaking secret or raw provider body
        setAudioTranscriptionClientForTests(async () => ({
          ok: false,
          status: 500,
          json: async () => ({ error: { message: 'secret-leak-check' } }),
        }));
        const upstreamErrRes = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(upstreamErrRes.status, 502);
        assert.equal(upstreamErrRes.payload.code, 'TRANSCRIPTION_PROVIDER_HTTP_ERROR');

        // Upstream 429 -> 429
        setAudioTranscriptionClientForTests(async () => ({
          ok: false,
          status: 429,
          json: async () => ({}),
        }));
        const upstream429Res = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(upstream429Res.status, 429);
        assert.equal(upstream429Res.payload.code, 'TRANSCRIPTION_UPSTREAM_RATE_LIMIT');

        // Empty speech -> 422 NO_SPEECH_DETECTED
        setAudioTranscriptionClientForTests(async () => ({
          ok: true,
          status: 200,
          json: async () => wrapGeminiTranscriptResponse('   '),
        }));
        const emptySpeechRes = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(emptySpeechRes.status, 422);
        assert.equal(emptySpeechRes.payload.code, 'NO_SPEECH_DETECTED');

        // Malformed JSON output -> 502
        setAudioTranscriptionClientForTests(async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'not-json' }] } }],
          }),
        }));
        const malformedRes = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
        });
        assert.equal(malformedRes.status, 502);
        assert.equal(malformedRes.payload.code, 'MALFORMED_TRANSCRIPTION_RESPONSE');

        const serializedAll = JSON.stringify({
          timeoutRes,
          upstreamErrRes,
          upstream429Res,
          emptySpeechRes,
          malformedRes,
          capturedWarnings,
        });
        assert.equal(
          serializedAll.includes('super-secret-do-not-expose-xyz'),
          false
        );
      }
    );

    // Per-user rate limiter kicks in after AUDIO_RATE_LIMIT.maxRequests
    resetAudioRateLimitsForTests();
    setAudioTranscriptionClientForTests(async () => ({
      ok: true,
      status: 200,
      json: async () => wrapGeminiTranscriptResponse('hello'),
    }));
    for (let i = 0; i < AUDIO_RATE_LIMIT.maxRequests; i += 1) {
      const okAttempt = await transcribeAudioClip({
        userId: 'rate-limit-user',
        audioBuffer: FAKE_M4A_BYTES,
        mimeType: 'audio/mp4',
      });
      assert.equal(okAttempt.ok, true);
    }
    const blockedAttempt = await transcribeAudioClip({
      userId: 'rate-limit-user',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(blockedAttempt.ok, false);
    assert.equal(blockedAttempt.statusCode, 429);
    assert.equal(blockedAttempt.code, 'TRANSCRIPTION_RATE_LIMITED');
  } finally {
    console.warn = originalWarn;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevTimeout === undefined) delete process.env.AUDIO_TIMEOUT_MS;
    else process.env.AUDIO_TIMEOUT_MS = prevTimeout;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('7. Gemini 404 JSON error logs sanitized/length-limited error.message, error.status, and error.code without leaking secrets, audio, or raw body to clients or logs', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const fakeKey = 'AIzaTestSecretKey1234567890ABCDEF';
  process.env.GEMINI_API_KEY = fakeKey;
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  const loggedRecords = [];
  const originalWarn = console.warn;
  console.warn = (...args) => loggedRecords.push(args);

  const longSuffix = 'x'.repeat(240);
  setAudioTranscriptionClientForTests(async () => ({
    ok: false,
    status: 404,
    json: async () => ({
      error: {
        code: 404,
        status: 'NOT_FOUND',
        message: `Model error for ?key=${fakeKey} and ${fakeKey}: path missing ${longSuffix}`,
        details: [{ sensitiveRawField: 'should-never-be-logged' }],
      },
    }),
  }));

  try {
    await withTestServer(
      (req, _res, next) => {
        req.userId = 'voice-diag-404';
        next();
      },
      async (baseUrl) => {
        const res = await postAudioMultipart(baseUrl, {
          bytes: FAKE_M4A_BYTES,
          mimeType: 'audio/mp4',
          fileName: '/private/user/recording-secret.m4a',
        });

        assert.equal(res.status, 502);
        assert.deepEqual(res.payload, {
          success: false,
          code: 'TRANSCRIPTION_PROVIDER_HTTP_ERROR',
          message:
            'Voice transcription service returned an upstream error. Please try again or type your prompt.',
        });

        assert.equal(loggedRecords.length, 1);
        const [prefix, meta] = loggedRecords[0];
        assert.equal(prefix, '[vybe:voice]');
        assert.equal(meta.statusCode, 404);
        assert.equal(meta.providerCode, 404);
        assert.equal(meta.providerStatus, 'NOT_FOUND');
        assert.equal(typeof meta.providerMessage, 'string');
        assert.equal(meta.providerMessage.length <= MAX_PROVIDER_ERROR_MESSAGE_CHARS, true);
        assert.equal(meta.providerMessage.endsWith('...'), true);

        const serializedLogs = JSON.stringify(loggedRecords);
        assert.equal(serializedLogs.includes(fakeKey), false);
        assert.equal(serializedLogs.includes('sensitiveRawField'), false);
        assert.equal(serializedLogs.includes('should-never-be-logged'), false);
        assert.equal(serializedLogs.includes(FAKE_M4A_BYTES.toString('base64')), false);
        assert.equal(serializedLogs.includes('/private/user/recording-secret.m4a'), false);
      }
    );
  } finally {
    console.warn = originalWarn;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('8. Malformed, empty, or unexpected provider error bodies never throw secondary exceptions', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'secret-test-key-malformed';
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  const loggedRecords = [];
  const originalWarn = console.warn;
  console.warn = (...args) => loggedRecords.push(args);

  const malformedResponses = [
    {
      ok: false,
      status: 404,
      json: async () => {
        throw new SyntaxError('Unexpected token < in JSON');
      },
    },
    { ok: false, status: 500, json: async () => null },
    { ok: false, status: 502, json: async () => ['unexpected-array'] },
    { ok: false, status: 503, json: async () => ({ error: 'not-an-object' }) },
    { ok: false, status: 500 },
  ];

  try {
    for (const badResponse of malformedResponses) {
      setAudioTranscriptionClientForTests(async () => badResponse);
      const result = await transcribeAudioClip({
        userId: 'voice-diag-malformed',
        audioBuffer: FAKE_M4A_BYTES,
        mimeType: 'audio/mp4',
      });

      const expectedStatus = badResponse.status === 503 ? 503 : 502;
      const expectedCode =
        badResponse.status === 503
          ? 'TRANSCRIPTION_PROVIDER_UNAVAILABLE'
          : 'TRANSCRIPTION_PROVIDER_HTTP_ERROR';
      assert.equal(result.ok, false);
      assert.equal(result.statusCode, expectedStatus);
      assert.equal(result.code, expectedCode);
    }

    assert.equal(loggedRecords.length, malformedResponses.length);
    for (const [idx, [prefix, meta]] of loggedRecords.entries()) {
      assert.equal(prefix, '[vybe:voice]');
      assert.equal(
        meta.code,
        malformedResponses[idx].status === 503
          ? 'TRANSCRIPTION_PROVIDER_UNAVAILABLE'
          : 'TRANSCRIPTION_PROVIDER_HTTP_ERROR'
      );
      assert.equal(meta.providerMessage, undefined);
      assert.equal(meta.providerStatus, undefined);
      assert.equal(meta.providerCode, undefined);
    }
  } finally {
    console.warn = originalWarn;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('9. Audio model defaults to gemini-3.5-flash-lite when unset and honors explicit GEMINI_AUDIO_MODEL override', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.GEMINI_AUDIO_MODEL;
  process.env.GEMINI_API_KEY = 'secret-test-model-check';
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  const requestedUrls = [];
  setAudioTranscriptionClientForTests(async (url) => {
    requestedUrls.push(url);
    return {
      ok: true,
      status: 200,
      json: async () => wrapGeminiTranscriptResponse('ok'),
    };
  });

  try {
    delete process.env.GEMINI_AUDIO_MODEL;
    assert.equal(DEFAULT_AUDIO_MODEL, 'gemini-3.5-flash-lite');
    assert.equal(getConfiguredAudioModel(), 'gemini-3.5-flash-lite');

    const defaultRes = await transcribeAudioClip({
      userId: 'voice-model-default',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(defaultRes.ok, true);

    process.env.GEMINI_AUDIO_MODEL = '   ';
    assert.equal(getConfiguredAudioModel(), 'gemini-3.5-flash-lite');

    process.env.GEMINI_AUDIO_MODEL = '  gemini-3.5-flash  ';
    assert.equal(getConfiguredAudioModel(), 'gemini-3.5-flash');

    const overrideRes = await transcribeAudioClip({
      userId: 'voice-model-override',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(overrideRes.ok, true);

    assert.deepEqual(requestedUrls, [
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    ]);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevModel === undefined) delete process.env.GEMINI_AUDIO_MODEL;
    else process.env.GEMINI_AUDIO_MODEL = prevModel;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('10. Slow/stalled provider triggers AbortController 504 TRANSCRIPTION_TIMEOUT, defaults to 25000ms, and tightens anti-hallucination prompt', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevTimeout = process.env.AUDIO_TIMEOUT_MS;
  process.env.GEMINI_API_KEY = 'secret-test-timeout-check';
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  let sawAbortedSignal = false;
  let capturedSystemPrompt = '';

  try {
    delete process.env.AUDIO_TIMEOUT_MS;
    assert.equal(DEFAULT_AUDIO_TIMEOUT_MS, 25000);
    assert.equal(getConfiguredAudioTimeoutMs(), 25000);

    // Explicitly set AUDIO_TIMEOUT_MS=1000 (minimum clamped bound) and simulate hung fetch
    process.env.AUDIO_TIMEOUT_MS = '1000';
    assert.equal(getConfiguredAudioTimeoutMs(), 1000);

    setAudioTranscriptionClientForTests((_url, init) => {
      const parsed = JSON.parse(init.body);
      capturedSystemPrompt = parsed.system_instruction?.parts?.[0]?.text || '';
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          sawAbortedSignal = true;
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    });

    const timeoutResult = await transcribeAudioClip({
      userId: 'voice-timeout-real-timer',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });

    assert.equal(sawAbortedSignal, true);
    assert.equal(timeoutResult.ok, false);
    assert.equal(timeoutResult.statusCode, 504);
    assert.equal(timeoutResult.code, 'TRANSCRIPTION_TIMEOUT');
    assert.match(capturedSystemPrompt, /do not guess, invent, or hallucinate/i);

    // Subsequent valid speech transcription succeeds cleanly after timeout recovery
    process.env.AUDIO_TIMEOUT_MS = '25000';
    setAudioTranscriptionClientForTests(async () => ({
      ok: true,
      status: 200,
      json: async () => wrapGeminiTranscriptResponse('Find a casual linen shirt for summer'),
    }));

    const recoveryResult = await transcribeAudioClip({
      userId: 'voice-timeout-real-timer',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(recoveryResult.ok, true);
    assert.equal(recoveryResult.transcript, 'Find a casual linen shirt for summer');
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevTimeout === undefined) delete process.env.AUDIO_TIMEOUT_MS;
    else process.env.AUDIO_TIMEOUT_MS = prevTimeout;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

test('11. Bounded transient 503 retry succeeds once, returns 503 unavailable on double 503, skips permanent errors, and cancels cleanly during retry delay', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevTimeout = process.env.AUDIO_TIMEOUT_MS;
  process.env.GEMINI_API_KEY = 'secret-test-retry-check';
  delete process.env.AUDIO_TIMEOUT_MS;
  resetAudioRateLimitsForTests();
  resetAudioTranscriptionClientForTests();

  try {
    assert.equal(MAX_TRANSIENT_PROVIDER_RETRIES, 1);
    assert.equal(RETRY_BASE_DELAY_MS, 1000);
    assert.equal(isTransientProviderHttpStatus(503), true);
    assert.equal(isTransientProviderHttpStatus(404), false);
    assert.equal(isTransientProviderHttpStatus(400), false);
    assert.equal(isTransientProviderHttpStatus(401), false);
    assert.equal(isTransientProviderHttpStatus(429), false);

    const lowDelay = computeTransientRetryDelayMs(() => 0);
    const highDelay = computeTransientRetryDelayMs(() => 0.99);
    assert.equal(lowDelay, RETRY_BASE_DELAY_MS);
    assert.ok(highDelay >= RETRY_BASE_DELAY_MS && highDelay < RETRY_BASE_DELAY_MS + RETRY_MAX_JITTER_MS);

    // 1. First 503 followed by successful 200 retry after ~1s + jitter
    let attemptCount = 0;
    const timestamps = [];
    setAudioTranscriptionClientForTests(async () => {
      attemptCount += 1;
      timestamps.push(Date.now());
      if (attemptCount === 1) {
        return {
          ok: false,
          status: 503,
          json: async () => ({
            error: {
              code: 503,
              status: 'UNAVAILABLE',
              message: 'This model is currently experiencing high demand.',
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => wrapGeminiTranscriptResponse('Show me smart office looks'),
      };
    });

    const recovered = await transcribeAudioClip({
      userId: 'voice-retry-success',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(attemptCount, 2);
    assert.equal(recovered.ok, true);
    assert.equal(recovered.transcript, 'Show me smart office looks');
    assert.ok(timestamps[1] - timestamps[0] >= 900);

    // 2. Two consecutive 503 UNAVAILABLE responses stop at 1 retry and return distinct 503 error
    let double503Attempts = 0;
    setAudioTranscriptionClientForTests(async () => {
      double503Attempts += 1;
      return {
        ok: false,
        status: 503,
        json: async () => ({
          error: {
            code: 503,
            status: 'UNAVAILABLE',
            message: 'Model experiencing high demand.',
          },
        }),
      };
    });

    const failedUnavailable = await transcribeAudioClip({
      userId: 'voice-double-503',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(double503Attempts, 2);
    assert.equal(failedUnavailable.ok, false);
    assert.equal(failedUnavailable.statusCode, 503);
    assert.equal(failedUnavailable.code, 'TRANSCRIPTION_PROVIDER_UNAVAILABLE');
    assert.equal(
      failedUnavailable.reason,
      'Voice service is busy right now. Please try again in a moment.'
    );

    // 3. Permanent errors (400, 401, 404, 429) never retry
    for (const permanentStatus of [400, 401, 404, 429]) {
      let permCalls = 0;
      setAudioTranscriptionClientForTests(async () => {
        permCalls += 1;
        return { ok: false, status: permanentStatus, json: async () => ({}) };
      });
      const permRes = await transcribeAudioClip({
        userId: `voice-perm-${permanentStatus}`,
        audioBuffer: FAKE_M4A_BYTES,
        mimeType: 'audio/mp4',
      });
      assert.equal(permRes.ok, false);
      assert.equal(permCalls, 1, `Expected zero retries for HTTP ${permanentStatus}`);
    }

    // 4. Overall deadline & caller signal cancellation abort cleanly during retry delay
    process.env.AUDIO_TIMEOUT_MS = '1200';
    let abortRetryCalls = 0;
    setAudioTranscriptionClientForTests(async () => {
      abortRetryCalls += 1;
      // Delay initial 503 response slightly (400ms) so remaining budget (<1s retry) skips doomed retry
      await new Promise((r) => setTimeout(r, 400));
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: { code: 503, status: 'UNAVAILABLE' } }),
      };
    });
    const deadlineRes = await transcribeAudioClip({
      userId: 'voice-retry-deadline',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
    });
    assert.equal(abortRetryCalls, 1);
    assert.equal(deadlineRes.ok, false);
    assert.equal(deadlineRes.statusCode, 503);
    assert.equal(deadlineRes.code, 'TRANSCRIPTION_PROVIDER_UNAVAILABLE');

    // Verify caller AbortSignal mid-wait cancels retry delay immediately without launching 2nd attempt
    delete process.env.AUDIO_TIMEOUT_MS;
    const cancelController = new AbortController();
    let midWaitCalls = 0;
    setAudioTranscriptionClientForTests(async () => {
      midWaitCalls += 1;
      return {
        ok: false,
        status: 503,
        json: async () => ({ error: { code: 503, status: 'UNAVAILABLE' } }),
      };
    });
    const cancelTimer = setTimeout(() => cancelController.abort(), 150);
    const tCancelStart = Date.now();
    const abortedMidWait = await transcribeAudioClip({
      userId: 'voice-retry-midwait-abort',
      audioBuffer: FAKE_M4A_BYTES,
      mimeType: 'audio/mp4',
      signal: cancelController.signal,
    });
    clearTimeout(cancelTimer);
    assert.equal(midWaitCalls, 1);
    assert.ok(Date.now() - tCancelStart < 600);
    assert.equal(abortedMidWait.ok, false);
    assert.equal(abortedMidWait.statusCode, 504);
    assert.equal(abortedMidWait.code, 'TRANSCRIPTION_TIMEOUT');
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevTimeout === undefined) delete process.env.AUDIO_TIMEOUT_MS;
    else process.env.AUDIO_TIMEOUT_MS = prevTimeout;
    resetAudioTranscriptionClientForTests();
    resetAudioRateLimitsForTests();
  }
});

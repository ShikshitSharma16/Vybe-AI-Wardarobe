import { createUserWindowRateLimiter } from './llmStylingService.js';
import { extractGeminiTextFromResponse } from './visionStylingService.js';
import {
  MAX_AUDIO_BYTES,
  normalizeAudioMimeType,
} from '../middleware/uploadMiddleware.js';

export const DEFAULT_AUDIO_PROVIDER = 'gemini';
export const DEFAULT_AUDIO_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_AUDIO_TIMEOUT_MS = 15000;
export const MAX_TRANSCRIPT_CHARS = 1000;
export const MAX_PROVIDER_ERROR_MESSAGE_CHARS = 180;
export const MAX_PROVIDER_STATUS_CHARS = 64;
export const AUDIO_RATE_LIMIT = { maxRequests: 15, windowMs: 60_000 };

const audioRateLimiter = createUserWindowRateLimiter(AUDIO_RATE_LIMIT);
let testAudioClient = null;

export const getConfiguredAudioModel = () =>
  String(process.env.GEMINI_AUDIO_MODEL || '').trim() || DEFAULT_AUDIO_MODEL;

export const getConfiguredAudioTimeoutMs = () => {
  const raw = Number(process.env.AUDIO_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 1000 && raw <= 60000) {
    return Math.round(raw);
  }
  return DEFAULT_AUDIO_TIMEOUT_MS;
};

export const setAudioTranscriptionClientForTests = (client) => {
  testAudioClient = client || null;
};

export const resetAudioTranscriptionClientForTests = () => {
  testAudioClient = null;
};

export const resetAudioRateLimitsForTests = () => {
  audioRateLimiter.reset();
};

const AUDIO_TRANSCRIPTION_SYSTEM_INSTRUCTION =
  'You are a strict speech-to-text transcription engine for a wardrobe styling assistant. ' +
  'Transcribe the spoken user audio verbatim into plain text without adding commentary, styling advice, prefixes, or speaker labels. ' +
  'If the recording contains no intelligible speech, set transcript to an empty string. Return valid JSON matching the schema.';

const AUDIO_TRANSCRIPTION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
  },
  required: ['transcript'],
};

const sanitizeProviderMessage = (rawMessage, apiKey = '') => {
  if (typeof rawMessage !== 'string') return null;

  let cleaned = rawMessage
    .replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  if (apiKey && apiKey.length >= 6) {
    cleaned = cleaned.split(apiKey).join('[REDACTED]');
  }

  cleaned = cleaned
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/Bearer\s+[0-9A-Za-z._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, '[REDACTED]')
    .replace(/\bsk-[0-9A-Za-z_-]{16,}\b/g, '[REDACTED]');

  if (cleaned.length > MAX_PROVIDER_ERROR_MESSAGE_CHARS) {
    return `${cleaned.slice(0, MAX_PROVIDER_ERROR_MESSAGE_CHARS - 3)}...`;
  }
  return cleaned;
};

const extractSanitizedGeminiError = async (response, apiKey = '') => {
  try {
    if (!response || typeof response.json !== 'function') {
      return {};
    }
    const payload = await response.json();
    const errObj =
      payload && typeof payload === 'object' && !Array.isArray(payload)
        ? payload.error
        : null;
    if (!errObj || typeof errObj !== 'object' || Array.isArray(errObj)) {
      return {};
    }

    const providerCode =
      typeof errObj.code === 'number' && Number.isFinite(errObj.code)
        ? errObj.code
        : null;
    const providerStatus =
      typeof errObj.status === 'string' && errObj.status.trim()
        ? errObj.status.trim().slice(0, MAX_PROVIDER_STATUS_CHARS)
        : null;
    const providerMessage = sanitizeProviderMessage(errObj.message, apiKey);

    return {
      ...(providerCode !== null ? { providerCode } : {}),
      ...(providerStatus ? { providerStatus } : {}),
      ...(providerMessage ? { providerMessage } : {}),
    };
  } catch {
    return {};
  }
};

const buildControlledAudioFailure = ({
  statusCode,
  code,
  reason,
  upstreamStatus = null,
  providerDiagnostics = {},
}) => {
  console.warn('[vybe:voice]', {
    operation: 'transcribeAudioClip',
    provider: DEFAULT_AUDIO_PROVIDER,
    code,
    ...(upstreamStatus !== null ? { statusCode: upstreamStatus } : {}),
    ...providerDiagnostics,
  });

  return {
    ok: false,
    statusCode,
    code,
    reason,
  };
};

/**
 * Validates audio MIME allowlist, non-empty size bounds, and non-zero payload content
 * before any outbound provider request is made.
 */
export const validateAudioUploadBuffer = (audioBuffer, mimeType) => {
  const normalizedMime = normalizeAudioMimeType(mimeType);
  if (!normalizedMime) {
    return {
      ok: false,
      statusCode: 415,
      code: 'UNSUPPORTED_AUDIO_MIME',
      reason:
        'Unsupported audio format. Allowed formats: M4A, MP4, AAC, MP3, WAV, WebM, OGG, FLAC, AIFF.',
    };
  }

  if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      code: 'EMPTY_AUDIO_FILE',
      reason: 'Uploaded audio clip is empty.',
    };
  }

  if (audioBuffer.length > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      statusCode: 413,
      code: 'AUDIO_TOO_LARGE',
      reason: 'Audio recording exceeds the 4 MB size limit.',
    };
  }

  if (audioBuffer.length < 4) {
    return {
      ok: false,
      statusCode: 400,
      code: 'CORRUPT_AUDIO_FILE',
      reason: 'Uploaded audio clip appears corrupted or incomplete.',
    };
  }

  const sampleSlice = audioBuffer.subarray(0, Math.min(64, audioBuffer.length));
  if (sampleSlice.every((byte) => byte === 0)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'CORRUPT_AUDIO_FILE',
      reason: 'Uploaded audio data appears blank or corrupted.',
    };
  }

  return {
    ok: true,
    mimeType: normalizedMime,
    byteLength: audioBuffer.length,
  };
};

/**
 * Sends a single in-memory audio clip to Gemini generateContent for verbatim speech transcription.
 * Audio bytes and raw provider payloads are never persisted or written to logs.
 */
export const transcribeAudioClip = async ({
  userId,
  audioBuffer,
  mimeType,
  clientOverride = null,
}) => {
  const authenticatedUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!authenticatedUserId) {
    return buildControlledAudioFailure({
      statusCode: 401,
      code: 'AUTHENTICATION_REQUIRED',
      reason: 'Authenticated user context is required for voice audio transcription.',
    });
  }

  const audioCheck = validateAudioUploadBuffer(audioBuffer, mimeType);
  if (!audioCheck.ok) {
    return buildControlledAudioFailure({
      statusCode: audioCheck.statusCode,
      code: audioCheck.code,
      reason: audioCheck.reason,
    });
  }

  const activeClient = clientOverride || testAudioClient;
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!activeClient && !apiKey) {
    return buildControlledAudioFailure({
      statusCode: 503,
      code: 'TRANSCRIPTION_NOT_CONFIGURED',
      reason: 'Voice transcription is not configured on this server.',
    });
  }

  const rateCheck = audioRateLimiter.check(authenticatedUserId);
  if (!rateCheck.allowed) {
    return buildControlledAudioFailure({
      statusCode: 429,
      code: 'TRANSCRIPTION_RATE_LIMITED',
      reason: 'Too many voice transcription requests. Please wait a moment and try again.',
    });
  }

  const model = getConfiguredAudioModel();
  const timeoutMs = getConfiguredAudioTimeoutMs();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const requestBody = {
    system_instruction: {
      parts: [{ text: AUDIO_TRANSCRIPTION_SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: audioCheck.mimeType,
              data: audioBuffer.toString('base64'),
            },
          },
          {
            text: 'Transcribe the spoken words in this audio clip accurately as plain text inside the transcript field.',
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: AUDIO_TRANSCRIPTION_RESPONSE_SCHEMA,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let responseJson = null;

    if (activeClient && typeof activeClient.generateContent === 'function') {
      responseJson = await activeClient.generateContent(requestBody, {
        endpoint,
        model,
        signal: controller.signal,
      });
    } else {
      const fetchFn =
        typeof activeClient === 'function'
          ? activeClient
          : activeClient?.fetch || globalThis.fetch;

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const providerDiagnostics = await extractSanitizedGeminiError(
          response,
          apiKey
        );
        if (response.status === 429) {
          return buildControlledAudioFailure({
            statusCode: 429,
            code: 'TRANSCRIPTION_UPSTREAM_RATE_LIMIT',
            reason:
              'Voice transcription quota is temporarily busy. Please try again in a moment.',
            upstreamStatus: 429,
            providerDiagnostics,
          });
        }

        return buildControlledAudioFailure({
          statusCode: 502,
          code: 'TRANSCRIPTION_PROVIDER_HTTP_ERROR',
          reason:
            'Voice transcription service returned an upstream error. Please try again or type your prompt.',
          upstreamStatus: response.status,
          providerDiagnostics,
        });
      }

      responseJson = await response.json();
    }

    const rawText = extractGeminiTextFromResponse(responseJson);
    if (!rawText) {
      return buildControlledAudioFailure({
        statusCode: 502,
        code: 'EMPTY_TRANSCRIPTION_RESPONSE',
        reason: 'Voice transcription service returned an empty response. Please try again.',
      });
    }

    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return buildControlledAudioFailure({
        statusCode: 502,
        code: 'MALFORMED_TRANSCRIPTION_RESPONSE',
        reason: 'Voice transcription service returned an invalid response. Please try again.',
      });
    }

    if (!parsed || typeof parsed.transcript !== 'string') {
      return buildControlledAudioFailure({
        statusCode: 502,
        code: 'MALFORMED_TRANSCRIPTION_RESPONSE',
        reason: 'Voice transcription response missed the expected transcript field.',
      });
    }

    const transcript = parsed.transcript.trim().slice(0, MAX_TRANSCRIPT_CHARS);
    if (!transcript) {
      return buildControlledAudioFailure({
        statusCode: 422,
        code: 'NO_SPEECH_DETECTED',
        reason: 'No clear speech was detected in the recording. Please try speaking again.',
      });
    }

    return {
      ok: true,
      transcript,
    };
  } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      return buildControlledAudioFailure({
        statusCode: 504,
        code: 'TRANSCRIPTION_TIMEOUT',
        reason: 'Voice transcription timed out. Please try a shorter recording or type your request.',
      });
    }

    const upstreamStatus = error?.status ?? error?.statusCode;
    if (upstreamStatus === 429) {
      return buildControlledAudioFailure({
        statusCode: 429,
        code: 'TRANSCRIPTION_UPSTREAM_RATE_LIMIT',
        reason: 'Voice transcription quota is temporarily busy. Please try again in a moment.',
        upstreamStatus: 429,
      });
    }

    return buildControlledAudioFailure({
      statusCode: 502,
      code: 'TRANSCRIPTION_NETWORK_ERROR',
      reason: 'Voice transcription service could not be reached. Please try again or type your request.',
      upstreamStatus: typeof upstreamStatus === 'number' ? upstreamStatus : null,
    });
  } finally {
    clearTimeout(timer);
  }
};

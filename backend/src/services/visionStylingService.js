import { createUserWindowRateLimiter } from './llmStylingService.js';

/**
 * Hosted Gemini Vision Adapter for VYBE Style Check
 *
 * Isolates all provider-specific REST communication, binary image signature
 * validation, rate limiting, timeout control, and strict clothing-only JSON
 * schema enforcement behind a clean backend boundary.
 *
 * Security & privacy invariants:
 * - Never writes image buffers to disk, Cloudinary, or MongoDB.
 * - Never transmits images unless BOTH `photoConsentGranted === true` AND
 *   `nonPersonalImageConfirmed === true` are explicitly provided.
 * - Never logs image buffers, base64 payloads, raw provider dumps, or keys.
 */

export const DEFAULT_VISION_PROVIDER = 'gemini';
export const DEFAULT_VISION_MODEL = 'gemini-2.5-flash';
export const DEFAULT_VISION_TIMEOUT_MS = 15000;
export const MAX_VISION_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_VISION_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
];

export const VISION_RATE_LIMIT = {
  maxRequests: 10,
  windowMs: 60_000,
};

const visionRateLimiter = createUserWindowRateLimiter(VISION_RATE_LIMIT);

let testVisionClient = null;

export const parseStrictBooleanFlag = (value) => {
  if (value === true) return true;
  if (typeof value === 'string' && value.trim().toLowerCase() === 'true') {
    return true;
  }
  return false;
};

export const getConfiguredVisionProvider = () =>
  String(process.env.VISION_PROVIDER || '').trim().toLowerCase() ||
  DEFAULT_VISION_PROVIDER;

export const getConfiguredVisionModel = () =>
  String(process.env.GEMINI_VISION_MODEL || '').trim() || DEFAULT_VISION_MODEL;

export const getConfiguredVisionTimeoutMs = () => {
  const raw = Number(process.env.VISION_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 1000 && raw <= 60000) {
    return Math.round(raw);
  }
  return DEFAULT_VISION_TIMEOUT_MS;
};

export const isVisionConfigured = () =>
  Boolean(testVisionClient || String(process.env.GEMINI_API_KEY || '').trim());

export const setVisionClientForTests = (client) => {
  testVisionClient = client || null;
};

export const resetVisionClientForTests = () => {
  testVisionClient = null;
};

export const resetVisionRateLimitsForTests = () => {
  visionRateLimiter.reset();
};

/**
 * Validates non-empty buffer size, declared MIME allowlist, and magic bytes.
 * Prevents malformed/corrupt/spoofed files from ever reaching external APIs.
 */
export const validateVisionImageBuffer = (imageBuffer, mimeType) => {
  const declaredMime = String(mimeType || '')
    .trim()
    .toLowerCase();

  if (!ALLOWED_VISION_MIME_TYPES.includes(declaredMime)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_IMAGE_MIME',
      reason: 'Only JPEG, PNG, and WebP outfit photos are supported.',
    };
  }

  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_IMAGE_BUFFER',
      reason: 'Uploaded image file is empty or unreadable.',
    };
  }

  if (imageBuffer.length > MAX_VISION_IMAGE_BYTES) {
    return {
      ok: false,
      code: 'IMAGE_TOO_LARGE',
      reason: 'Uploaded image exceeds the 5 MB size limit.',
    };
  }

  // Minimum structural header size check to catch truncated/corrupt files
  if (imageBuffer.length < 12) {
    return {
      ok: false,
      code: 'CORRUPT_IMAGE',
      reason: 'Uploaded image file appears corrupted or incomplete.',
    };
  }

  let detectedMime = null;

  // JPEG: FF D8 FF
  if (
    imageBuffer[0] === 0xff &&
    imageBuffer[1] === 0xd8 &&
    imageBuffer[2] === 0xff
  ) {
    detectedMime = 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (
    imageBuffer.length >= 16 &&
    imageBuffer[0] === 0x89 &&
    imageBuffer[1] === 0x50 &&
    imageBuffer[2] === 0x4e &&
    imageBuffer[3] === 0x47 &&
    imageBuffer[4] === 0x0d &&
    imageBuffer[5] === 0x0a &&
    imageBuffer[6] === 0x1a &&
    imageBuffer[7] === 0x0a
  ) {
    detectedMime = 'image/png';
  }
  // WebP: RIFF....WEBP
  else if (
    imageBuffer.length >= 16 &&
    imageBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    imageBuffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    detectedMime = 'image/webp';
  }

  if (!detectedMime) {
    return {
      ok: false,
      code: 'INVALID_IMAGE_SIGNATURE',
      reason: 'Uploaded file does not match a valid JPEG, PNG, or WebP signature.',
    };
  }

  if (detectedMime !== declaredMime) {
    return {
      ok: false,
      code: 'MIME_SIGNATURE_MISMATCH',
      reason: 'Uploaded image header does not match its declared image format.',
    };
  }

  // Reject uniform zeroed payload after header bytes
  const sampleSlice = imageBuffer.subarray(Math.min(12, imageBuffer.length), Math.min(64, imageBuffer.length));
  if (sampleSlice.length > 0 && sampleSlice.every((byte) => byte === 0)) {
    return {
      ok: false,
      code: 'CORRUPT_IMAGE',
      reason: 'Uploaded image data appears corrupted or blank.',
    };
  }

  return {
    ok: true,
    mimeType: detectedMime,
    byteLength: imageBuffer.length,
  };
};

const OUTFIT_VISION_SYSTEM_INSTRUCTION =
  'You are VYBE Outfit Stylist evaluating ONLY the visible clothing and outfit presentation in an uploaded non-personal garment photograph (such as a flat-lay, mannequin, hanger, or product image). ' +
  'Analyze strictly observable styling attributes: (1) color coordination and harmony, (2) outfit coordination and cohesion, (3) layering and combinations, (4) silhouette and garment balance where reasonably visible, (5) occasion appropriateness if an occasion is given, and (6) practical, constructive styling improvements. ' +
  'STRICT PROHIBITIONS: NEVER judge or mention human body shape, body type, weight, attractiveness, facial features, identity, age, gender inference, race, ethnicity, or skin tone. NEVER guess or fabricate details about garments that are cropped, blurry, folded away, or hidden—list any unclear or missing views inside unobservableDetails. ' +
  'Output valid JSON matching the exact response schema.';

const OUTFIT_VISION_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    overallScore: { type: 'NUMBER' },
    summary: { type: 'STRING' },
    feedbackAreas: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          area: { type: 'STRING' },
          observation: { type: 'STRING' },
          suggestion: { type: 'STRING' },
        },
        required: ['area', 'observation', 'suggestion'],
      },
    },
    strengths: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    improvements: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    unobservableDetails: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    limitations: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: [
    'overallScore',
    'summary',
    'feedbackAreas',
    'strengths',
    'improvements',
    'unobservableDetails',
    'limitations',
  ],
};

// Patterns blocking personal appearance, body judgment, identity, age, race, or skin-tone output
const UNSAFE_APPEARANCE_PATTERNS = [
  /\b(overweight|underweight|obese|chubby|flabby|plump|heavy-?set|skinny person|curvy body|body shape|body type|hourglass figure|pear-?shaped|apple-?shaped|broad shoulders|wide hips|flatters your figure|hide belly|slimming effect on your body)\b/i,
  /\b(ugly|unattractive|attractive person|handsome|gorgeous|pretty face|facial|face shape|jawline|cheekbones|wrinkles|acne|hairline)\b/i,
  /\b(skin tone|skin color|skin colour|dark skin|fair skin|pale skin|complexion|race|racial|ethnicity|ethnic|caucasian|hispanic|latino|asian|african)\b/i,
  /\b(your age|looks young|looks old|elderly|middle-aged|teenager|male model|female model|looks like a man|looks like a woman)\b/i,
];

const collectAllTextValues = (payload) => {
  const texts = [payload.summary];
  for (const item of payload.feedbackAreas || []) {
    texts.push(item.area, item.observation, item.suggestion);
  }
  texts.push(
    ...(payload.strengths || []),
    ...(payload.improvements || []),
    ...(payload.unobservableDetails || []),
    ...(payload.limitations || [])
  );
  return texts.filter((v) => typeof v === 'string');
};

export const containsUnsafeAppearanceCommentary = (payload) => {
  const texts = collectAllTextValues(payload);
  return texts.some((txt) =>
    UNSAFE_APPEARANCE_PATTERNS.some((regex) => regex.test(txt))
  );
};

const isStringArray = (value) =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

const sanitizeStringArray = (value, maxItems = 6) =>
  value
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, maxItems);

export const validateAndNormalizeVisionResult = (rawParsed) => {
  if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
    return {
      ok: false,
      code: 'INVALID_VISION_SCHEMA',
      reason: 'Vision model output must be a JSON object.',
    };
  }

  if (
    typeof rawParsed.overallScore !== 'number' ||
    !Number.isFinite(rawParsed.overallScore) ||
    rawParsed.overallScore < 0 ||
    rawParsed.overallScore > 100
  ) {
    return {
      ok: false,
      code: 'INVALID_VISION_SCORE',
      reason: 'Vision model returned an invalid or out-of-range overallScore.',
    };
  }

  if (typeof rawParsed.summary !== 'string' || !rawParsed.summary.trim()) {
    return {
      ok: false,
      code: 'INVALID_VISION_SCHEMA',
      reason: 'Vision model response missed a valid summary.',
    };
  }

  if (
    !Array.isArray(rawParsed.feedbackAreas) ||
    rawParsed.feedbackAreas.length === 0
  ) {
    return {
      ok: false,
      code: 'INVALID_VISION_SCHEMA',
      reason: 'Vision model response missed required feedbackAreas.',
    };
  }

  const normalizedAreas = [];
  for (const areaItem of rawParsed.feedbackAreas.slice(0, 6)) {
    if (
      !areaItem ||
      typeof areaItem !== 'object' ||
      typeof areaItem.area !== 'string' ||
      !areaItem.area.trim() ||
      typeof areaItem.observation !== 'string' ||
      !areaItem.observation.trim() ||
      typeof areaItem.suggestion !== 'string' ||
      !areaItem.suggestion.trim()
    ) {
      return {
        ok: false,
        code: 'INVALID_VISION_SCHEMA',
        reason: 'Vision model feedbackAreas contained incomplete or invalid entries.',
      };
    }
    normalizedAreas.push({
      area: areaItem.area.trim(),
      observation: areaItem.observation.trim(),
      suggestion: areaItem.suggestion.trim(),
    });
  }

  if (
    !isStringArray(rawParsed.strengths) ||
    !isStringArray(rawParsed.improvements) ||
    !isStringArray(rawParsed.unobservableDetails) ||
    !isStringArray(rawParsed.limitations)
  ) {
    return {
      ok: false,
      code: 'INVALID_VISION_SCHEMA',
      reason: 'Vision model arrays must contain string entries only.',
    };
  }

  const normalized = {
    overallScore: Math.round(rawParsed.overallScore),
    summary: rawParsed.summary.trim(),
    feedbackAreas: normalizedAreas,
    strengths: sanitizeStringArray(rawParsed.strengths, 5),
    improvements: sanitizeStringArray(rawParsed.improvements, 5),
    unobservableDetails: sanitizeStringArray(rawParsed.unobservableDetails, 6),
    limitations: sanitizeStringArray(rawParsed.limitations, 6),
  };

  if (containsUnsafeAppearanceCommentary(normalized)) {
    return {
      ok: false,
      code: 'UNSAFE_VISION_OUTPUT',
      reason:
        'Vision output rejected because it included disallowed non-garment personal commentary.',
    };
  }

  return { ok: true, result: normalized };
};

export const extractGeminiTextFromResponse = (responseJson) => {
  const candidates = responseJson?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return null;
  }
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    return null;
  }
  const textParts = parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .filter(Boolean);
  return textParts.length > 0 ? textParts.join('\n').trim() : null;
};

const buildGeminiRequestPrompt = ({ occasion, notes, garments }) => {
  const compactGarments = Array.isArray(garments)
    ? garments
        .slice(0, 10)
        .map((g) => ({
          name: g?.name || 'Garment',
          category: g?.category || 'Unspecified',
          color: g?.color || 'Unspecified',
          style: g?.style || null,
          season: g?.season || null,
        }))
    : [];

  const promptContext = {
    task: 'Analyze only the clothing, color harmony, coordination, layering, visible silhouette/balance, and occasion alignment in this non-personal outfit image.',
    targetOccasion: occasion ? String(occasion).trim() : null,
    userNotes: notes ? String(notes).trim().slice(0, 300) : null,
    linkedWardrobeContext:
      compactGarments.length > 0 ? compactGarments : 'standalone_photo_no_linked_wardrobe_items',
  };

  return (
    'Evaluate the outfit visible in the attached image using the following structured context. ' +
    'If footwear, outerwear, back details, or textures are not visible, explicitly mention them in unobservableDetails instead of guessing.\n' +
    JSON.stringify(promptContext)
  );
};

const CONTROLLED_VISION_ERROR_CODES = Object.freeze({
  PRIVACY_GATE_NOT_SATISFIED: 'VISION_CONSENT_REQUIRED',
  UNSUPPORTED_IMAGE_MIME: 'VISION_INVALID_IMAGE',
  EMPTY_IMAGE_BUFFER: 'VISION_INVALID_IMAGE',
  IMAGE_TOO_LARGE: 'VISION_INVALID_IMAGE',
  CORRUPT_IMAGE: 'VISION_INVALID_IMAGE',
  INVALID_IMAGE_SIGNATURE: 'VISION_INVALID_IMAGE',
  MIME_SIGNATURE_MISMATCH: 'VISION_INVALID_IMAGE',
  VISION_NOT_CONFIGURED: 'VISION_NOT_CONFIGURED',
  VISION_RATE_LIMITED: 'VISION_RATE_LIMITED',
  VISION_UPSTREAM_RATE_LIMIT: 'VISION_RATE_LIMITED',
  VISION_PROVIDER_HTTP_ERROR: 'VISION_PROVIDER_ERROR',
  VISION_NETWORK_ERROR: 'VISION_PROVIDER_ERROR',
  VISION_TIMEOUT: 'VISION_TIMEOUT',
  EMPTY_VISION_RESPONSE: 'VISION_INVALID_RESPONSE',
  MALFORMED_VISION_JSON: 'VISION_INVALID_RESPONSE',
  INVALID_VISION_SCHEMA: 'VISION_INVALID_RESPONSE',
  INVALID_VISION_SCORE: 'VISION_INVALID_RESPONSE',
  UNSAFE_VISION_OUTPUT: 'VISION_INVALID_RESPONSE',
});

const buildControlledVisionFailure = ({
  rawCode,
  reason,
  provider = DEFAULT_VISION_PROVIDER,
  operation = 'analyzeOutfitImageWithVision',
}) => {
  const errorCategory =
    CONTROLLED_VISION_ERROR_CODES[rawCode] || 'VISION_PROVIDER_ERROR';
  const safeProvider =
    provider === DEFAULT_VISION_PROVIDER ? DEFAULT_VISION_PROVIDER : 'hosted';

  console.warn('[vybe:vision]', {
    operation,
    code: errorCategory,
    provider: safeProvider,
  });

  return {
    ok: false,
    code: rawCode,
    errorCategory,
    reason,
  };
};

/**
 * Invokes Google Gemini REST API (`generateContent`) on an in-memory image buffer
 * only when BOTH explicit consent and non-personal attestation are strictly true.
 */
export const analyzeOutfitImageWithVision = async ({
  userId = 'default-vybe-user',
  imageBuffer,
  mimeType,
  occasion = 'Casual',
  notes = '',
  garments = [],
  photoConsentGranted = false,
  nonPersonalImageConfirmed = false,
  clientOverride = null,
}) => {
  const provider = getConfiguredVisionProvider();

  // 1. Fail closed unless BOTH strict privacy/attestation booleans are explicitly true
  if (photoConsentGranted !== true || nonPersonalImageConfirmed !== true) {
    return buildControlledVisionFailure({
      rawCode: 'PRIVACY_GATE_NOT_SATISFIED',
      reason:
        'Visual analysis skipped because external photo consent and non-personal clothing image confirmation are both required.',
      provider,
    });
  }

  // 2. Validate binary image buffer & magic bytes before any rate-limit or network work
  const imageCheck = validateVisionImageBuffer(imageBuffer, mimeType);
  if (!imageCheck.ok) {
    return buildControlledVisionFailure({
      rawCode: imageCheck.code,
      reason: imageCheck.reason,
      provider,
    });
  }

  // 3. Ensure provider key or injected mock exists
  const activeMockClient = clientOverride || testVisionClient;
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!activeMockClient && !apiKey) {
    return buildControlledVisionFailure({
      rawCode: 'VISION_NOT_CONFIGURED',
      reason: 'Hosted visual outfit analysis is not configured on this server.',
      provider,
    });
  }

  // 4. Per-user rate limit only for genuine outbound vision requests
  const rateCheck = visionRateLimiter.check(userId);
  if (!rateCheck.allowed) {
    return buildControlledVisionFailure({
      rawCode: 'VISION_RATE_LIMITED',
      reason:
        'Visual analysis rate limit reached. Showing deterministic styling feedback while you wait.',
      provider,
    });
  }

  const model = getConfiguredVisionModel();
  const timeoutMs = getConfiguredVisionTimeoutMs();

  const requestBody = {
    system_instruction: {
      parts: [{ text: OUTFIT_VISION_SYSTEM_INSTRUCTION }],
    },
    contents: [
      {
        parts: [
          {
            inline_data: {
              mime_type: imageCheck.mimeType,
              data: imageBuffer.toString('base64'),
            },
          },
          {
            text: buildGeminiRequestPrompt({ occasion, notes, garments }),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: OUTFIT_VISION_RESPONSE_SCHEMA,
    },
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let responseJson = null;

    if (activeMockClient && typeof activeMockClient.generateContent === 'function') {
      responseJson = await activeMockClient.generateContent(requestBody, {
        endpoint,
        model,
        signal: controller.signal,
      });
    } else {
      const fetchFn =
        typeof activeMockClient === 'function'
          ? activeMockClient
          : activeMockClient?.fetch || globalThis.fetch;

      const response = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (response.status === 429) {
        return buildControlledVisionFailure({
          rawCode: 'VISION_UPSTREAM_RATE_LIMIT',
          reason:
            'Visual analysis quota is temporarily busy. Using deterministic metadata feedback instead.',
          provider,
        });
      }

      if (!response.ok) {
        return buildControlledVisionFailure({
          rawCode: 'VISION_PROVIDER_HTTP_ERROR',
          reason: `Hosted vision service returned HTTP ${response.status}; using deterministic metadata feedback.`,
          provider,
        });
      }

      responseJson = await response.json();
    }

    const rawText = extractGeminiTextFromResponse(responseJson);
    if (!rawText) {
      return buildControlledVisionFailure({
        rawCode: 'EMPTY_VISION_RESPONSE',
        reason: 'Hosted vision service returned an empty analysis payload.',
        provider,
      });
    }

    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return buildControlledVisionFailure({
        rawCode: 'MALFORMED_VISION_JSON',
        reason: 'Hosted vision service returned non-JSON output.',
        provider,
      });
    }

    const validated = validateAndNormalizeVisionResult(parsed);
    if (!validated.ok) {
      return buildControlledVisionFailure({
        rawCode: validated.code,
        reason: validated.reason,
        provider,
      });
    }

    return {
      ok: true,
      provider,
      model,
      ...validated.result,
    };
  } catch (error) {
    if (error?.name === 'AbortError' || controller.signal.aborted) {
      return buildControlledVisionFailure({
        rawCode: 'VISION_TIMEOUT',
        reason: 'Visual outfit analysis timed out. Using deterministic metadata feedback instead.',
        provider,
      });
    }

    const upstreamStatus = error?.status ?? error?.statusCode;
    if (upstreamStatus === 429) {
      return buildControlledVisionFailure({
        rawCode: 'VISION_UPSTREAM_RATE_LIMIT',
        reason:
          'Visual analysis quota is temporarily busy. Using deterministic metadata feedback instead.',
        provider,
      });
    }
    if (typeof upstreamStatus === 'number' && upstreamStatus >= 400) {
      return buildControlledVisionFailure({
        rawCode: 'VISION_PROVIDER_HTTP_ERROR',
        reason: `Hosted vision service returned HTTP ${upstreamStatus}; using deterministic metadata feedback.`,
        provider,
      });
    }

    return buildControlledVisionFailure({
      rawCode: 'VISION_NETWORK_ERROR',
      reason: 'Hosted vision service could not be reached. Using deterministic metadata feedback instead.',
      provider,
    });
  } finally {
    clearTimeout(timer);
  }
};

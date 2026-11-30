import OpenAI from 'openai';

/**
 * OpenAI Hosted Styling LLM Adapter
 *
 * Uses the official OpenAI Responses API with strict JSON Schema structured
 * outputs to interpret natural-language wardrobe requests and synthesize
 * conversational replies strictly grounded in verified deterministic engine
 * results. Never invents garments or bypasses ownership/suitability rules.
 */

export const DEFAULT_STYLING_MODEL = 'gpt-5.4-mini';
export const DEFAULT_LLM_TIMEOUT_MS = 12000;
export const LLM_RATE_LIMIT = {
  maxRequests: 20,
  windowMs: 60_000,
};

let testOpenAiClient = null;
let cachedOpenAiClient = null;
let cachedApiKey = null;

export const getConfiguredStylingModel = () =>
  String(process.env.OPENAI_STYLING_MODEL || '').trim() ||
  DEFAULT_STYLING_MODEL;

export const isLlmConfigured = () =>
  Boolean(testOpenAiClient || String(process.env.OPENAI_API_KEY || '').trim());

export const setOpenAiClientForTests = (client) => {
  testOpenAiClient = client || null;
};

export const resetOpenAiClientForTests = () => {
  testOpenAiClient = null;
  cachedOpenAiClient = null;
  cachedApiKey = null;
};

export const getOpenAiClient = (clientOverride = null) => {
  if (clientOverride) return clientOverride;
  if (testOpenAiClient) return testOpenAiClient;

  const apiKey = String(process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) return null;

  if (!cachedOpenAiClient || cachedApiKey !== apiKey) {
    cachedOpenAiClient = new OpenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedOpenAiClient;
};

/**
 * Shared bounded per-user sliding-window rate limiter factory for hosted AI calls.
 */
export const createUserWindowRateLimiter = ({ maxRequests, windowMs }) => {
  const buckets = new Map();

  const check = (userId = 'default-vybe-user', now = Date.now()) => {
    const key = String(userId || 'default-vybe-user');
    const cutoff = now - windowMs;
    const prev = buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      buckets.set(key, active);
      const retryAfterMs = Math.max(1000, active[0] + windowMs - now);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }

    active.push(now);
    buckets.set(key, active);
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: Math.max(0, maxRequests - active.length),
    };
  };

  const reset = () => {
    buckets.clear();
  };

  return { check, reset };
};

const llmRateLimiter = createUserWindowRateLimiter(LLM_RATE_LIMIT);
export const resetLlmRateLimitsForTests = () => llmRateLimiter.reset();

const STYLING_INTENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'occasion',
    'season',
    'preferredColors',
    'avoidColors',
    'requiredCategories',
    'removedCategories',
    'pinGarmentIds',
    'excludeGarmentIds',
    'formalityShift',
    'wantsAnotherOption',
    'availabilityCheckCategories',
    'clarificationNeeded',
    'clarificationQuestion',
    'clarificationOptions',
    'claimedPreferenceChange',
  ],
  properties: {
    occasion: {
      type: ['string', 'null'],
      enum: [
        'Casual',
        'College',
        'Office',
        'Formal',
        'Party',
        'Wedding',
        'Interview',
        'Gym',
        'Other',
        null,
      ],
    },
    season: {
      type: ['string', 'null'],
      enum: ['All-Season', 'Summer', 'Winter', 'Monsoon', null],
    },
    preferredColors: {
      type: 'array',
      items: { type: 'string' },
    },
    avoidColors: {
      type: 'array',
      items: { type: 'string' },
    },
    requiredCategories: {
      type: 'array',
      items: { type: 'string' },
    },
    removedCategories: {
      type: 'array',
      items: { type: 'string' },
    },
    pinGarmentIds: {
      type: 'array',
      items: { type: 'string' },
    },
    excludeGarmentIds: {
      type: 'array',
      items: { type: 'string' },
    },
    formalityShift: {
      type: ['string', 'null'],
      enum: ['up', 'down', null],
    },
    wantsAnotherOption: {
      type: 'boolean',
    },
    availabilityCheckCategories: {
      type: 'array',
      items: { type: 'string' },
    },
    clarificationNeeded: {
      type: 'boolean',
    },
    clarificationQuestion: {
      type: ['string', 'null'],
    },
    clarificationOptions: {
      type: 'array',
      items: { type: 'string' },
    },
    claimedPreferenceChange: {
      type: 'boolean',
    },
  },
};

const GROUNDED_REPLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'referencedGarmentIds', 'claimedPermanentLearning'],
  properties: {
    reply: { type: 'string' },
    referencedGarmentIds: {
      type: 'array',
      items: { type: 'string' },
    },
    claimedPermanentLearning: { type: 'boolean' },
  },
};

const SUPPORTED_OCCASION_SET = new Set([
  'Casual',
  'College',
  'Office',
  'Formal',
  'Party',
  'Wedding',
  'Interview',
  'Gym',
  'Other',
]);

const SUPPORTED_SEASON_SET = new Set([
  'All-Season',
  'Summer',
  'Winter',
  'Monsoon',
]);

export const extractStructuredJsonFromResponse = (response) => {
  if (!response) return null;
  if (response.output_parsed && typeof response.output_parsed === 'object') {
    return response.output_parsed;
  }

  let rawText =
    typeof response.output_text === 'string' ? response.output_text.trim() : '';

  if (!rawText && Array.isArray(response.output)) {
    for (const item of response.output) {
      for (const content of item?.content || []) {
        if (typeof content?.text === 'string' && content.text.trim()) {
          rawText = content.text.trim();
          break;
        }
      }
      if (rawText) break;
    }
  }

  if (!rawText) return null;

  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
};

const sanitizeStringArray = (value, maxItems = 8) => {
  if (!Array.isArray(value)) return [];
  const unique = new Set();
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const clean = entry.trim().toLowerCase();
    if (clean && clean.length <= 40) {
      unique.add(clean);
    }
    if (unique.size >= maxItems) break;
  }
  return [...unique];
};

const validateGarmentIdList = (ids, ownedIdSet) => {
  if (!Array.isArray(ids)) return { validIds: [], unknownIds: [] };
  const validIds = [];
  const unknownIds = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (ownedIdSet.has(trimmed)) {
      if (!validIds.includes(trimmed)) validIds.push(trimmed);
    } else {
      unknownIds.push(trimmed);
    }
  }
  return { validIds, unknownIds };
};

/**
 * Validates and sanitizes structured intent output from the LLM against owned garments.
 */
export const validateStructuredIntent = (raw, ownedIdSet) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const occasion =
    raw.occasion === null
      ? null
      : SUPPORTED_OCCASION_SET.has(raw.occasion)
        ? raw.occasion
        : null;
  const season =
    raw.season === null
      ? null
      : SUPPORTED_SEASON_SET.has(raw.season)
        ? raw.season
        : null;
  const formalityShift =
    raw.formalityShift === 'up' || raw.formalityShift === 'down'
      ? raw.formalityShift
      : null;

  const pinCheck = validateGarmentIdList(raw.pinGarmentIds, ownedIdSet);
  const excludeCheck = validateGarmentIdList(raw.excludeGarmentIds, ownedIdSet);

  // Reject any attempt where LLM returns an unexpected unrecognized non-null occasion
  if (raw.occasion !== null && raw.occasion !== undefined && occasion === null) {
    return null;
  }

  return {
    occasion,
    season,
    preferredColors: sanitizeStringArray(raw.preferredColors),
    avoidColors: sanitizeStringArray(raw.avoidColors),
    requiredCategories: sanitizeStringArray(raw.requiredCategories),
    removedCategories: sanitizeStringArray(raw.removedCategories),
    pinGarmentIds: pinCheck.validIds,
    excludeGarmentIds: excludeCheck.validIds,
    droppedUnknownIds: [...pinCheck.unknownIds, ...excludeCheck.unknownIds],
    formalityShift,
    wantsAnotherOption: Boolean(raw.wantsAnotherOption),
    availabilityCheckCategories: sanitizeStringArray(
      raw.availabilityCheckCategories
    ),
    clarificationNeeded: Boolean(raw.clarificationNeeded),
    clarificationQuestion:
      typeof raw.clarificationQuestion === 'string' &&
      raw.clarificationQuestion.trim()
        ? raw.clarificationQuestion.trim().slice(0, 220)
        : null,
    clarificationOptions: Array.isArray(raw.clarificationOptions)
      ? raw.clarificationOptions
          .filter(
            (opt) =>
              typeof opt === 'string' && SUPPORTED_OCCASION_SET.has(opt.trim())
          )
          .slice(0, 5)
      : [],
  };
};

const PERMANENT_LEARNING_CLAIM_RE =
  /\b(?:i(?:'ve| have)\s+(?:permanently\s+)?(?:saved|updated|stored|remembered)\s+your\s+(?:profile|preference|preferences)|saved\s+to\s+your\s+profile)\b/i;

export const stripUnsafeTextArtifacts = (text) =>
  String(text || '')
    .replace(/\b[a-f0-9]{24}\b/gi, '')
    .replace(/[*`#]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

export const validateGroundedReply = (raw, validGarmentIds) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'invalid_reply_payload' };
  }
  if (typeof raw.reply !== 'string' || !raw.reply.trim()) {
    return { valid: false, reason: 'empty_reply' };
  }
  if (raw.claimedPermanentLearning === true) {
    return { valid: false, reason: 'claimed_permanent_learning' };
  }

  const refCheck = validateGarmentIdList(
    raw.referencedGarmentIds,
    validGarmentIds
  );
  if (refCheck.unknownIds.length > 0) {
    return { valid: false, reason: 'ungrounded_garment_id' };
  }

  const sanitized = stripUnsafeTextArtifacts(raw.reply);
  if (!sanitized || sanitized.length > 900) {
    return { valid: false, reason: 'invalid_reply_length' };
  }
  if (PERMANENT_LEARNING_CLAIM_RE.test(sanitized)) {
    return { valid: false, reason: 'claimed_permanent_learning' };
  }

  return { valid: true, reply: sanitized };
};

const buildCompactWardrobeContext = (garments = []) =>
  garments.slice(0, 60).map((g) => ({
    id: String(g._id),
    name: g.name,
    category: g.category,
    color: g.color,
    style: g.style || 'casual',
    season: g.season || 'all-season',
  }));

const buildCompactHistoryContext = (previousState) =>
  (previousState?.messages || []).slice(-6).map((m) => ({
    role: m.role,
    text: String(m.text || '').slice(0, 220),
    occasion: m.occasion || null,
    season: m.season || null,
  }));

const runResponsesWithTimeout = async (client, params, timeoutMs) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await client.responses.create(params, {
      signal: controller.signal,
      timeout: timeoutMs,
    });
  } finally {
    clearTimeout(timer);
  }
};

export const interpretStylingRequestWithLlm = async ({
  userId = 'default-vybe-user',
  prompt = '',
  garments = [],
  profile = null,
  previousState = null,
  wearHistorySummary = [],
  clientOverride = null,
  timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
}) => {
  const client = getOpenAiClient(clientOverride);
  if (!client) {
    return { ok: false, reason: 'not_configured', intent: null };
  }

  const rate = llmRateLimiter.check(userId);
  if (!rate.allowed) {
    return { ok: false, reason: 'rate_limited', intent: null };
  }

  const ownedIdSet = new Set(
    garments.map((g) => String(g?._id || '')).filter(Boolean)
  );

  const contextPayload = {
    userPrompt: String(prompt || '').trim(),
    previousConversation: previousState
      ? {
          currentOccasion: previousState.currentOccasion || null,
          currentSeason: previousState.currentSeason || null,
          constraints: {
            preferredColors: previousState.constraints?.preferredColors || [],
            avoidColors: previousState.constraints?.avoidColors || [],
            requiredCategories:
              previousState.constraints?.requiredCategories || [],
            requiredGarmentIds: (
              previousState.constraints?.requiredGarmentIds || []
            ).map(String),
            excludedGarmentIds: (
              previousState.constraints?.excludedGarmentIds || []
            ).map(String),
            formalityShift: previousState.constraints?.formalityShift || null,
          },
          latestRecommendation: previousState.latestRecommendation
            ? {
                title: previousState.latestRecommendation.title || '',
                occasion: previousState.latestRecommendation.occasion || '',
                garmentIds: (
                  previousState.latestRecommendation.garmentIds || []
                ).map(String),
              }
            : null,
          recentTurns: buildCompactHistoryContext(previousState),
        }
      : null,
    profilePreferences: profile
      ? {
          preferredSeason: profile.preferredSeason || 'All-Season',
          favoriteColors: profile.favoriteColors || [],
          dislikedColors: profile.dislikedColors || [],
          stylePreferences: profile.stylePreferences || [],
          preferredOccasions: profile.preferredOccasions || [],
        }
      : null,
    recentWornOccasions: (wearHistorySummary || []).slice(0, 5),
    ownedWardrobe: buildCompactWardrobeContext(garments),
  };

  try {
    const response = await runResponsesWithTimeout(
      client,
      {
        model: getConfiguredStylingModel(),
        instructions:
          'You are VYBE Wardrobe Assistant intent parser. Extract styling constraints strictly from the user prompt and conversation context. Only reference garment IDs present in ownedWardrobe. If the user says "not that shirt" or rejects an item from latestRecommendation, put its ID in excludeGarmentIds. If the user says "keep the same shoes/trousers" or references an owned piece by name/color/category, match its ID into pinGarmentIds only when unambiguous, otherwise set requiredCategories. Ask clarification only when genuinely ambiguous across unrelated occasions or lacking direction.',
        input: JSON.stringify(contextPayload),
        text: {
          format: {
            type: 'json_schema',
            strict: true,
            name: 'vybe_styling_intent',
            schema: STYLING_INTENT_SCHEMA,
          },
        },
        max_output_tokens: 350,
      },
      timeoutMs
    );

    const parsed = extractStructuredJsonFromResponse(response);
    const validated = validateStructuredIntent(parsed, ownedIdSet);
    if (!validated) {
      return { ok: false, reason: 'invalid_model_output', intent: null };
    }

    return { ok: true, reason: 'ok', intent: validated };
  } catch (error) {
    const isTimeout =
      error?.name === 'AbortError' ||
      error?.name === 'APIConnectionTimeoutError' ||
      String(error?.message || '').toLowerCase().includes('timeout');
    const isRateLimit = error?.status === 429 || error?.name === 'RateLimitError';
    return {
      ok: false,
      reason: isTimeout
        ? 'timeout'
        : isRateLimit
          ? 'provider_rate_limited'
          : 'provider_error',
      intent: null,
    };
  }
};

export const composeGroundedReplyWithLlm = async ({
  userId = 'default-vybe-user',
  prompt = '',
  occasion = 'Casual',
  season = null,
  weatherContext = null,
  primaryOutfit = null,
  alternatives = [],
  constraintNotices = [],
  profile = null,
  clientOverride = null,
  timeoutMs = DEFAULT_LLM_TIMEOUT_MS,
}) => {
  const client = getOpenAiClient(clientOverride);
  if (!client || !primaryOutfit) {
    return { ok: false, reason: 'not_configured', reply: null };
  }

  const rate = llmRateLimiter.check(userId);
  if (!rate.allowed) {
    return { ok: false, reason: 'rate_limited', reply: null };
  }

  const verifiedItems = (primaryOutfit.items || []).map((item) => ({
    id: String(item?.garment?._id || ''),
    slot: item?.slot || item?.garment?.category || 'item',
    name: item?.garment?.name || '',
    color: item?.garment?.color || '',
    category: item?.garment?.category || '',
    season: item?.garment?.season || '',
  }));

  const validIds = new Set(verifiedItems.map((i) => i.id).filter(Boolean));
  for (const alt of alternatives || []) {
    for (const item of alt?.items || []) {
      const id = String(item?.garment?._id || '');
      if (id) validIds.add(id);
    }
  }

  const synthesisInput = {
    userPrompt: String(prompt || '').trim(),
    occasion,
    season: season || null,
    weatherContext: weatherContext || null,
    profilePreferences: profile
      ? {
          favoriteColors: profile.favoriteColors || [],
          dislikedColors: profile.dislikedColors || [],
          preferredSeason: profile.preferredSeason || 'All-Season',
        }
      : null,
    verifiedRecommendation: {
      title: primaryOutfit.title,
      score: primaryOutfit.score,
      explanation: primaryOutfit.explanation,
      items: verifiedItems,
      missingItems: (primaryOutfit.missingItems || []).map((m) => ({
        slot: m.slot,
        label: m.label,
        reason: m.reason,
      })),
    },
    alternativeTitles: (alternatives || []).slice(0, 3).map((a) => a.title),
    constraintNotices: constraintNotices || [],
  };

  try {
    const response = await runResponsesWithTimeout(
      client,
      {
        model: getConfiguredStylingModel(),
        instructions:
          'You are VYBE Wardrobe Assistant. Write a concise, warm, natural 2 to 4 sentence plain-text response explaining ONLY the verifiedRecommendation items, colors, score context, missingItems, and constraintNotices. NEVER invent garments, prices, or IDs. NEVER output markdown formatting, JSON, or 24-character hex IDs so the response is pleasant when read aloud via text-to-speech. NEVER claim you permanently saved a preference to the user profile (set claimedPermanentLearning=false). List only verified garment IDs mentioned from verifiedRecommendation.items in referencedGarmentIds.',
        input: JSON.stringify(synthesisInput),
        text: {
          format: {
            type: 'json_schema',
            strict: true,
            name: 'vybe_grounded_reply',
            schema: GROUNDED_REPLY_SCHEMA,
          },
        },
        max_output_tokens: 280,
      },
      timeoutMs
    );

    const parsed = extractStructuredJsonFromResponse(response);
    const validated = validateGroundedReply(parsed, validIds);
    if (!validated.valid) {
      return { ok: false, reason: validated.reason, reply: null };
    }

    return { ok: true, reason: 'ok', reply: validated.reply };
  } catch (error) {
    const isTimeout =
      error?.name === 'AbortError' ||
      error?.name === 'APIConnectionTimeoutError' ||
      String(error?.message || '').toLowerCase().includes('timeout');
    return {
      ok: false,
      reason: isTimeout ? 'timeout' : 'provider_error',
      reply: null,
    };
  }
};


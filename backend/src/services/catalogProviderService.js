import { createUserWindowRateLimiter } from './llmStylingService.js';
import {
  buildBroaderFallbackSearchQuery,
  buildNormalizedCatalogSearchQuery,
} from './shoppingService.js';

/**
 * SerpApi Google Shopping Provider Adapter (Backend Only)
 *
 * Queries https://serpapi.com/search (engine=google_shopping) localized to India
 * (gl=in, google_domain=google.co.in, hl=en) exclusively when explicitly
 * triggered on-demand by the shopping endpoint.
 *
 * Security & cost-control invariants:
 * - Reads SERPAPI_API_KEY strictly from backend environment variables.
 * - Never logs API keys, full request URLs with query credentials, or raw payloads.
 * - Uses bounded 6-hour LRU TTL in-memory caching + simultaneous in-flight deduplication.
 * - Protects outbound usage with a per-user sliding-window rate limiter.
 */

export const SERPAPI_SEARCH_ENDPOINT = 'https://serpapi.com/search';
export const DEFAULT_SHOPPING_PROVIDER = 'serpapi';
export const DEFAULT_SHOPPING_TIMEOUT_MS = 8000;
export const UPSTREAM_MAX_PRICE_RELAXATION_FACTOR = 1.5;
export const SHOPPING_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
export const SHOPPING_CACHE_MAX_ENTRIES = 200;

export const SHOPPING_RATE_LIMIT = {
  maxRequests: 15,
  windowMs: 60_000,
};

const shoppingRateLimiter = createUserWindowRateLimiter(SHOPPING_RATE_LIMIT);
const cacheStore = new Map();
const inFlightRequests = new Map();

let testShoppingClient = null;
let testShoppingLogger = null;

const CONTROLLED_ERRORS = {
  SHOPPING_NOT_CONFIGURED: 'Live shopping search provider is not configured on this server.',
  SHOPPING_TIMEOUT: 'Shopping product lookup timed out. Showing verified retailer search links.',
  SHOPPING_PROVIDER_AUTH_ERROR: 'Shopping provider authentication failed. Showing verified retailer search links.',
  SHOPPING_PROVIDER_RATE_LIMITED: 'Shopping provider rate limit reached. Showing verified retailer search links.',
  SHOPPING_PROVIDER_ERROR: 'Shopping provider is temporarily unavailable. Showing verified retailer search links.',
  SHOPPING_INVALID_RESPONSE: 'Received an invalid response from the shopping provider. Showing verified retailer search links.',
  SHOPPING_RATE_LIMITED: 'Too many shopping lookup requests. Please wait a moment or open a retailer search link.',
};

const SAFE_TOKEN_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const SAFE_SYSTEM_CODE_PATTERN = /^[A-Z0-9_]{2,48}$/i;

const sanitizeErrorName = (rawName) => {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  return SAFE_TOKEN_NAME_PATTERN.test(trimmed) ? trimmed : 'Error';
};

const sanitizeSystemErrorCode = (rawCode) => {
  if (typeof rawCode !== 'string') return null;
  const trimmed = rawCode.trim();
  return SAFE_SYSTEM_CODE_PATTERN.test(trimmed) ? trimmed : null;
};

const sanitizeQueryForLog = (rawQuery) => {
  if (typeof rawQuery !== 'string') return null;
  const cleaned = rawQuery
    .replace(/api_key=[^&\s]+/gi, 'api_key=[redacted]')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 100) : null;
};

const emitShoppingLog = (
  level,
  {
    operation,
    code,
    provider,
    statusCode = null,
    cacheHit = null,
    cacheOutcome = null,
    errorCategory = null,
    errorName = null,
    errorCode = null,
    slot = null,
    occasion = null,
    sanitizedQuery = null,
    queryStage = null,
    effectiveMinInr = undefined,
    effectiveMaxInr = undefined,
    upstreamMaxInr = undefined,
  }
) => {
  const safeName = sanitizeErrorName(errorName);
  const safeErrCode = sanitizeSystemErrorCode(errorCode);
  const safeQuery = sanitizeQueryForLog(sanitizedQuery);
  const entry = {
    operation,
    code,
    provider,
    ...(typeof statusCode === 'number' ? { statusCode } : {}),
    ...(typeof cacheHit === 'boolean' ? { cacheHit } : {}),
    ...(typeof cacheOutcome === 'string' && cacheOutcome ? { cacheOutcome } : {}),
    ...(typeof errorCategory === 'string' && errorCategory ? { errorCategory } : {}),
    ...(typeof slot === 'string' && slot ? { slot } : {}),
    ...(typeof occasion === 'string' && occasion ? { occasion } : {}),
    ...(safeQuery ? { sanitizedQuery: safeQuery } : {}),
    ...(typeof queryStage === 'string' && queryStage ? { queryStage } : {}),
    ...(effectiveMinInr !== undefined ? { effectiveMinInr } : {}),
    ...(effectiveMaxInr !== undefined ? { effectiveMaxInr } : {}),
    ...(upstreamMaxInr !== undefined ? { upstreamMaxInr } : {}),
    ...(safeName ? { errorName: safeName } : {}),
    ...(safeErrCode ? { errorCode: safeErrCode } : {}),
  };

  if (typeof testShoppingLogger === 'function') {
    testShoppingLogger(level, entry);
    return;
  }

  const loggerFn = level === 'warn' ? console.warn : console.error;
  loggerFn('[vybe:shopping]', entry);
};

export const getConfiguredShoppingProvider = () =>
  String(process.env.SHOPPING_PROVIDER || '')
    .trim()
    .toLowerCase() || DEFAULT_SHOPPING_PROVIDER;

export const getConfiguredShoppingTimeoutMs = () => {
  const raw = Number(process.env.SHOPPING_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 1000 && raw <= 30000) {
    return Math.round(raw);
  }
  return DEFAULT_SHOPPING_TIMEOUT_MS;
};

export const isShoppingProviderConfigured = () => {
  const provider = getConfiguredShoppingProvider();
  if (provider !== 'serpapi') return false;
  return Boolean(testShoppingClient || String(process.env.SERPAPI_API_KEY || '').trim());
};

export const setShoppingClientForTests = (client) => {
  testShoppingClient = client || null;
};

export const resetShoppingClientForTests = () => {
  testShoppingClient = null;
};

export const setShoppingLoggerForTests = (logger) => {
  testShoppingLogger = typeof logger === 'function' ? logger : null;
};

export const resetShoppingLoggerForTests = () => {
  testShoppingLogger = null;
};

export const resetShoppingCacheForTests = () => {
  cacheStore.clear();
  inFlightRequests.clear();
};

export const resetShoppingRateLimitsForTests = () => {
  shoppingRateLimiter.reset();
};

export const getShoppingCacheStatsForTests = () => ({
  size: cacheStore.size,
  inFlight: inFlightRequests.size,
  maxEntries: SHOPPING_CACHE_MAX_ENTRIES,
  ttlMs: SHOPPING_CACHE_TTL_MS,
});

export const checkShoppingUserRateLimit = (userId, now = Date.now()) =>
  shoppingRateLimiter.check(userId, now);

export const buildShoppingCacheKey = ({
  provider = getConfiguredShoppingProvider(),
  query = '',
  effectiveBudget = null,
  queryStage = 'primary',
}) => {
  const minPart =
    typeof effectiveBudget?.minInr === 'number' &&
    Number.isFinite(effectiveBudget.minInr) &&
    effectiveBudget.minInr > 0
      ? Math.round(effectiveBudget.minInr)
      : '';
  const maxPart =
    typeof effectiveBudget?.maxInr === 'number' &&
    Number.isFinite(effectiveBudget.maxInr) &&
    effectiveBudget.maxInr > 0
      ? Math.round(effectiveBudget.maxInr)
      : '';

  return JSON.stringify({
    provider: String(provider || 'serpapi').toLowerCase(),
    queryStage: String(queryStage || 'primary').trim().toLowerCase(),
    query: String(query || '').trim().toLowerCase().replace(/\s+/g, ' '),
    minInr: minPart,
    maxInr: maxPart,
    gl: 'in',
    domain: 'google.co.in',
    hl: 'en',
  });
};

const readValidCacheEntry = (cacheKey, now = Date.now()) => {
  const entry = cacheStore.get(cacheKey);
  if (!entry) return null;

  if (now >= entry.expiresAt) {
    cacheStore.delete(cacheKey);
    return null;
  }

  // Refresh LRU recency order
  cacheStore.delete(cacheKey);
  cacheStore.set(cacheKey, entry);
  return entry.payload;
};

const writeCacheEntry = (
  cacheKey,
  payload,
  { now = Date.now(), ttlMs = SHOPPING_CACHE_TTL_MS, maxEntries = SHOPPING_CACHE_MAX_ENTRIES } = {}
) => {
  if (!cacheKey || !payload) return;

  // Prune any expired entries first
  for (const [key, entry] of cacheStore.entries()) {
    if (now >= entry.expiresAt) {
      cacheStore.delete(key);
    }
  }

  if (cacheStore.has(cacheKey)) {
    cacheStore.delete(cacheKey);
  }

  while (cacheStore.size >= maxEntries) {
    const oldestKey = cacheStore.keys().next().value;
    if (oldestKey === undefined) break;
    cacheStore.delete(oldestKey);
  }

  cacheStore.set(cacheKey, {
    payload,
    expiresAt: now + ttlMs,
  });
};

const hasInrMarkerInPriceString = (value) =>
  typeof value === 'string' &&
  /(?:₹|\bINR\b|\bRs\.?(?=\s|\d|$))/i.test(value.trim());

/**
 * Maps only genuinely returned SerpApi google_shopping item fields into the
 * pre-normalization shape expected by shoppingService.normalizeCatalogProductRecord.
 * Never invents prices, ratings, reviews, brands, images, or direct merchant URLs.
 */
export const mapSerpApiShoppingItem = (rawItem, fallbackCategory) => {
  if (!rawItem || typeof rawItem !== 'object') return null;

  const title = typeof rawItem.title === 'string' ? rawItem.title.trim() : '';
  if (!title) return null;

  // Prefer SerpApi direct merchant link when returned, otherwise fall back to Google Shopping listing URL
  const directCandidate =
    typeof rawItem.link === 'string' && rawItem.link.trim()
      ? rawItem.link.trim()
      : null;
  const listingCandidate =
    typeof rawItem.product_link === 'string' && rawItem.product_link.trim()
      ? rawItem.product_link.trim()
      : null;
  const candidateUrl = directCandidate || listingCandidate;
  if (!candidateUrl) return null;

  const hasRawPriceString = typeof rawItem.price === 'string' && rawItem.price.trim().length > 0;
  const hasExplicitInr = hasRawPriceString && hasInrMarkerInPriceString(rawItem.price);

  return {
    id:
      rawItem.product_id
        ? String(rawItem.product_id)
        : rawItem.position !== undefined
          ? `serp-${rawItem.position}`
          : candidateUrl,
    title,
    brand: null, // Google Shopping results only report retailer `source`, never fabricate brand
    category: fallbackCategory || null,
    price: hasRawPriceString ? rawItem.price : null,
    // Pass numeric extracted_price only when formatted price confirms INR (never convert/assume foreign numeric prices)
    extracted_price:
      hasExplicitInr &&
      typeof rawItem.extracted_price === 'number' &&
      Number.isFinite(rawItem.extracted_price)
        ? rawItem.extracted_price
        : null,
    ...(hasExplicitInr ? { currency: 'INR' } : {}),
    retailer:
      typeof rawItem.source === 'string' && rawItem.source.trim()
        ? rawItem.source.trim()
        : 'Google Shopping',
    rating:
      typeof rawItem.rating === 'number' && Number.isFinite(rawItem.rating)
        ? rawItem.rating
        : null,
    reviews:
      typeof rawItem.reviews === 'number' && Number.isFinite(rawItem.reviews)
        ? Math.max(0, Math.round(rawItem.reviews))
        : null,
    imageUrl:
      typeof rawItem.thumbnail === 'string' && rawItem.thumbnail.trim()
        ? rawItem.thumbnail.trim()
        : null,
    productUrl: candidateUrl,
  };
};

const RECOGNIZED_ZERO_RESULTS_PATTERNS = [
  /google(?:\s+shopping)?\s+hasn['’]t\s+returned\s+any\s+results\s+for\s+this\s+query/i,
  /your\s+search.*did\s+not\s+match\s+any\s+(?:shopping\s+results|products|documents)/i,
  /^no\s+(?:shopping\s+|matching\s+)?results\s+(?:were\s+)?found(?:\s+for\s+this\s+query)?\.?$/i,
];

const NON_EMPTY_PROVIDER_FAILURE_HINT =
  /\b(?:invalid\s+api\s+key|unauthorized|run\s+out\s+of\s+searches|rate\s+limit|quota|unsupported|missing|parameter|forbidden|blocked)\b/i;

const isRecognizedEmptyResultsMessage = (message) => {
  if (typeof message !== 'string') return false;
  const trimmed = message.trim();
  if (!trimmed || NON_EMPTY_PROVIDER_FAILURE_HINT.test(trimmed)) {
    return false;
  }
  return RECOGNIZED_ZERO_RESULTS_PATTERNS.some((pattern) => pattern.test(trimmed));
};

const classifyNetworkErrorCategory = ({ isTimeout, errorName, errorCode }) => {
  if (isTimeout) return 'request_timeout';
  if (errorCode && /(?:TLS|CERT|SSL|HANDSHAKE)/i.test(errorCode)) {
    return 'tls_error';
  }
  if (errorCode && /^(?:ENOTFOUND|EAI_AGAIN|EDNS)$/i.test(errorCode)) {
    return 'dns_error';
  }
  if (errorCode || errorName === 'TypeError' || errorName === 'FetchError') {
    return 'network_error';
  }
  return 'fetch_exception';
};

const classifyHttpFailureCode = (status) => {
  if (status === 401 || status === 403) return 'SHOPPING_PROVIDER_AUTH_ERROR';
  if (status === 429) return 'SHOPPING_PROVIDER_RATE_LIMITED';
  return 'SHOPPING_PROVIDER_ERROR';
};

export const resolveUpstreamPriceConstraints = (
  effectiveBudget = null,
  { relaxMaxPrice = true, includeMaxPrice = true } = {}
) => {
  const effectiveMinInr =
    typeof effectiveBudget?.minInr === 'number' &&
    Number.isFinite(effectiveBudget.minInr) &&
    effectiveBudget.minInr > 0
      ? Math.round(effectiveBudget.minInr)
      : null;

  const effectiveMaxInr =
    typeof effectiveBudget?.maxInr === 'number' &&
    Number.isFinite(effectiveBudget.maxInr) &&
    effectiveBudget.maxInr > 0
      ? Math.round(effectiveBudget.maxInr)
      : null;

  let upstreamMaxInr = null;
  if (includeMaxPrice && effectiveMaxInr !== null) {
    upstreamMaxInr = relaxMaxPrice
      ? Math.round(effectiveMaxInr * UPSTREAM_MAX_PRICE_RELAXATION_FACTOR)
      : effectiveMaxInr;
  }

  return {
    effectiveMinInr,
    effectiveMaxInr,
    upstreamMaxInr,
  };
};

const finalizePublicResult = (rawResult) => {
  if (!rawResult || typeof rawResult !== 'object') return rawResult;
  const { _emptyProviderResults, ...publicResult } = rawResult;
  return publicResult;
};

/**
 * Fetches live Google Shopping results via SerpApi for a single missing-item query,
 * with at most one non-recursive broader slot-based fallback when SerpApi returns
 * HTTP 200 recognized zero-results. Never retries auth/quota/rate-limit/network errors.
 */
export const searchSerpApiShoppingProducts = async ({
  slot,
  label,
  occasion = null,
  query,
  fallbackQuery = null,
  effectiveBudget = null,
  clientOverride = null,
  nowFn = () => Date.now(),
  cacheTtlMs = SHOPPING_CACHE_TTL_MS,
  cacheMaxEntries = SHOPPING_CACHE_MAX_ENTRIES,
  timeoutMs = getConfiguredShoppingTimeoutMs(),
} = {}) => {
  const provider = getConfiguredShoppingProvider();

  if (provider !== 'serpapi') {
    emitShoppingLog('warn', {
      operation: 'searchSerpApiShoppingProducts',
      code: 'SHOPPING_NOT_CONFIGURED',
      provider,
    });
    return {
      integrationStatus: 'not_configured',
      provider: null,
      products: [],
      errorCode: 'SHOPPING_NOT_CONFIGURED',
      note: CONTROLLED_ERRORS.SHOPPING_NOT_CONFIGURED,
    };
  }

  const activeClient = clientOverride || testShoppingClient;
  const apiKey = String(process.env.SERPAPI_API_KEY || '').trim();

  if (!activeClient && !apiKey) {
    return {
      integrationStatus: 'not_configured',
      provider: null,
      products: [],
      errorCode: 'SHOPPING_NOT_CONFIGURED',
      note: CONTROLLED_ERRORS.SHOPPING_NOT_CONFIGURED,
    };
  }

  const explicitQuery = typeof query === 'string' ? query.replace(/\s+/g, ' ').trim() : '';
  const normalizedPrimary =
    explicitQuery ||
    buildNormalizedCatalogSearchQuery({ slot, label, occasion }) ||
    String(label || slot || '').trim();

  if (!normalizedPrimary) {
    return {
      integrationStatus: 'unavailable',
      provider: null,
      products: [],
      errorCode: 'SHOPPING_PROVIDER_ERROR',
      note: CONTROLLED_ERRORS.SHOPPING_PROVIDER_ERROR,
    };
  }

  const safeSlot = typeof slot === 'string' && slot.trim() ? slot.trim().toLowerCase() : null;
  const safeOccasion = typeof occasion === 'string' && occasion.trim() ? occasion.trim() : null;

  const explicitFallback =
    fallbackQuery === ''
      ? ''
      : typeof fallbackQuery === 'string' && fallbackQuery.trim()
        ? fallbackQuery.replace(/\s+/g, ' ').trim()
        : label || slot
          ? buildBroaderFallbackSearchQuery({ slot, label, occasion })
          : '';

  const canAttemptFallback =
    Boolean(explicitFallback) &&
    explicitFallback.toLowerCase() !== normalizedPrimary.toLowerCase();

  const executeSingleStageLookup = async ({
    queryText,
    queryStage,
    includeMaxPrice,
    relaxMaxPrice,
  }) => {
    const { effectiveMinInr, effectiveMaxInr, upstreamMaxInr } =
      resolveUpstreamPriceConstraints(effectiveBudget, {
        relaxMaxPrice,
        includeMaxPrice,
      });

    const stageCacheKey = buildShoppingCacheKey({
      provider,
      queryStage,
      query: queryText,
      effectiveBudget: {
        minInr: effectiveMinInr,
        maxInr: upstreamMaxInr,
      },
    });

    const cached = readValidCacheEntry(stageCacheKey, nowFn());
    if (cached) {
      return {
        ...cached,
        cacheHit: true,
      };
    }

    if (inFlightRequests.has(stageCacheKey)) {
      return inFlightRequests.get(stageCacheKey);
    }

    const runHttpAttempt = async () => {
      const searchParams = new URLSearchParams({
        engine: 'google_shopping',
        q: queryText,
        gl: 'in',
        google_domain: 'google.co.in',
        hl: 'en',
        direct_link: 'true',
        api_key: apiKey || 'test-injected-client-key',
      });

      if (effectiveMinInr !== null) {
        searchParams.set('min_price', String(effectiveMinInr));
      }
      if (upstreamMaxInr !== null) {
        searchParams.set('max_price', String(upstreamMaxInr));
      }

      const requestUrl = `${SERPAPI_SEARCH_ENDPOINT}?${searchParams.toString()}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const fetchFn =
          typeof activeClient === 'function'
            ? activeClient
            : activeClient?.fetch || globalThis.fetch;

        const response = await fetchFn(requestUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });

        if (!response || !response.ok) {
          const status = response?.status ?? null;
          const code = classifyHttpFailureCode(status);
          emitShoppingLog('warn', {
            operation: 'searchSerpApiShoppingProducts',
            code,
            provider,
            statusCode: status,
            cacheHit: false,
            cacheOutcome: 'miss',
            errorCategory: 'http_error',
            slot: safeSlot,
            occasion: safeOccasion,
            sanitizedQuery: queryText,
            queryStage,
          });
          return {
            integrationStatus: 'unavailable',
            provider: null,
            products: [],
            cacheHit: false,
            errorCode: code,
            note: CONTROLLED_ERRORS[code],
          };
        }

        let parsed;
        try {
          parsed = await response.json();
        } catch (parseErr) {
          emitShoppingLog('warn', {
            operation: 'searchSerpApiShoppingProducts',
            code: 'SHOPPING_INVALID_RESPONSE',
            provider,
            statusCode: response.status,
            cacheHit: false,
            cacheOutcome: 'miss',
            errorCategory: 'invalid_json',
            slot: safeSlot,
            occasion: safeOccasion,
            sanitizedQuery: queryText,
            queryStage,
            errorName: parseErr?.name || 'SyntaxError',
          });
          return {
            integrationStatus: 'unavailable',
            provider: null,
            products: [],
            cacheHit: false,
            errorCode: 'SHOPPING_INVALID_RESPONSE',
            note: CONTROLLED_ERRORS.SHOPPING_INVALID_RESPONSE,
          };
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          emitShoppingLog('warn', {
            operation: 'searchSerpApiShoppingProducts',
            code: 'SHOPPING_INVALID_RESPONSE',
            provider,
            statusCode: response.status,
            cacheHit: false,
            cacheOutcome: 'miss',
            errorCategory: 'invalid_json',
            slot: safeSlot,
            occasion: safeOccasion,
            sanitizedQuery: queryText,
            queryStage,
          });
          return {
            integrationStatus: 'unavailable',
            provider: null,
            products: [],
            cacheHit: false,
            errorCode: 'SHOPPING_INVALID_RESPONSE',
            note: CONTROLLED_ERRORS.SHOPPING_INVALID_RESPONSE,
          };
        }

        if (typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
          const trimmedErr = parsed.error.trim();
          const lowerErr = trimmedErr.toLowerCase();

          if (
            !lowerErr.includes('invalid api key') &&
            !lowerErr.includes('unauthorized') &&
            !lowerErr.includes('run out of searches') &&
            !lowerErr.includes('rate limit') &&
            !lowerErr.includes('quota') &&
            isRecognizedEmptyResultsMessage(trimmedErr)
          ) {
            emitShoppingLog('warn', {
              operation: 'searchSerpApiShoppingProducts',
              code: 'SHOPPING_EMPTY_RESULTS',
              provider,
              statusCode: response.status,
              cacheHit: false,
              cacheOutcome: 'miss',
              errorCategory: 'empty_provider_results',
              slot: safeSlot,
              occasion: safeOccasion,
              sanitizedQuery: queryText,
              queryStage,
              effectiveMinInr,
              effectiveMaxInr,
              upstreamMaxInr,
            });
            const emptyCacheableResult = {
              integrationStatus: 'configured',
              provider: 'serpapi',
              products: [],
              cacheHit: false,
              _emptyProviderResults: true,
            };
            // Do NOT cache empty provider responses so retries/later searches recover immediately
            return emptyCacheableResult;
          }

          const code =
            lowerErr.includes('invalid api key') || lowerErr.includes('unauthorized')
              ? 'SHOPPING_PROVIDER_AUTH_ERROR'
              : lowerErr.includes('run out of searches') ||
                  lowerErr.includes('rate limit') ||
                  lowerErr.includes('quota')
                ? 'SHOPPING_PROVIDER_RATE_LIMITED'
                : 'SHOPPING_PROVIDER_ERROR';

          emitShoppingLog('warn', {
            operation: 'searchSerpApiShoppingProducts',
            code,
            provider,
            statusCode: response.status,
            cacheHit: false,
            cacheOutcome: 'miss',
            errorCategory: 'provider_error_payload',
            slot: safeSlot,
            occasion: safeOccasion,
            sanitizedQuery: queryText,
            queryStage,
          });
          return {
            integrationStatus: 'unavailable',
            provider: null,
            products: [],
            cacheHit: false,
            errorCode: code,
            note: CONTROLLED_ERRORS[code],
          };
        }

        const rawResults = Array.isArray(parsed.shopping_results)
          ? parsed.shopping_results
          : Array.isArray(parsed.inline_shopping_results)
            ? parsed.inline_shopping_results
            : [];
        const mappedProducts = rawResults
          .map((item) => mapSerpApiShoppingItem(item, label || slot))
          .filter(Boolean);

        const cacheableResult = {
          integrationStatus: 'configured',
          provider: 'serpapi',
          products: mappedProducts,
          cacheHit: false,
          ...(mappedProducts.length === 0 ? { _emptyProviderResults: true } : {}),
        };

        if (mappedProducts.length > 0) {
          writeCacheEntry(stageCacheKey, cacheableResult, {
            now: nowFn(),
            ttlMs: cacheTtlMs,
            maxEntries: cacheMaxEntries,
          });
        }

        return cacheableResult;
      } catch (error) {
        const isTimeout =
          error?.name === 'AbortError' || controller.signal.aborted;
        const code = isTimeout ? 'SHOPPING_TIMEOUT' : 'SHOPPING_PROVIDER_ERROR';
        const errorName = sanitizeErrorName(error?.name) || 'Error';
        const rawCauseCode = error?.cause?.code ?? error?.code ?? null;
        const safeCauseCode = sanitizeSystemErrorCode(rawCauseCode);
        const errorCategory = classifyNetworkErrorCategory({
          isTimeout,
          errorName,
          errorCode: safeCauseCode,
        });

        emitShoppingLog('warn', {
          operation: 'searchSerpApiShoppingProducts',
          code,
          provider,
          cacheHit: false,
          cacheOutcome: 'miss',
          errorCategory,
          slot: safeSlot,
          occasion: safeOccasion,
          sanitizedQuery: queryText,
          queryStage,
          errorName,
          errorCode: safeCauseCode,
        });
        return {
          integrationStatus: 'unavailable',
          provider: null,
          products: [],
          cacheHit: false,
          errorCode: code,
          note: CONTROLLED_ERRORS[code],
        };
      } finally {
        clearTimeout(timer);
      }
    };

    const promise = runHttpAttempt().finally(() => {
      inFlightRequests.delete(stageCacheKey);
    });
    inFlightRequests.set(stageCacheKey, promise);

    return promise;
  };

  // Attempt 1: Primary normalized query with relaxed upstream max_price headroom
  const primaryResult = await executeSingleStageLookup({
    queryText: normalizedPrimary,
    queryStage: 'primary',
    includeMaxPrice: true,
    relaxMaxPrice: true,
  });

  if (
    primaryResult.integrationStatus === 'configured' &&
    primaryResult._emptyProviderResults === true
  ) {
    // Attempt 2: Retry same query WITHOUT max_price if primary had a price ceiling,
    // otherwise try the broader fallback query without price ceiling.
    const hadMaxPrice =
      typeof effectiveBudget?.maxInr === 'number' &&
      Number.isFinite(effectiveBudget.maxInr) &&
      effectiveBudget.maxInr > 0;
    const retryQuery = hadMaxPrice
      ? normalizedPrimary
      : canAttemptFallback
        ? explicitFallback
        : null;

    if (retryQuery) {
      const fallbackResult = await executeSingleStageLookup({
        queryText: retryQuery,
        queryStage: 'fallback',
        includeMaxPrice: false,
        relaxMaxPrice: false,
      });
      return finalizePublicResult(fallbackResult);
    }
  }

  return finalizePublicResult(primaryResult);
};


import { createUserWindowRateLimiter } from './llmStylingService.js';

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

const emitShoppingLog = (
  level,
  {
    operation,
    code,
    provider,
    statusCode = null,
    cacheHit = null,
    errorCategory = null,
    errorName = null,
    errorCode = null,
  }
) => {
  const safeName = sanitizeErrorName(errorName);
  const safeErrCode = sanitizeSystemErrorCode(errorCode);
  const entry = {
    operation,
    code,
    provider,
    ...(typeof statusCode === 'number' ? { statusCode } : {}),
    ...(typeof cacheHit === 'boolean' ? { cacheHit } : {}),
    ...(typeof errorCategory === 'string' && errorCategory ? { errorCategory } : {}),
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

/**
 * Fetches live Google Shopping results via SerpApi for a single missing-item query.
 * Returns normalized-ready raw products (`products[]`) or controlled `not_configured` /
 * `unavailable` status without throwing secrets or raw upstream errors.
 */
export const searchSerpApiShoppingProducts = async ({
  slot,
  label,
  query,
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

  const normalizedQuery = String(query || label || slot || '').trim();
  if (!normalizedQuery) {
    return {
      integrationStatus: 'unavailable',
      provider: null,
      products: [],
      errorCode: 'SHOPPING_PROVIDER_ERROR',
      note: CONTROLLED_ERRORS.SHOPPING_PROVIDER_ERROR,
    };
  }

  const now = nowFn();
  const cacheKey = buildShoppingCacheKey({
    provider,
    query: normalizedQuery,
    effectiveBudget,
  });

  const cached = readValidCacheEntry(cacheKey, now);
  if (cached) {
    return {
      ...cached,
      cacheHit: true,
    };
  }

  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const executeLookup = async () => {
    const searchParams = new URLSearchParams({
      engine: 'google_shopping',
      q: normalizedQuery,
      gl: 'in',
      google_domain: 'google.co.in',
      hl: 'en',
      direct_link: 'true',
      api_key: apiKey || 'test-injected-client-key',
    });

    if (
      typeof effectiveBudget?.minInr === 'number' &&
      Number.isFinite(effectiveBudget.minInr) &&
      effectiveBudget.minInr > 0
    ) {
      searchParams.set('min_price', String(Math.round(effectiveBudget.minInr)));
    }
    if (
      typeof effectiveBudget?.maxInr === 'number' &&
      Number.isFinite(effectiveBudget.maxInr) &&
      effectiveBudget.maxInr > 0
    ) {
      searchParams.set('max_price', String(Math.round(effectiveBudget.maxInr)));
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
          errorCategory: 'http_error',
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
          errorCategory: 'invalid_json',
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
          errorCategory: 'invalid_json',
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
            errorCategory: 'empty_provider_results',
          });
          const emptyCacheableResult = {
            integrationStatus: 'configured',
            provider: 'serpapi',
            products: [],
            cacheHit: false,
          };
          writeCacheEntry(cacheKey, emptyCacheableResult, {
            now: nowFn(),
            ttlMs: cacheTtlMs,
            maxEntries: cacheMaxEntries,
          });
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
          errorCategory: 'provider_error_payload',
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
        : [];
      const mappedProducts = rawResults
        .map((item) => mapSerpApiShoppingItem(item, label || slot))
        .filter(Boolean);

      const cacheableResult = {
        integrationStatus: 'configured',
        provider: 'serpapi',
        products: mappedProducts,
        cacheHit: false,
      };

      writeCacheEntry(cacheKey, cacheableResult, {
        now: nowFn(),
        ttlMs: cacheTtlMs,
        maxEntries: cacheMaxEntries,
      });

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
        errorCategory,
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

  const promise = executeLookup().finally(() => {
    inFlightRequests.delete(cacheKey);
  });
  inFlightRequests.set(cacheKey, promise);

  return promise;
};


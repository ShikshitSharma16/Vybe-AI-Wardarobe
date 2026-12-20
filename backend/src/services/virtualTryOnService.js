import { createUserWindowRateLimiter } from './llmStylingService.js';
import {
  enrichMissingItemsWithShoppingGuidance,
  resolveAuthoritativeOutfitPurchaseState,
} from './shoppingService.js';
import {
  analyzeWeatherWardrobeNeeds,
  mergeWeatherMissingItems,
} from './weatherStylingService.js';
import { fetchWeatherContext } from './weatherService.js';
import { validateVisionImageBuffer } from './visionStylingService.js';

/**
 * Virtual Try-On Engine & Authoritative Completeness Adapter
 *
 * Active Provider: Wearo Direct API (https://api.wearo.io/functions/v1/tryon-api)
 * Rollback Provider: FASHN AI REST API (https://api.fashn.ai/v1) when TRYON_PROVIDER=fashn
 * - Supports upper-body ('tops'), lower-body ('bottoms'), and full/traditional ('one-pieces')
 *   garments via sequential multi-pass inference (lower -> upper -> outerwear layer).
 * - Does NOT invent footwear or accessories when unsupported by the image synthesis endpoint;
 *   unsupported categories are explicitly surfaced in `unsupportedItems`.
 * - Personal photos and downloaded provider results are kept strictly in authenticated ephemeral
 *   TTL storage (never exposed as public URLs or logged).
 */

export const DEFAULT_TRYON_PROVIDER = 'wearo';
export const WEARO_API_URL = 'https://api.wearo.io/functions/v1/tryon-api';
export const FASHN_API_BASE_URL = 'https://api.fashn.ai/v1';
export const FASHN_TRYON_MODEL_VERSION = 'tryon-v1.6';
export const DEFAULT_TRYON_MODEL_VERSION = 'wearo-tryon-api';
export const DEFAULT_TRYON_TIMEOUT_MS = 160_000;
export const MAX_TRYON_IMAGE_BYTES = 5 * 1024 * 1024;
export const MIN_PERSON_IMAGE_WIDTH = 256;
export const MIN_PERSON_IMAGE_HEIGHT = 384;

export const TRYON_RATE_LIMIT = {
  maxRequests: 6,
  windowMs: 60_000,
};

const tryOnRateLimiter = createUserWindowRateLimiter(TRYON_RATE_LIMIT);

let testTryOnClient = null;

export const BUILTIN_TRYON_MODELS = Object.freeze([
  {
    id: 'studio-woman',
    label: 'Studio Model A',
    poseLabel: 'Full-Body Neutral · Daylight',
  },
  {
    id: 'studio-man',
    label: 'Studio Model B',
    poseLabel: 'Full-Body Neutral · Daylight',
  },
]);

const UPPER_TRYON_CATEGORIES = new Set([
  'shirt',
  't-shirt',
  'tshirt',
  'top',
  'blouse',
  'polo',
  'sweater',
  'hoodie',
  'sweatshirt',
  'jacket',
  'blazer',
  'coat',
  'cardigan',
  'overshirt',
  'trench',
]);

const LOWER_TRYON_CATEGORIES = new Set([
  'trousers',
  'jeans',
  'pants',
  'trackpants',
  'track pants',
  'joggers',
  'sweatpants',
  'cargo pants',
  'shorts',
  'skirt',
  'chinos',
  'slacks',
]);

const ONE_PIECE_TRYON_CATEGORIES = new Set([
  'dress',
  'kurta',
  'kurti',
  'saree',
  'suit',
  'sherwani',
  'jumpsuit',
  'traditional',
]);

const OUTERWEAR_CATEGORIES = new Set([
  'jacket',
  'blazer',
  'coat',
  'hoodie',
  'cardigan',
  'overshirt',
  'trench',
]);

export const getConfiguredTryOnProvider = () => {
  const raw = String(process.env.TRYON_PROVIDER || '').trim().toLowerCase();
  if (raw === 'fashn' || raw === 'wearo') {
    return raw;
  }
  return DEFAULT_TRYON_PROVIDER;
};

export const getConfiguredTryOnApiKey = (
  provider = getConfiguredTryOnProvider()
) => {
  if (provider === 'fashn') {
    return String(process.env.FASHN_API_KEY || '').trim();
  }
  return String(process.env.WEARO_API_KEY || '').trim();
};

export const getConfiguredTryOnTimeoutMs = () => {
  const raw = Number(process.env.TRYON_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 5000 && raw <= 300_000) {
    return Math.round(raw);
  }
  return DEFAULT_TRYON_TIMEOUT_MS;
};

export const isTryOnProviderConfigured = () =>
  Boolean(testTryOnClient || getConfiguredTryOnApiKey());

export const setTryOnClientForTests = (client) => {
  testTryOnClient = client || null;
};

export const resetTryOnClientForTests = () => {
  testTryOnClient = null;
};

export const resetTryOnRateLimitsForTests = () => {
  tryOnRateLimiter.reset();
};

export const checkTryOnUserRateLimit = (userId) =>
  tryOnRateLimiter.check(userId);

export const getTryOnConfigSummary = () => {
  const provider = getConfiguredTryOnProvider();
  const configured = isTryOnProviderConfigured();
  return {
    provider,
    modelVersion:
      provider === 'fashn'
        ? FASHN_TRYON_MODEL_VERSION
        : DEFAULT_TRYON_MODEL_VERSION,
    configured,
    integrationStatus: configured ? 'configured' : 'not_configured',
    supportedCategories: ['top', 'bottom', 'outerwear', 'one-pieces'],
    unsupportedCategories: ['shoes', 'accessory'],
    retentionMinutes: 30,
    privacySummary: {
      publicUrlsUsedForPersonalPhotos: false,
      trainsOnPersonalPhotos: false,
      retentionNote:
        'Personal photographs and generated try-on previews expire automatically after 30 minutes or immediately when deleted.',
    },
  };
};

/**
 * Lightweight binary dimension inspector for PNG, JPEG, and WebP without external native deps.
 */
export const extractImageDimensions = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 24) return null;
  if (mimeType === 'image/png' && buffer.length >= 24) {
    return {
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }
  if (mimeType === 'image/webp' && buffer.length >= 30) {
    const chunkType = buffer.toString('ascii', 12, 16);
    if (chunkType === 'VP8 ' && buffer.length >= 30) {
      return {
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunkType === 'VP8L' && buffer.length >= 25) {
      const b0 = buffer[21];
      const b1 = buffer[22];
      const b2 = buffer[23];
      const b3 = buffer[24];
      const bits = b0 | (b1 << 8) | (b2 << 16) | (b3 << 24);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
    if (chunkType === 'VP8X' && buffer.length >= 30) {
      return {
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
      };
    }
  }
  if (mimeType === 'image/jpeg') {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return {
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      const segmentLen = buffer.readUInt16BE(offset + 2);
      if (segmentLen < 2) break;
      offset += 2 + segmentLen;
    }
  }
  return null;
};

/**
 * Validates uploaded person photo buffer: MIME allowlist, <=5MB, magic bytes, and minimum full-body dimensions.
 */
export const validatePersonPhotoBuffer = (imageBuffer, mimeType) => {
  const baseCheck = validateVisionImageBuffer(imageBuffer, mimeType);
  if (!baseCheck.ok) return baseCheck;

  const dimensions = extractImageDimensions(imageBuffer, baseCheck.mimeType);
  if (
    dimensions &&
    (dimensions.width < MIN_PERSON_IMAGE_WIDTH ||
      dimensions.height < MIN_PERSON_IMAGE_HEIGHT)
  ) {
    return {
      ok: false,
      code: 'TRYON_IMAGE_TOO_SMALL',
      message: `Photograph resolution (${dimensions.width}×${dimensions.height}) is too small for clear full-body try-on. Use at least ${MIN_PERSON_IMAGE_WIDTH}×${MIN_PERSON_IMAGE_HEIGHT}px.`,
    };
  }

  return {
    ok: true,
    mimeType: baseCheck.mimeType,
    dimensions,
  };
};

const DISTINCT_CLOTHING_TYPE_MAP = Object.freeze({
  trackpants: 'Trackpants',
  'track pants': 'Trackpants',
  sweatpants: 'Sweatpants',
  joggers: 'Joggers',
  trousers: 'Trousers',
  jeans: 'Jeans',
  shorts: 'Shorts',
  pants: 'Pants',
  'cargo pants': 'Cargo Pants',
  chinos: 'Chinos',
  slacks: 'Slacks',
  't-shirt': 'T-shirt',
  tshirt: 'T-shirt',
  shirt: 'Shirt',
  jacket: 'Jacket',
  blazer: 'Blazer',
  coat: 'Coat',
  hoodie: 'Hoodie',
  sweatshirt: 'Sweatshirt',
  sweater: 'Sweater',
  dress: 'Dress',
});

/**
 * Resolves the exact clothingType hint sent to Wearo while preserving distinct
 * lower-body categories (Trackpants, Trousers, Jeans, Shorts never collapse into Shorts).
 */
export const resolveWearoClothingType = (garment, tryOnCategory = null) => {
  const rawCategory = String(garment?.category || '').trim();
  const lower = rawCategory.toLowerCase();
  if (lower && DISTINCT_CLOTHING_TYPE_MAP[lower]) {
    return DISTINCT_CLOTHING_TYPE_MAP[lower];
  }
  if (rawCategory) {
    return rawCategory;
  }
  return tryOnCategory || 'Apparel';
};

const extractSafeImageHost = (imageUrl) => {
  try {
    const parsed = new URL(String(imageUrl || '').trim());
    return `${parsed.host}${parsed.pathname.slice(0, 48)}`;
  } catch {
    return 'invalid-url';
  }
};

/**
 * Privacy-safe structured diagnostic logger for Virtual Try-On.
 * Never logs API keys, personal image Base64 data, or personal photo URLs.
 */
export const logTryOnDiagnostic = (event, details = {}) => {
  console.info('[vybe:tryon]', {
    event,
    ...details,
  });
};

/**
 * Maps a VYBE garment category + slot onto the virtual try-on model's supported layer type.
 * Returns supported: false if the garment belongs to an unsupported visual layer (e.g., shoes, accessories).
 */
export const resolveGarmentTryOnLayer = (garment, slotHint = null) => {
  const catLower = String(garment?.category || '')
    .trim()
    .toLowerCase();
  const slotLower = String(slotHint || inferSlotFromCategory(catLower))
    .trim()
    .toLowerCase();

  if (ONE_PIECE_TRYON_CATEGORIES.has(catLower) || slotLower === 'traditional') {
    const clothingType = resolveWearoClothingType(garment, 'one-pieces');
    return {
      supported: true,
      tryOnCategory: 'one-pieces',
      clothingType,
      passOrder: 0,
      isOuterwear: false,
    };
  }
  if (LOWER_TRYON_CATEGORIES.has(catLower) || slotLower === 'bottom') {
    const clothingType = resolveWearoClothingType(garment, 'bottoms');
    return {
      supported: true,
      tryOnCategory: 'bottoms',
      clothingType,
      passOrder: 1,
      isOuterwear: false,
    };
  }
  if (OUTERWEAR_CATEGORIES.has(catLower) || slotLower === 'outerwear') {
    const clothingType = resolveWearoClothingType(garment, 'tops');
    return {
      supported: true,
      tryOnCategory: 'tops',
      clothingType,
      passOrder: 3,
      isOuterwear: true,
    };
  }
  if (UPPER_TRYON_CATEGORIES.has(catLower) || slotLower === 'top') {
    const clothingType = resolveWearoClothingType(garment, 'tops');
    return {
      supported: true,
      tryOnCategory: 'tops',
      clothingType,
      passOrder: 2,
      isOuterwear: false,
    };
  }

  const isFootwear = slotLower === 'shoes';
  const activeModelVersion = getTryOnConfigSummary().modelVersion;
  return {
    supported: false,
    tryOnCategory: null,
    clothingType: null,
    passOrder: 99,
    isOuterwear: false,
    reason: isFootwear
      ? `Footwear (${garment?.category || 'Shoes'}) is not synthesized by ${activeModelVersion} (single-garment apparel API) and remains preserved in your outfit summary.`
      : `${garment?.category || slotHint || 'Item'} is not synthesized by ${activeModelVersion} and is shown cleanly in your look summary.`,
  };
};

/**
 * Pre-generation validation verifying garment IDs, categories/subcategories,
 * exact image URLs (preserving original wardrobe image without cropping), model selection, and consent.
 */
export const validateTryOnGenerationInputs = ({
  modelType,
  builtinModelId,
  selectedGarments = [],
  photoConsentGranted = false,
  fitDisclaimerAccepted = false,
}) => {
  if (modelType !== 'builtin' && modelType !== 'personal') {
    return {
      ok: false,
      status: 400,
      code: 'TRYON_INVALID_MODEL_TYPE',
      message: 'modelType must be either "builtin" or "personal".',
    };
  }
  if (
    modelType === 'builtin' &&
    !BUILTIN_TRYON_MODELS.some((m) => m.id === builtinModelId)
  ) {
    return {
      ok: false,
      status: 400,
      code: 'TRYON_INVALID_BUILTIN_MODEL',
      message: 'Unsupported built-in studio model identifier.',
    };
  }
  if (
    modelType === 'personal' &&
    (!photoConsentGranted || !fitDisclaimerAccepted)
  ) {
    return {
      ok: false,
      status: 400,
      code: 'TRYON_CONSENT_REQUIRED',
      message:
        'Explicit consent and AI fit disclaimer confirmation are required before processing a personal photograph.',
    };
  }
  if (!Array.isArray(selectedGarments) || selectedGarments.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'TRYON_NO_GARMENTS',
      message: 'At least one owned garment must be selected for Virtual Try-On.',
    };
  }

  const supportedItems = [];
  const unsupportedItems = [];

  for (const garment of selectedGarments) {
    const rawCategory = String(garment?.category || '').trim();
    if (!rawCategory) {
      return {
        ok: false,
        status: 400,
        code: 'TRYON_INVALID_GARMENT_CATEGORY',
        message: 'One or more selected garments are missing a category.',
      };
    }

    const layer = resolveGarmentTryOnLayer(garment);
    if (layer.supported) {
      const exactImageUrl =
        typeof garment?.imageUrl === 'string' ? garment.imageUrl.trim() : '';
      if (!isValidHttpUrl(exactImageUrl)) {
        return {
          ok: false,
          status: 400,
          code: 'TRYON_INVALID_GARMENT_IMAGE',
          message: `Selected garment "${garment?.name || rawCategory}" does not have an available image URL.`,
        };
      }
      supportedItems.push({
        garmentId: String(garment._id),
        slot:
          layer.tryOnCategory === 'bottoms'
            ? 'bottom'
            : layer.tryOnCategory === 'one-pieces'
              ? 'traditional'
              : layer.isOuterwear
                ? 'outerwear'
                : 'top',
        name: garment.name,
        category: rawCategory,
        subcategory: garment.style || null,
        tryOnCategory: layer.tryOnCategory,
        clothingType: layer.clothingType,
        imageUrl: exactImageUrl,
        imageHost: extractSafeImageHost(exactImageUrl),
        passOrder: layer.passOrder,
      });
    } else {
      unsupportedItems.push({
        garmentId: String(garment._id),
        slot: inferSlotFromCategory(rawCategory) === 'shoes' ? 'shoes' : 'other',
        name: garment.name,
        category: rawCategory,
        reason: layer.reason,
      });
    }
  }

  supportedItems.sort((a, b) => a.passOrder - b.passOrder);

  if (supportedItems.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'TRYON_NO_SUPPORTED_LAYERS',
      message:
        'None of the selected garments are supported for Virtual Try-On synthesis (supported: tops, bottoms, outerwear, full-body).',
      unsupportedItems,
    };
  }

  return {
    ok: true,
    supportedItems,
    unsupportedItems,
  };
};

const inferSlotFromCategory = (category = '') => {
  const lower = String(category).trim().toLowerCase();
  if (ONE_PIECE_TRYON_CATEGORIES.has(lower)) return 'traditional';
  if (LOWER_TRYON_CATEGORIES.has(lower)) return 'bottom';
  if (OUTERWEAR_CATEGORIES.has(lower)) return 'outerwear';
  if (UPPER_TRYON_CATEGORIES.has(lower)) return 'top';
  if (
    lower.includes('shoe') ||
    lower.includes('sneaker') ||
    lower.includes('boot') ||
    lower.includes('loafer') ||
    lower.includes('sandal')
  ) {
    return 'shoes';
  }
  return 'accessory';
};

/**
 * Evaluates outfit completeness and 4-group classification using VYBE's authoritative
 * Tasks 21E-21F weather + shopping completeness logic (zero duplicate business rules).
 */
export const evaluateTryOnOutfitCompleteness = async ({
  allGarments = [],
  selectedGarments = [],
  profile = {},
  occasion = 'Casual',
  title = 'Selected Outfit',
  weatherParams = null,
}) => {
  const selectedIds = new Set(selectedGarments.map((g) => String(g._id)));

  const items = selectedGarments.map((garment) => ({
    slot: inferSlotFromCategory(garment.category),
    garment,
  }));

  const hasBottom = items.some((i) => i.slot === 'bottom' || i.slot === 'traditional');
  const hasTop = items.some((i) => i.slot === 'top' || i.slot === 'traditional');
  const hasShoes = items.some((i) => i.slot === 'shoes');

  const baseMissingItems = [];
  if (!hasTop) {
    baseMissingItems.push({
      slot: 'top',
      label: 'Shirt or Top',
      reason: 'Required upper garment for a complete outfit.',
      priority: 'high',
      importance: 'essential',
      requirementType: 'essential',
    });
  }
  if (!hasBottom) {
    baseMissingItems.push({
      slot: 'bottom',
      label: 'Trousers or Bottom',
      reason: 'Required lower garment for a complete outfit.',
      priority: 'high',
      importance: 'essential',
      requirementType: 'essential',
    });
  }
  if (!hasShoes) {
    baseMissingItems.push({
      slot: 'shoes',
      label: occasion === 'Formal' ? 'Formal Dress Shoes' : 'Versatile Footwear',
      reason: 'Footwear is missing from the selected outfit combination.',
      priority: 'medium',
      importance: 'essential',
      requirementType: 'essential',
    });
  }

  let liveWeather = null;
  if (weatherParams && (weatherParams.location || (weatherParams.lat != null && weatherParams.lon != null))) {
    liveWeather = await fetchWeatherContext({
      latitude: weatherParams.lat ?? null,
      longitude: weatherParams.lon ?? null,
      locationName: weatherParams.location || null,
      targetDay: weatherParams.targetDay === 'tomorrow' ? 'tomorrow' : 'today',
      departureHour: weatherParams.departureHour ?? null,
      timeOfDay: weatherParams.timeOfDay ?? null,
    });
  }

  const syntheticOutfit = {
    title,
    occasion,
    items,
    missingItems: baseMissingItems,
  };

  const weatherGuidance = liveWeather?.ok
    ? analyzeWeatherWardrobeNeeds({
        garments: allGarments,
        outfit: syntheticOutfit,
        weatherContext: liveWeather,
      })
    : null;

  const missingWithWeather = weatherGuidance
    ? mergeWeatherMissingItems(baseMissingItems, weatherGuidance)
    : baseMissingItems;

  const enrichedMissing = await enrichMissingItemsWithShoppingGuidance(
    missingWithWeather,
    {
      occasion,
      budgetPreference: profile?.budgetPreference || 'flexible',
      overallBudgetInr: profile?.overallBudgetInr ?? null,
      categoryBudgetsInr: profile?.categoryBudgetsInr ?? null,
      pairedColors: selectedGarments.map((g) => g.color).filter(Boolean),
    }
  );

  const reconciled = resolveAuthoritativeOutfitPurchaseState({
    missingItems: enrichedMissing,
    weatherGuidance,
    weatherVerified: Boolean(liveWeather?.ok),
    occasion,
    pairedColors: selectedGarments.map((g) => g.color).filter(Boolean),
  });

  // Classify A / B / C / D cleanly without mixing optional with essential
  const selectedItems = items.map(({ slot, garment }) => {
    const layer = resolveGarmentTryOnLayer(garment, slot);
    return {
      slot,
      garment,
      owned: true,
      supportedForTryOn: layer.supported,
      tryOnCategory: layer.tryOnCategory,
      unsupportedReason: layer.supported ? null : layer.reason,
    };
  });

  const availableAlternatives = allGarments
    .filter((g) => !selectedIds.has(String(g._id)))
    .map((garment) => {
      const slot = inferSlotFromCategory(garment.category);
      const layer = resolveGarmentTryOnLayer(garment, slot);
      return {
        slot,
        garment,
        owned: true,
        supportedForTryOn: layer.supported,
        tryOnCategory: layer.tryOnCategory,
      };
    });

  const missingEssentials = [];
  const optionalAdditions = [];

  for (const item of reconciled.authoritativeMissingItems) {
    const isEssential =
      item.requirementType === 'essential' ||
      item.requirementType === 'weather_required' ||
      item.importance === 'essential' ||
      item.priority === 'high';
    if (isEssential) {
      missingEssentials.push(item);
    } else {
      optionalAdditions.push(item);
    }
  }

  const supportedItems = selectedItems
    .filter((i) => i.supportedForTryOn)
    .sort((a, b) => {
      const orderA = resolveGarmentTryOnLayer(a.garment, a.slot).passOrder;
      const orderB = resolveGarmentTryOnLayer(b.garment, b.slot).passOrder;
      return orderA - orderB;
    });

  const unsupportedTryOnItems = selectedItems
    .filter((i) => !i.supportedForTryOn)
    .map((i) => ({
      garmentId: String(i.garment._id),
      slot: i.slot,
      name: i.garment.name,
      category: i.garment.category,
      reason: i.unsupportedReason,
    }));

  return {
    selectedItems,
    availableAlternatives,
    missingEssentials,
    optionalAdditions,
    purchaseStatus: reconciled.purchaseStatus,
    weather: liveWeather?.ok ? liveWeather : null,
    weatherGuidance: weatherGuidance || null,
    tryOnCompatibility: {
      supportedCount: supportedItems.length,
      unsupportedItems: unsupportedTryOnItems,
      canGenerate: supportedItems.length > 0,
    },
  };
};

const sleepWithAbort = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Virtual Try-On request cancelled.');
      abortErr.code = 'TRYON_CANCELLED';
      reject(abortErr);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Virtual Try-On request cancelled.');
      abortErr.code = 'TRYON_CANCELLED';
      reject(abortErr);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const createPassTimeoutSignal = (externalSignal, timeoutMs) => {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut && !externalSignal?.aborted,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
};

const isValidHttpUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const mapWearoHttpError = (status, payload) => {
  const rawDetail =
    typeof payload?.error === 'string'
      ? payload.error
      : typeof payload?.message === 'string'
        ? payload.message
        : '';

  if (status === 401) {
    const err = new Error(
      'Virtual Try-On provider authentication failed. Verify server WEARO_API_KEY configuration.'
    );
    err.statusCode = 401;
    err.code = 'TRYON_PROVIDER_AUTH_ERROR';
    return err;
  }
  if (status === 402) {
    const err = new Error(
      'Virtual Try-On credits are exhausted or demo cap reached. Please top up Wearo credits to continue.'
    );
    err.statusCode = 402;
    err.code = 'TRYON_INSUFFICIENT_CREDITS';
    return err;
  }
  if (status === 403) {
    const err = new Error(
      'Virtual Try-On API key is inactive or restricted for this request.'
    );
    err.statusCode = 403;
    err.code = 'TRYON_PROVIDER_FORBIDDEN';
    return err;
  }
  if (status === 422) {
    const err = new Error(
      rawDetail ||
        'The selected photograph or garment image was rejected by the Virtual Try-On provider.'
    );
    err.statusCode = 422;
    err.code = 'TRYON_CONTENT_REJECTED';
    return err;
  }
  if (status === 429) {
    const err = new Error(
      'Virtual Try-On provider is rate-limited. Please wait a moment and try again.'
    );
    err.statusCode = 429;
    err.code = 'TRYON_PROVIDER_RATE_LIMITED';
    return err;
  }
  if (status === 503) {
    const err = new Error(
      'Virtual Try-On service is temporarily unavailable. Please try again shortly.'
    );
    err.statusCode = 503;
    err.code = 'TRYON_PROVIDER_UNAVAILABLE';
    return err;
  }

  const err = new Error(
    status >= 500
      ? 'Virtual Try-On generation failed on the provider. Please try again.'
      : rawDetail || `Virtual Try-On provider returned HTTP ${status}.`
  );
  err.statusCode = status >= 400 ? status : 502;
  err.code =
    status >= 500 ? 'TRYON_GENERATION_FAILED' : 'TRYON_PROVIDER_ERROR';
  return err;
};

const defaultWearoRunPass = async (
  { modelImageDataUri, garmentImageUrl, clothingType },
  { apiKey, signal, timeoutMs }
) => {
  if (!modelImageDataUri || typeof modelImageDataUri !== 'string') {
    const err = new Error('Person image data is missing for Virtual Try-On.');
    err.statusCode = 400;
    err.code = 'TRYON_INVALID_IMAGE';
    throw err;
  }
  if (
    !garmentImageUrl ||
    typeof garmentImageUrl !== 'string' ||
    (!isValidHttpUrl(garmentImageUrl) && !garmentImageUrl.startsWith('data:image/'))
  ) {
    const err = new Error(
      'Selected garment does not have a valid image URL for Virtual Try-On.'
    );
    err.statusCode = 400;
    err.code = 'TRYON_INVALID_GARMENT_IMAGE';
    throw err;
  }

  const passTimeout = createPassTimeoutSignal(signal, timeoutMs);
  try {
    let response;
    try {
      response = await fetch(WEARO_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({
          userPhoto: modelImageDataUri,
          productImage: garmentImageUrl,
          ...(clothingType ? { clothingType } : {}),
        }),
        signal: passTimeout.signal,
      });
    } catch (fetchErr) {
      if (signal?.aborted) {
        const abortErr = new Error('Virtual Try-On request cancelled.');
        abortErr.code = 'TRYON_CANCELLED';
        throw abortErr;
      }
      if (passTimeout.didTimeout() || fetchErr?.name === 'AbortError') {
        const timeoutErr = new Error(
          'Virtual Try-On generation timed out. Please try again.'
        );
        timeoutErr.statusCode = 504;
        timeoutErr.code = 'TRYON_TIMEOUT';
        throw timeoutErr;
      }
      const netErr = new Error(
        'Unable to reach the Virtual Try-On provider. Please try again.'
      );
      netErr.statusCode = 502;
      netErr.code = 'TRYON_PROVIDER_UNAVAILABLE';
      throw netErr;
    }

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw mapWearoHttpError(response.status, payload);
    }

    if (!payload || typeof payload !== 'object' || payload.success !== true) {
      if (payload && typeof payload === 'object' && payload.error) {
        throw mapWearoHttpError(502, payload);
      }
      const malformedErr = new Error(
        'Virtual Try-On provider returned an unexpected response.'
      );
      malformedErr.statusCode = 502;
      malformedErr.code = 'TRYON_MALFORMED_RESPONSE';
      throw malformedErr;
    }

    if (!isValidHttpUrl(payload.resultUrl)) {
      const emptyErr = new Error(
        'Virtual Try-On completed without a valid result image URL.'
      );
      emptyErr.statusCode = 502;
      emptyErr.code = 'TRYON_EMPTY_OUTPUT';
      throw emptyErr;
    }

    // Download generated image immediately into private ephemeral storage
    // so the public provider URL is never exposed or persisted.
    let imgRes;
    try {
      imgRes = await fetch(payload.resultUrl, { signal: passTimeout.signal });
    } catch (imgErr) {
      if (signal?.aborted) {
        const abortErr = new Error('Virtual Try-On request cancelled.');
        abortErr.code = 'TRYON_CANCELLED';
        throw abortErr;
      }
      if (passTimeout.didTimeout() || imgErr?.name === 'AbortError') {
        const timeoutErr = new Error(
          'Virtual Try-On image download timed out. Please try again.'
        );
        timeoutErr.statusCode = 504;
        timeoutErr.code = 'TRYON_TIMEOUT';
        throw timeoutErr;
      }
      const fetchErr = new Error(
        'Failed to retrieve generated Virtual Try-On image.'
      );
      fetchErr.statusCode = 502;
      fetchErr.code = 'TRYON_OUTPUT_FETCH_FAILED';
      throw fetchErr;
    }

    if (!imgRes.ok) {
      const err = new Error(
        'Failed to retrieve generated Virtual Try-On image.'
      );
      err.statusCode = 502;
      err.code = 'TRYON_OUTPUT_FETCH_FAILED';
      throw err;
    }

    const arrayBuf = await imgRes.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength === 0) {
      const err = new Error(
        'Virtual Try-On provider returned an empty image file.'
      );
      err.statusCode = 502;
      err.code = 'TRYON_EMPTY_OUTPUT';
      throw err;
    }

    const mimeType =
      imgRes.headers.get('content-type')?.split(';')[0]?.trim() || 'image/png';
    const base64 = Buffer.from(arrayBuf).toString('base64');
    const creditsRemaining =
      typeof payload.creditsRemaining === 'number' &&
      Number.isFinite(payload.creditsRemaining)
        ? payload.creditsRemaining
        : null;

    return {
      base64,
      mimeType,
      predictionId:
        typeof payload.tryOnId === 'string' && payload.tryOnId.trim()
          ? payload.tryOnId.trim()
          : null,
      creditsRemaining,
    };
  } finally {
    passTimeout.cleanup();
  }
};

const defaultFashnSubmitPass = async (
  { modelImageDataUri, garmentImageUrl, category },
  { apiKey, signal }
) => {
  const response = await fetch(`${FASHN_API_BASE_URL}/run`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model_name: DEFAULT_TRYON_MODEL_VERSION,
      inputs: {
        model_image: modelImageDataUri,
        garment_image: garmentImageUrl,
        category,
        mode: 'balanced',
      },
    }),
    signal,
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.id) {
    const err = new Error(
      payload?.message ||
        payload?.error ||
        `Virtual Try-On provider returned HTTP ${response.status}.`
    );
    err.statusCode = response.status >= 400 ? response.status : 502;
    err.code =
      response.status === 429
        ? 'TRYON_PROVIDER_RATE_LIMITED'
        : 'TRYON_PROVIDER_ERROR';
    throw err;
  }

  return payload.id;
};

const defaultFashnPollPass = async (predictionId, { apiKey, signal, timeoutMs }) => {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const res = await fetch(`${FASHN_API_BASE_URL}/status/${predictionId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal,
    });
    const statusPayload = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(
        statusPayload?.message || `Failed to poll Virtual Try-On status (${res.status}).`
      );
      err.statusCode = 502;
      err.code = 'TRYON_POLL_FAILED';
      throw err;
    }

    const status = String(statusPayload?.status || '').toLowerCase();
    if (status === 'completed') {
      const outputUrl = Array.isArray(statusPayload?.output)
        ? statusPayload.output[0]
        : statusPayload?.output;
      if (!outputUrl || typeof outputUrl !== 'string') {
        const err = new Error('Virtual Try-On completed without an output image.');
        err.statusCode = 502;
        err.code = 'TRYON_EMPTY_OUTPUT';
        throw err;
      }
      const imgRes = await fetch(outputUrl, { signal });
      if (!imgRes.ok) {
        const err = new Error('Failed to retrieve generated Virtual Try-On image.');
        err.statusCode = 502;
        err.code = 'TRYON_OUTPUT_FETCH_FAILED';
        throw err;
      }
      const arrayBuf = await imgRes.arrayBuffer();
      const mimeType =
        imgRes.headers.get('content-type')?.split(';')[0]?.trim() || 'image/png';
      const base64 = Buffer.from(arrayBuf).toString('base64');
      return { base64, mimeType };
    }

    if (status === 'failed' || status === 'canceled') {
      const err = new Error(
        statusPayload?.error?.message ||
          'Virtual Try-On generation failed on provider.'
      );
      err.statusCode = 502;
      err.code = 'TRYON_GENERATION_FAILED';
      throw err;
    }

    await sleepWithAbort(1500, signal);
  }

  const timeoutErr = new Error('Virtual Try-On generation timed out.');
  timeoutErr.statusCode = 504;
  timeoutErr.code = 'TRYON_TIMEOUT';
  throw timeoutErr;
};

/**
 * Executes real sequential multi-garment Virtual Try-On inference against the active
 * configured provider (Wearo Direct API by default, or FASHN when TRYON_PROVIDER=fashn,
 * or injected test client in unit tests). Never fabricates results when unconfigured.
 */
export const runSequentialTryOnInference = async ({
  personImageBase64,
  personImageMime,
  supportedLayers = [],
  onProgress,
  signal,
}) => {
  const provider = getConfiguredTryOnProvider();
  if (!isTryOnProviderConfigured()) {
    const missingVar =
      provider === 'fashn' ? 'FASHN_API_KEY' : 'WEARO_API_KEY';
    const err = new Error(
      `Virtual Try-On provider is not configured on the server (missing ${missingVar}).`
    );
    err.statusCode = 503;
    err.code = 'TRYON_PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  if (!Array.isArray(supportedLayers) || supportedLayers.length === 0) {
    const err = new Error(
      'Selected outfit has no supported clothing layers for Virtual Try-On.'
    );
    err.statusCode = 400;
    err.code = 'TRYON_NO_SUPPORTED_LAYERS';
    throw err;
  }

  const apiKey = getConfiguredTryOnApiKey(provider);
  const timeoutMs = getConfiguredTryOnTimeoutMs();

  let currentImageBase64 = personImageBase64;
  let currentImageMime = personImageMime;
  const predictionIds = [];
  let creditsRemaining = null;

  for (let i = 0; i < supportedLayers.length; i += 1) {
    const layer = supportedLayers[i];
    if (signal?.aborted) {
      const abortErr = new Error('Virtual Try-On request cancelled.');
      abortErr.code = 'TRYON_CANCELLED';
      throw abortErr;
    }

    await onProgress?.({
      currentStep: i + 1,
      totalSteps: supportedLayers.length,
      activeLayer: `${layer.name} (${layer.tryOnCategory})`,
    });

    const modelDataUri = `data:${currentImageMime};base64,${currentImageBase64}`;

    if (testTryOnClient) {
      const testResult = await testTryOnClient.runPass({
        step: i + 1,
        totalSteps: supportedLayers.length,
        modelImageDataUri: modelDataUri,
        garmentImageUrl: layer.imageUrl,
        category: layer.tryOnCategory,
        garmentName: layer.name,
        clothingType:
          layer.clothingType || resolveWearoClothingType(layer, layer.tryOnCategory),
        signal,
      });
      if (testResult?.predictionId) {
        predictionIds.push(testResult.predictionId);
      }
      if (
        typeof testResult?.creditsRemaining === 'number' &&
        Number.isFinite(testResult.creditsRemaining)
      ) {
        creditsRemaining = testResult.creditsRemaining;
      }
      if (!testResult?.base64) {
        const emptyErr = new Error('Empty output from Try-On provider.');
        emptyErr.code = 'TRYON_EMPTY_OUTPUT';
        throw emptyErr;
      }
      currentImageBase64 = testResult.base64;
      currentImageMime = testResult.mimeType || 'image/png';
    } else if (provider === 'fashn') {
      const predictionId = await defaultFashnSubmitPass(
        {
          modelImageDataUri: modelDataUri,
          garmentImageUrl: layer.imageUrl,
          category: layer.tryOnCategory,
        },
        { apiKey, signal }
      );
      predictionIds.push(predictionId);
      const output = await defaultFashnPollPass(predictionId, {
        apiKey,
        signal,
        timeoutMs,
      });
      currentImageBase64 = output.base64;
      currentImageMime = output.mimeType;
    } else {
      const output = await defaultWearoRunPass(
        {
          modelImageDataUri: modelDataUri,
          garmentImageUrl: layer.imageUrl,
          clothingType:
            layer.clothingType || resolveWearoClothingType(layer, layer.tryOnCategory),
        },
        { apiKey, signal, timeoutMs }
      );
      if (output.predictionId) {
        predictionIds.push(output.predictionId);
      }
      if (output.creditsRemaining !== null) {
        creditsRemaining = output.creditsRemaining;
      }
      currentImageBase64 = output.base64;
      currentImageMime = output.mimeType;
    }
  }

  return {
    resultImageBase64: currentImageBase64,
    resultImageMime: currentImageMime,
    predictionIds,
    creditsRemaining,
  };
};

import Garment from '../models/Garment.js';
import cloudinary from '../config/cloudinary.js';

const PNG_MAGIC_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_REMOVEBG_BD_URL = 'https://removebg.bd/api/process-image';
const MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_OUTPUT_DIMENSION = 8192;
const DEFAULT_REQUEST_TIMEOUT_MS = 45_000;
const ALLOWED_SOURCE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const isPngBuffer = (buf) =>
  Buffer.isBuffer(buf) && buf.length >= 8 && buf.subarray(0, 8).equals(PNG_MAGIC_BYTES);

/**
 * Inspects binary PNG headers (IHDR + optional tRNS chunk) without native deps.
 * Verifies PNG signature, positive bounded dimensions, and alpha channel support.
 */
export const parsePngMetadata = (buf) => {
  if (!isPngBuffer(buf) || buf.length < 33) {
    return { valid: false, reason: 'Output is not a valid PNG file.' };
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  let hasTrns = false;
  let seenIhdr = false;

  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buf.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = buf.readUInt32BE(dataStart);
      height = buf.readUInt32BE(dataStart + 4);
      bitDepth = buf.readUInt8(dataStart + 8);
      colorType = buf.readUInt8(dataStart + 9);
      seenIhdr = true;
    } else if (type === 'tRNS') {
      hasTrns = true;
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!seenIhdr || width <= 0 || height <= 0) {
    return { valid: false, reason: 'PNG header is missing valid image dimensions.' };
  }
  if (width > MAX_OUTPUT_DIMENSION || height > MAX_OUTPUT_DIMENSION) {
    return { valid: false, reason: `PNG dimensions (${width}x${height}) exceed safety limit.` };
  }

  const hasAlpha = colorType === 4 || colorType === 6 || hasTrns;
  if (!hasAlpha) {
    return {
      valid: false,
      width,
      height,
      bitDepth,
      colorType,
      hasAlpha: false,
      reason: 'PNG response does not include an alpha transparency channel.',
    };
  }

  return { valid: true, width, height, bitDepth, colorType, hasAlpha: true };
};

export const isSafePublicHttpsImageUrl = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const getConfiguredRemoveBgBdApiKey = () =>
  (process.env.REMOVEBG_BD_API_KEY || '').trim();

export const getConfiguredRemoveBgBdUrl = () =>
  (process.env.REMOVEBG_BD_API_URL || DEFAULT_REMOVEBG_BD_URL).trim();

export const CATALOGUE_FRAMING_RULES = Object.freeze({
  upper_body: {
    framing: 'upper_body',
    label: 'Upper-body framing',
    description: 'Waist-up framing keeping sleeves, collar, and hem visible.',
    aspectRatio: '3:4',
    contentPosition: 'top',
  },
  lower_body: {
    framing: 'lower_body',
    label: 'Lower-body framing',
    description: 'Waist-to-feet framing showing full leg silhouette.',
    aspectRatio: '3:4',
    contentPosition: 'center',
  },
  waist_to_knee: {
    framing: 'waist_to_knee',
    label: 'Waist-to-knee framing',
    description: 'Focused lower-body framing from waist to knee.',
    aspectRatio: '3:4',
    contentPosition: 'center',
  },
  three_quarter: {
    framing: 'three_quarter',
    label: 'Three-quarter framing',
    description: 'Upper-body and three-quarter layering framing.',
    aspectRatio: '3:4',
    contentPosition: 'top',
  },
  footwear: {
    framing: 'footwear',
    label: 'Footwear framing',
    description: 'Low-angle footwear-focused composition.',
    aspectRatio: '4:3',
    contentPosition: 'center',
  },
  full_or_detail: {
    framing: 'full_or_detail',
    label: 'Detail framing',
    description: 'Balanced composition suited to garment or accessory shape.',
    aspectRatio: '3:4',
    contentPosition: 'center',
  },
});

const UPPER_BODY_CATEGORIES = new Set([
  'shirt',
  't-shirt',
  'tshirt',
  'tee',
  'top',
  'tops',
  'blouse',
  'polo',
  'kurta',
]);

const LOWER_BODY_CATEGORIES = new Set([
  'trousers',
  'trouser',
  'jeans',
  'jean',
  'trackpants',
  'trackpant',
  'jogger',
  'joggers',
  'pants',
  'chinos',
]);

const SHORTS_CATEGORIES = new Set(['shorts', 'short']);

const THREE_QUARTER_CATEGORIES = new Set([
  'hoodie',
  'jacket',
  'blazer',
  'coat',
  'sweater',
  'sweatshirt',
  'cardigan',
  'outerwear',
]);

const FOOTWEAR_CATEGORIES = new Set([
  'shoes',
  'shoe',
  'footwear',
  'sneakers',
  'sneaker',
  'loafers',
  'boots',
  'sandals',
]);

export const resolveCategoryFraming = (category = '') => {
  const key = String(category || '').trim().toLowerCase();
  if (UPPER_BODY_CATEGORIES.has(key)) return CATALOGUE_FRAMING_RULES.upper_body;
  if (LOWER_BODY_CATEGORIES.has(key)) return CATALOGUE_FRAMING_RULES.lower_body;
  if (SHORTS_CATEGORIES.has(key)) return CATALOGUE_FRAMING_RULES.waist_to_knee;
  if (THREE_QUARTER_CATEGORIES.has(key)) return CATALOGUE_FRAMING_RULES.three_quarter;
  if (FOOTWEAR_CATEGORIES.has(key)) return CATALOGUE_FRAMING_RULES.footwear;
  return CATALOGUE_FRAMING_RULES.full_or_detail;
};

/**
 * Checks whether the official removebg.bd API key (or an explicit custom URL)
 * is configured. Never falls back to local U2-Net/rembg or paid Wearo credits.
 */
export const isFreeCatalogueGeneratorConfigured = () =>
  Boolean(
    getConfiguredRemoveBgBdApiKey() ||
      (process.env.FREE_CATALOGUE_GENERATOR_URL || '').trim()
  );

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const sanitizeErrorMessage = (msg, apiKey) => {
  let text = String(msg || 'Background removal failed.');
  if (apiKey && text.includes(apiKey)) {
    text = text.replaceAll(apiKey, '[redacted]');
  }
  return text.slice(0, 200);
};

export const uploadCutoutPngToCloudinary = (pngBuffer, garmentId = 'garment') =>
  new Promise((resolve, reject) => {
    const safeId = String(garmentId || 'garment').replace(/[^a-zA-Z0-9_-]/g, '');
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'vybe-wardrobe-cutouts',
        public_id: `cutout-${safeId}-${Date.now()}`,
        format: 'png',
        resource_type: 'image',
        overwrite: false,
      },
      (err, result) => {
        if (err || !result?.secure_url) {
          reject(err || new Error('Cloudinary PNG cutout upload failed.'));
          return;
        }
        resolve(result.secure_url);
      }
    );
    uploadStream.end(pngBuffer);
  });

/**
 * Calls the official removebg.bd API (`POST https://removebg.bd/api/process-image`)
 * using Bearer token authentication and multipart/form-data field `image`.
 * Never falls back to local models. Retries at most once on transient 5xx/network errors.
 */
export const removeBackgroundViaRemoveBgBd = async ({
  garmentId,
  imageUrl,
  apiKey = getConfiguredRemoveBgBdApiKey(),
  endpoint = getConfiguredRemoveBgBdUrl(),
  fetchFn = globalThis.fetch,
  uploadPngFn = uploadCutoutPngToCloudinary,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  maxRetries = 1,
  retryDelayMs = 800,
}) => {
  if (!apiKey) {
    throw new Error('removebg.bd API key is not configured on the backend.');
  }
  if (!isSafePublicHttpsImageUrl(imageUrl)) {
    throw new Error('Source garment image URL must be a valid public https URL.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let srcResp;
    try {
      srcResp = await fetchFn(imageUrl, { signal: controller.signal });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error('Timed out downloading source garment image.');
      }
      throw new Error(`Unable to download source garment image: ${err?.message || 'network error'}`);
    }

    if (!srcResp?.ok) {
      throw new Error(`Unable to fetch source garment image (HTTP ${srcResp?.status ?? 'err'}).`);
    }

    const rawType = (srcResp.headers?.get?.('content-type') || 'image/jpeg')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const contentType = ALLOWED_SOURCE_CONTENT_TYPES.has(rawType) ? rawType : 'image/jpeg';
    const srcBuf = Buffer.from(await srcResp.arrayBuffer());
    if (srcBuf.length === 0 || srcBuf.length > MAX_SOURCE_IMAGE_BYTES) {
      throw new Error('Source garment image size is invalid for removebg.bd (max 20 MB).');
    }

    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';

    let apiResp = null;
    let lastError = null;
    const totalAttempts = 1 + Math.max(0, Math.min(1, maxRetries));

    for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
      const formData = new FormData();
      formData.append('image', new Blob([srcBuf], { type: contentType }), `garment.${ext}`);

      try {
        apiResp = await fetchFn(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
          },
          body: formData,
          signal: controller.signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError') {
          throw new Error('removebg.bd API request timed out.');
        }
        lastError = new Error(`removebg.bd network error: ${err?.message || 'request failed'}`);
        if (attempt + 1 < totalAttempts) {
          await sleep(retryDelayMs);
          continue;
        }
        throw lastError;
      }

      if (apiResp.ok) break;

      const status = apiResp.status;
      if (status === 401 || status === 403) {
        throw new Error('removebg.bd authentication failed (invalid or unauthorized API key).');
      }
      if (status === 429) {
        throw new Error('removebg.bd daily free quota exhausted (HTTP 429).');
      }
      if (status >= 500 && status < 600 && attempt + 1 < totalAttempts) {
        lastError = new Error(`removebg.bd server error (HTTP ${status}).`);
        await sleep(retryDelayMs);
        continue;
      }
      throw new Error(`removebg.bd API returned HTTP ${status}.`);
    }

    if (!apiResp || !apiResp.ok) {
      throw lastError || new Error('removebg.bd API did not return a successful response.');
    }

    const pngBuf = Buffer.from(await apiResp.arrayBuffer());
    const meta = parsePngMetadata(pngBuf);
    if (!meta.valid) {
      throw new Error(meta.reason || 'Invalid PNG cutout returned by removebg.bd.');
    }

    const secureUrl = await uploadPngFn(pngBuf, garmentId);
    return {
      catalogueImageUrl: secureUrl,
      provider: 'removebg-bd',
      width: meta.width,
      height: meta.height,
    };
  } catch (err) {
    throw new Error(sanitizeErrorMessage(err?.message || err, apiKey));
  } finally {
    clearTimeout(timer);
  }
};

const invokeBackgroundRemovalProvider = async ({
  garmentId,
  imageUrl,
  category,
  framing,
}) => {
  if (getConfiguredRemoveBgBdApiKey()) {
    return removeBackgroundViaRemoveBgBd({ garmentId, imageUrl });
  }
  const endpoint = (process.env.FREE_CATALOGUE_GENERATOR_URL || '').trim();
  if (!endpoint) return null;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ garmentId, imageUrl, category, framing }),
  });
  if (!res.ok) {
    throw new Error(`Catalogue generator returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return {
    catalogueImageUrl: data?.catalogueImageUrl || null,
    provider: data?.provider || 'custom-catalogue-generator',
  };
};

/**
 * Generates or preserves a single garment's transparent catalogue cutout.
 * Idempotent: skips if already `ready` or `pending` unless `forceRetry: true`.
 * Preserves previously approved cutouts if a forced retry fails.
 */
export const generateCataloguePresentationForGarment = async (
  garmentId,
  {
    userId = null,
    forceRetry = false,
    GarmentModel = Garment,
    catalogueGeneratorFn = null,
  } = {}
) => {
  const filter = userId ? { _id: garmentId, userId } : { _id: garmentId };
  const garment = await GarmentModel.findOne(filter);
  if (!garment) return null;

  const framingSpec = resolveCategoryFraming(garment.category);

  if (
    !forceRetry &&
    (garment.cataloguePresentationStatus === 'ready' ||
      garment.cataloguePresentationStatus === 'pending')
  ) {
    return {
      status: garment.cataloguePresentationStatus,
      catalogueImageUrl: garment.catalogueImageUrl || null,
      catalogueFraming: garment.catalogueFraming || framingSpec.framing,
      skipped: true,
    };
  }

  const hasGenerator =
    typeof catalogueGeneratorFn === 'function' || isFreeCatalogueGeneratorConfigured();

  if (!hasGenerator) {
    if (garment.cataloguePresentationStatus === 'ready' && garment.catalogueImageUrl) {
      return {
        status: 'ready',
        catalogueImageUrl: garment.catalogueImageUrl,
        catalogueFraming: garment.catalogueFraming || framingSpec.framing,
        preservedPrevious: true,
        skipped: true,
      };
    }
    garment.catalogueFraming = framingSpec.framing;
    garment.cataloguePresentationStatus = 'unavailable';
    garment.catalogueGenerationError =
      'removebg.bd API key is not configured on the backend; showing original garment photo.';
    await garment.save();
    return {
      status: 'unavailable',
      catalogueImageUrl: null,
      catalogueFraming: framingSpec.framing,
      skipped: false,
    };
  }

  const previousStatus = garment.cataloguePresentationStatus;
  const previousUrl = garment.catalogueImageUrl || null;
  const hasPreviousApprovedCutout = previousStatus === 'ready' && Boolean(previousUrl);

  garment.catalogueFraming = framingSpec.framing;
  garment.cataloguePresentationStatus = 'pending';
  garment.catalogueGenerationError = null;
  await garment.save();

  try {
    const generated =
      typeof catalogueGeneratorFn === 'function'
        ? await catalogueGeneratorFn({
            garmentId: String(garment._id),
            userId: garment.userId,
            imageUrl: garment.imageUrl,
            category: garment.category,
            framing: framingSpec.framing,
          })
        : await invokeBackgroundRemovalProvider({
            garmentId: String(garment._id),
            imageUrl: garment.imageUrl,
            category: garment.category,
            framing: framingSpec.framing,
          });

    if (!generated?.catalogueImageUrl) {
      throw new Error('Background removal provider returned no image URL.');
    }

    const nextUrl = String(generated.catalogueImageUrl).trim();
    if (previousUrl && previousUrl !== nextUrl) {
      garment.cataloguePreviousImageUrl = previousUrl;
    }
    garment.catalogueImageUrl = nextUrl;
    garment.cataloguePresentationStatus = 'ready';
    garment.catalogueGeneratedAt = new Date();
    garment.catalogueGenerationError = null;
    garment.catalogueProvider = generated.provider || 'removebg-bd';
    await garment.save();

    return {
      status: 'ready',
      catalogueImageUrl: garment.catalogueImageUrl,
      cataloguePreviousImageUrl: garment.cataloguePreviousImageUrl || null,
      catalogueFraming: framingSpec.framing,
      skipped: false,
    };
  } catch (err) {
    const errMsg = sanitizeErrorMessage(
      err instanceof Error ? err.message : 'Background removal failed.',
      getConfiguredRemoveBgBdApiKey()
    );
    if (hasPreviousApprovedCutout) {
      garment.catalogueImageUrl = previousUrl;
      garment.cataloguePresentationStatus = 'ready';
      garment.catalogueGenerationError = errMsg;
      await garment.save();
      return {
        status: 'ready',
        catalogueImageUrl: previousUrl,
        catalogueFraming: framingSpec.framing,
        preservedPrevious: true,
        error: errMsg,
        skipped: false,
      };
    }
    garment.cataloguePresentationStatus = 'failed';
    garment.catalogueGenerationError = errMsg;
    await garment.save();
    return {
      status: 'failed',
      catalogueImageUrl: null,
      catalogueFraming: framingSpec.framing,
      error: errMsg,
      skipped: false,
    };
  }
};

/**
 * Schedules asynchronous cutout generation without blocking the upload response.
 */
export const scheduleCataloguePresentationForGarment = (garmentId, options = {}) => {
  setImmediate(() => {
    generateCataloguePresentationForGarment(garmentId, options).catch((err) => {
      console.warn(
        '[vybe:catalogue] async background removal failed:',
        err instanceof Error ? err.message : String(err)
      );
    });
  });
};

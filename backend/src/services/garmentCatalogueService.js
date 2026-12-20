import Garment from '../models/Garment.js';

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

/**
 * Resolves category-specific fashion-catalogue framing strictly from category
 * metadata (never relying on unreliable filename guessing).
 */
export const resolveCategoryFraming = (category = '') => {
  const key = String(category || '').trim().toLowerCase();
  if (UPPER_BODY_CATEGORIES.has(key)) {
    return CATALOGUE_FRAMING_RULES.upper_body;
  }
  if (LOWER_BODY_CATEGORIES.has(key)) {
    return CATALOGUE_FRAMING_RULES.lower_body;
  }
  if (SHORTS_CATEGORIES.has(key)) {
    return CATALOGUE_FRAMING_RULES.waist_to_knee;
  }
  if (THREE_QUARTER_CATEGORIES.has(key)) {
    return CATALOGUE_FRAMING_RULES.three_quarter;
  }
  if (FOOTWEAR_CATEGORIES.has(key)) {
    return CATALOGUE_FRAMING_RULES.footwear;
  }
  return CATALOGUE_FRAMING_RULES.full_or_detail;
};

/**
 * Checks whether a zero-cost automatic model-worn generator is configured.
 * Paid Wearo credits are NEVER silently consumed for wardrobe uploads.
 */
export const isFreeCatalogueGeneratorConfigured = () =>
  Boolean((process.env.FREE_CATALOGUE_GENERATOR_URL || '').trim());

/**
 * Generates or falls back cleanly for a single garment's model-worn catalogue
 * presentation. Idempotent: skips if already `ready` or `pending`.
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

  // Avoid duplicate generation on repeated requests or renders
  if (!forceRetry && (garment.cataloguePresentationStatus === 'ready' || garment.cataloguePresentationStatus === 'pending')) {
    return {
      status: garment.cataloguePresentationStatus,
      catalogueImageUrl: garment.catalogueImageUrl || null,
      catalogueFraming: garment.catalogueFraming || framingSpec.framing,
      skipped: true,
    };
  }

  const hasFreeGenerator =
    typeof catalogueGeneratorFn === 'function' || isFreeCatalogueGeneratorConfigured();

  if (!hasFreeGenerator) {
    garment.catalogueFraming = framingSpec.framing;
    garment.cataloguePresentationStatus = 'unavailable';
    garment.catalogueGenerationError =
      'Zero-cost automatic model-worn generator is not configured; Wearo credits are preserved for manual Try-On. Showing original garment photo.';
    await garment.save();
    return {
      status: 'unavailable',
      catalogueImageUrl: null,
      catalogueFraming: framingSpec.framing,
      skipped: false,
    };
  }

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
        : await invokeFreeLocalCatalogueGenerator({
            garmentId: String(garment._id),
            imageUrl: garment.imageUrl,
            category: garment.category,
            framing: framingSpec.framing,
          });

    if (!generated?.catalogueImageUrl) {
      throw new Error('Catalogue generator returned no image URL.');
    }

    garment.catalogueImageUrl = String(generated.catalogueImageUrl).trim();
    garment.cataloguePresentationStatus = 'ready';
    garment.catalogueGeneratedAt = new Date();
    garment.catalogueGenerationError = null;
    garment.catalogueProvider = generated.provider || 'free-catalogue-generator';
    await garment.save();

    return {
      status: 'ready',
      catalogueImageUrl: garment.catalogueImageUrl,
      catalogueFraming: framingSpec.framing,
      skipped: false,
    };
  } catch (err) {
    garment.cataloguePresentationStatus = 'failed';
    garment.catalogueGenerationError =
      err instanceof Error ? err.message.slice(0, 200) : 'Catalogue generation failed.';
    await garment.save();
    return {
      status: 'failed',
      catalogueImageUrl: null,
      catalogueFraming: framingSpec.framing,
      skipped: false,
    };
  }
};

const invokeFreeLocalCatalogueGenerator = async ({
  garmentId,
  imageUrl,
  category,
  framing,
}) => {
  const endpoint = (process.env.FREE_CATALOGUE_GENERATOR_URL || '').trim();
  if (!endpoint) return null;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ garmentId, imageUrl, category, framing }),
  });
  if (!res.ok) {
    throw new Error(`Free catalogue generator returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return {
    catalogueImageUrl: data?.catalogueImageUrl || null,
    provider: data?.provider || 'free-local-generator',
  };
};

/**
 * Schedules asynchronous presentation generation without blocking the upload response.
 */
export const scheduleCataloguePresentationForGarment = (garmentId, options = {}) => {
  setImmediate(() => {
    void generateCataloguePresentationForGarment(garmentId, options).catch(() => {
      // Errors are persisted on the garment document; never crash background loop
    });
  });
};

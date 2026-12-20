import { createUserWindowRateLimiter } from './llmStylingService.js';

export const COMPANION_RATE_LIMIT = {
  maxRequests: 30,
  windowMs: 60_000,
};

const companionRateLimiter = createUserWindowRateLimiter(COMPANION_RATE_LIMIT);

export const checkCompanionRateLimit = (userId) =>
  companionRateLimiter.check(userId);

export const resetCompanionRateLimitsForTests = () => {
  companionRateLimiter.reset();
};

const ROLE_BY_CATEGORY = {
  shirt: 'top',
  't-shirt': 'top',
  tshirt: 'top',
  top: 'top',
  polo: 'top',
  blouse: 'top',
  hoodie: 'top',
  sweater: 'top',
  sweatshirt: 'top',
  kurta: 'traditional',
  traditional: 'traditional',
  sherwani: 'traditional',
  dress: 'traditional',
  trousers: 'bottom',
  pants: 'bottom',
  jeans: 'bottom',
  chinos: 'bottom',
  trackpants: 'bottom',
  'track pants': 'bottom',
  joggers: 'bottom',
  sweatpants: 'bottom',
  shorts: 'bottom',
  skirt: 'bottom',
  jacket: 'outerwear',
  blazer: 'outerwear',
  coat: 'outerwear',
  cardigan: 'outerwear',
  shoes: 'shoes',
  'formal shoes': 'shoes',
  sneakers: 'shoes',
  'sports shoes': 'shoes',
  boots: 'shoes',
  loafers: 'shoes',
  sandals: 'shoes',
  watch: 'accessory',
  tie: 'accessory',
  accessories: 'accessory',
  cap: 'accessory',
};

const NEUTRAL_COLORS = new Set([
  'black',
  'white',
  'grey',
  'gray',
  'beige',
  'cream',
  'ivory',
  'navy',
  'brown',
  'khaki',
  'tan',
  'charcoal',
]);

export const inferCompanionRole = (category = '') => {
  const lower = String(category || '').trim().toLowerCase();
  if (!lower) return null;
  if (ROLE_BY_CATEGORY[lower]) return ROLE_BY_CATEGORY[lower];
  if (lower.includes('shoe') || lower.includes('sneaker') || lower.includes('boot')) {
    return 'shoes';
  }
  if (lower.includes('track') || lower.includes('trouser') || lower.includes('jean') || lower.includes('pant')) {
    return 'bottom';
  }
  if (lower.includes('shirt') || lower.includes('tee') || lower.includes('top') || lower.includes('hoodie')) {
    return 'top';
  }
  if (lower.includes('jacket') || lower.includes('blazer') || lower.includes('coat')) {
    return 'outerwear';
  }
  return 'other';
};

const normalizeColor = (color = '') => String(color || '').trim().toLowerCase();

const colorsHarmonize = (c1, c2) => {
  const a = normalizeColor(c1);
  const b = normalizeColor(c2);
  if (!a || !b) return true;
  if (NEUTRAL_COLORS.has(a) || NEUTRAL_COLORS.has(b)) return true;
  return a !== b;
};

/**
 * Compares a locally recognized shopping product (metadata + optional on-device
 * MobileNetV3 cosine similarity scores) against the user's authenticated wardrobe.
 * Never claims an exact duplicate from broad category/color alone.
 */
export const evaluateCompanionProduct = ({
  garments = [],
  product = {},
  visualMatches = [],
}) => {
  const title = typeof product?.title === 'string' ? product.title.trim() : '';
  const category =
    typeof product?.category === 'string' ? product.category.trim() : '';
  const color = typeof product?.color === 'string' ? product.color.trim() : '';
  const brand = typeof product?.brand === 'string' ? product.brand.trim() : '';
  const sourceApp =
    typeof product?.sourceApp === 'string' ? product.sourceApp.trim() : 'Shopping App';
  const priceInr =
    typeof product?.priceInr === 'number' && Number.isFinite(product.priceInr)
      ? Math.max(0, Math.round(product.priceInr))
      : null;
  const confidence =
    typeof product?.confidence === 'number' && Number.isFinite(product.confidence)
      ? Math.max(0, Math.min(1, product.confidence))
      : 0;

  if (confidence < 0.4 || (!title && !category)) {
    return {
      recognitionSufficient: false,
      reason:
        'Recognition confidence is too low or product details are incomplete. Open a clear product detail page and try again.',
      recognizedProduct: {
        title: title || null,
        category: category || null,
        color: color || null,
        brand: brand || null,
        priceInr,
        sourceApp,
        confidence,
      },
      duplicateRisk: 'none',
      duplicateWarning: null,
      similarOwnedItems: [],
      suggestedCombinations: [],
      varietyAlternatives: [],
    };
  }

  const productRole = inferCompanionRole(category) || inferCompanionRole(title) || 'other';
  const visualScoreByGarmentId = new Map();
  if (Array.isArray(visualMatches)) {
    for (const vm of visualMatches) {
      const id = String(vm?.garmentId || '').trim();
      const sim = Number(vm?.visualSimilarity);
      if (id && Number.isFinite(sim)) {
        visualScoreByGarmentId.set(id, Math.max(0, Math.min(1, sim)));
      }
    }
  }

  const normalizedColor = normalizeColor(color);
  const normalizedCategory = category.toLowerCase();

  const similarOwnedItems = [];
  const combinationCandidates = [];
  const colorCounts = new Map();

  for (const g of garments) {
    const gId = String(g._id);
    const gRole = inferCompanionRole(g.category) || 'other';
    const gCat = String(g.category || '').trim();
    const gColor = String(g.color || '').trim();
    const gColorNorm = normalizeColor(gColor);

    if (gColorNorm) {
      colorCounts.set(gColorNorm, (colorCounts.get(gColorNorm) || 0) + 1);
    }

    const visualSimilarity = visualScoreByGarmentId.get(gId) ?? null;
    const sameRole = gRole === productRole && productRole !== 'other';
    const sameCategory =
      Boolean(normalizedCategory) && gCat.toLowerCase() === normalizedCategory;
    const sameColor = Boolean(normalizedColor) && gColorNorm === normalizedColor;

    if (sameRole || (visualSimilarity !== null && visualSimilarity >= 0.72)) {
      let similarityScore = 0;
      if (sameCategory) similarityScore += 0.35;
      else if (sameRole) similarityScore += 0.2;
      if (sameColor) similarityScore += 0.25;
      if (visualSimilarity !== null) similarityScore += visualSimilarity * 0.4;

      if (similarityScore >= 0.45) {
        similarOwnedItems.push({
          garmentId: gId,
          name: g.name,
          category: gCat,
          color: gColor,
          visualSimilarity,
          similarityScore: Number(similarityScore.toFixed(2)),
          matchBasis:
            visualSimilarity !== null && visualSimilarity >= 0.8
              ? 'visual_and_attribute_similarity'
              : 'attribute_similarity',
        });
      }
    } else if (
      productRole !== 'other' &&
      gRole !== productRole &&
      gRole !== 'other' &&
      colorsHarmonize(color, gColor)
    ) {
      combinationCandidates.push({
        garmentId: gId,
        name: g.name,
        category: gCat,
        color: gColor,
        role: gRole,
        wearCount: Number(g.wearCount || 0),
      });
    }
  }

  similarOwnedItems.sort((a, b) => b.similarityScore - a.similarityScore);
  const topSimilar = similarOwnedItems.slice(0, 3);

  const topVisual = topSimilar[0]?.visualSimilarity ?? null;
  const topHasExactAttrs =
    topSimilar.length > 0 &&
    Boolean(normalizedCategory) &&
    topSimilar[0].category.toLowerCase() === normalizedCategory &&
    Boolean(normalizedColor) &&
    normalizeColor(topSimilar[0].color) === normalizedColor;

  let duplicateRisk = 'low';
  let duplicateWarning = null;
  if (topSimilar.length > 0 && topHasExactAttrs && topVisual !== null && topVisual >= 0.82) {
    duplicateRisk = 'high';
    duplicateWarning = `Visually similar ${topSimilar[0].color} ${topSimilar[0].category} ("${topSimilar[0].name}") is already in your wardrobe (${Math.round(topVisual * 100)}% visual match).`;
  } else if (topSimilar.length > 0 && (topHasExactAttrs || (topVisual !== null && topVisual >= 0.75))) {
    duplicateRisk = 'moderate';
    duplicateWarning = `You already own ${topSimilar.length} similar ${category || productRole} item(s) (e.g., "${topSimilar[0].name}"). Visual similarity is partial, not confirmed as an exact duplicate.`;
  }

  // Pick balanced outfit combinations across distinct complementary roles
  combinationCandidates.sort((a, b) => a.wearCount - b.wearCount);
  const suggestedCombinations = [];
  const usedRoles = new Set();
  for (const cand of combinationCandidates) {
    if (usedRoles.has(cand.role)) continue;
    usedRoles.add(cand.role);
    suggestedCombinations.push({
      garmentId: cand.garmentId,
      name: cand.name,
      category: cand.category,
      color: cand.color,
      role: cand.role,
    });
    if (suggestedCombinations.length >= 3) break;
  }

  // Variety alternatives when user already owns similar color/category
  const varietyAlternatives = [];
  if (duplicateRisk !== 'low') {
    const candidateColors = ['Olive', 'Navy', 'Beige', 'Charcoal', 'Burgundy', 'White'];
    for (const altColor of candidateColors) {
      const altNorm = altColor.toLowerCase();
      if (altNorm === normalizedColor) continue;
      if ((colorCounts.get(altNorm) || 0) <= 1) {
        varietyAlternatives.push(
          `${altColor} ${category || 'piece'} (underrepresented in your wardrobe)`
        );
      }
      if (varietyAlternatives.length >= 2) break;
    }
  }

  return {
    recognitionSufficient: true,
    reason: null,
    recognizedProduct: {
      title: title || `${color ? `${color} ` : ''}${category}`.trim(),
      category: category || productRole,
      color: color || null,
      brand: brand || null,
      priceInr,
      sourceApp,
      confidence,
    },
    duplicateRisk,
    duplicateWarning,
    similarOwnedItems: topSimilar,
    suggestedCombinations,
    varietyAlternatives,
  };
};

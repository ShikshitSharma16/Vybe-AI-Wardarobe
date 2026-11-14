/**
 * Rule-Based Outfit Recommendation Engine
 *
 * Clearly separated from the personalization layer and future AI services.
 * Evaluates garment category roles, occasion formality, color harmony,
 * wear-rotation balance, and complete-look gaps.
 */

export const SUPPORTED_OCCASIONS = [
  'Casual',
  'College',
  'Office',
  'Formal',
  'Party',
  'Wedding',
  'Interview',
  'Other',
];

const CATEGORY_ROLE_MAP = {
  shirt: 'top',
  't-shirt': 'top',
  tshirt: 'top',
  top: 'top',
  polo: 'top',
  blouse: 'top',
  hoodie: 'top',
  sweater: 'top',
  kurta: 'traditional',
  traditional: 'traditional',
  'traditional clothing': 'traditional',
  sherwani: 'traditional',
  ethnic: 'traditional',
  saree: 'traditional',
  trousers: 'bottom',
  pants: 'bottom',
  jeans: 'bottom',
  chinos: 'bottom',
  shorts: 'bottom',
  skirt: 'bottom',
  jacket: 'outerwear',
  blazer: 'outerwear',
  coat: 'outerwear',
  cardigan: 'outerwear',
  waistcoat: 'outerwear',
  shoes: 'shoes',
  sneakers: 'shoes',
  loafers: 'shoes',
  boots: 'shoes',
  sandals: 'shoes',
  heels: 'shoes',
  oxfords: 'shoes',
  accessories: 'accessory',
  accessory: 'accessory',
  tie: 'accessory',
  belt: 'accessory',
  watch: 'accessory',
  'pocket square': 'accessory',
  handkerchief: 'accessory',
  bag: 'accessory',
};

const NEUTRAL_COLORS = new Set([
  'black',
  'white',
  'grey',
  'gray',
  'charcoal',
  'beige',
  'cream',
  'ivory',
  'off-white',
  'khaki',
  'tan',
  'brown',
  'navy',
  'olive',
  'denim',
]);

const HARMONIOUS_COLOR_PAIRS = {
  navy: ['white', 'cream', 'beige', 'khaki', 'grey', 'gray', 'light blue', 'blue', 'tan', 'brown', 'olive', 'pink'],
  blue: ['white', 'black', 'grey', 'gray', 'beige', 'khaki', 'navy', 'tan', 'brown', 'olive'],
  'light blue': ['navy', 'beige', 'khaki', 'grey', 'gray', 'charcoal', 'white', 'brown', 'tan'],
  olive: ['white', 'cream', 'beige', 'black', 'navy', 'tan', 'brown', 'khaki', 'grey', 'gray', 'denim'],
  green: ['white', 'cream', 'beige', 'black', 'navy', 'tan', 'brown', 'khaki'],
  maroon: ['white', 'cream', 'beige', 'black', 'navy', 'grey', 'gray', 'charcoal', 'tan'],
  burgundy: ['white', 'cream', 'beige', 'black', 'navy', 'grey', 'gray', 'charcoal', 'tan'],
  red: ['black', 'white', 'navy', 'denim', 'beige', 'grey', 'gray'],
  pink: ['navy', 'white', 'grey', 'gray', 'beige', 'denim', 'black'],
  yellow: ['navy', 'denim', 'white', 'black', 'olive', 'grey', 'gray'],
  mustard: ['navy', 'black', 'white', 'olive', 'brown', 'denim'],
  purple: ['white', 'black', 'grey', 'gray', 'beige', 'navy'],
};

const OCCASION_RULES = {
  Casual: {
    preferredCategories: ['t-shirt', 'shirt', 'hoodie', 'sweater', 'jeans', 'shorts', 'trousers', 'jacket', 'shoes', 'sneakers'],
    preferredStyles: ['casual', 'streetwear', 'minimal', 'smart-casual', 'smart casual', 'sporty'],
    expectsOuterwear: false,
    expectsAccessory: false,
    titlePrefix: 'Relaxed Everyday Look',
  },
  College: {
    preferredCategories: ['t-shirt', 'shirt', 'hoodie', 'sweater', 'jeans', 'trousers', 'jacket', 'shoes', 'sneakers'],
    preferredStyles: ['casual', 'streetwear', 'smart-casual', 'smart casual', 'minimal'],
    expectsOuterwear: false,
    expectsAccessory: false,
    titlePrefix: 'Campus Ready Look',
  },
  Office: {
    preferredCategories: ['shirt', 'trousers', 'blazer', 'jacket', 'coat', 'shoes', 'accessories'],
    preferredStyles: ['smart-casual', 'smart casual', 'formal', 'classic', 'minimal'],
    expectsOuterwear: true,
    expectsAccessory: false,
    titlePrefix: 'Smart Office Look',
  },
  Formal: {
    preferredCategories: ['shirt', 'trousers', 'coat', 'jacket', 'blazer', 'shoes', 'accessories'],
    preferredStyles: ['formal', 'classic', 'smart-casual', 'smart casual'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Tailored Formal Look',
  },
  Interview: {
    preferredCategories: ['shirt', 'trousers', 'coat', 'jacket', 'blazer', 'shoes', 'accessories'],
    preferredStyles: ['formal', 'classic'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Interview Ready Look',
  },
  Party: {
    preferredCategories: ['shirt', 't-shirt', 'jacket', 'jeans', 'trousers', 'traditional', 'shoes', 'accessories'],
    preferredStyles: ['party', 'streetwear', 'smart-casual', 'smart casual', 'classic', 'ethnic'],
    expectsOuterwear: true,
    expectsAccessory: false,
    titlePrefix: 'Evening Out Look',
  },
  Wedding: {
    preferredCategories: ['traditional', 'shirt', 'trousers', 'coat', 'jacket', 'blazer', 'shoes', 'accessories'],
    preferredStyles: ['ethnic', 'traditional', 'formal', 'classic'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Festive Wedding Look',
  },
  Other: {
    preferredCategories: [],
    preferredStyles: [],
    expectsOuterwear: false,
    expectsAccessory: false,
    titlePrefix: 'Versatile Curated Look',
  },
};

export const normalizeText = (value) => (value || '').toString().trim().toLowerCase();

export const getGarmentRole = (category) => {
  const normalized = normalizeText(category);
  if (CATEGORY_ROLE_MAP[normalized]) {
    return CATEGORY_ROLE_MAP[normalized];
  }
  if (normalized.includes('shirt') && !normalized.includes('t-shirt')) return 'top';
  if (normalized.includes('tee') || normalized.includes('top')) return 'top';
  if (normalized.includes('pant') || normalized.includes('trouser') || normalized.includes('jean')) return 'bottom';
  if (normalized.includes('jacket') || normalized.includes('coat') || normalized.includes('blazer')) return 'outerwear';
  if (normalized.includes('shoe') || normalized.includes('sneaker') || normalized.includes('loafer')) return 'shoes';
  if (normalized.includes('tradition') || normalized.includes('kurta') || normalized.includes('ethnic')) return 'traditional';
  if (normalized.includes('access') || normalized.includes('tie') || normalized.includes('watch')) return 'accessory';
  return 'other';
};

export const evaluateColorPair = (colorA, colorB) => {
  const a = normalizeText(colorA);
  const b = normalizeText(colorB);
  if (!a || !b) {
    return { score: 0, reason: 'Neutral pairing potential' };
  }
  if (a === b) {
    if (NEUTRAL_COLORS.has(a)) {
      return { score: 8, reason: `Tonal ${a} creates a clean monochrome base` };
    }
    return { score: 2, reason: `Monochrome ${a} pairing` };
  }
  if (NEUTRAL_COLORS.has(a) && NEUTRAL_COLORS.has(b)) {
    return { score: 12, reason: `${colorA} and ${colorB} are timeless neutrals that balance easily` };
  }
  if (NEUTRAL_COLORS.has(a) || NEUTRAL_COLORS.has(b)) {
    return { score: 10, reason: `Pairing ${colorA} with ${colorB} keeps the palette grounded and cohesive` };
  }
  const aHarmonies = HARMONIOUS_COLOR_PAIRS[a] || [];
  const bHarmonies = HARMONIOUS_COLOR_PAIRS[b] || [];
  if (aHarmonies.includes(b) || bHarmonies.includes(a)) {
    return { score: 9, reason: `${colorA} and ${colorB} complement each other well` };
  }
  return { score: -2, reason: `${colorA} and ${colorB} is a bolder contrast combination` };
};

const getRotationScore = (garment) => {
  const wears = garment.wearCount ?? 0;
  let score = 0;
  if (wears === 0) score += 8;
  else if (wears <= 2) score += 5;
  else if (wears >= 8) score -= 4;

  if (garment.lastWornAt) {
    const daysSince = (Date.now() - new Date(garment.lastWornAt).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSince < 2) score -= 6;
    else if (daysSince > 14) score += 4;
  }
  return score;
};

const scoreOccasionFit = (garment, occasion) => {
  const rules = OCCASION_RULES[occasion] || OCCASION_RULES.Other;
  const cat = normalizeText(garment.category);
  const style = normalizeText(garment.style);
  let score = 0;

  if (rules.preferredCategories.includes(cat)) {
    score += 10;
  }
  if (rules.preferredStyles.includes(style)) {
    score += 8;
  }

  // Penalize clearly mismatched formality
  if ((occasion === 'Formal' || occasion === 'Interview') && ['t-shirt', 'shorts', 'hoodie'].includes(cat)) {
    score -= 14;
  }
  if (occasion === 'Office' && ['shorts'].includes(cat)) {
    score -= 12;
  }

  return score;
};

const buildMissingItems = ({ occasion, hasOuterwear, hasShoes, hasAccessory, hasTraditional }) => {
  const rules = OCCASION_RULES[occasion] || OCCASION_RULES.Other;
  const missing = [];

  if (!hasShoes) {
    missing.push({
      slot: 'shoes',
      label:
        occasion === 'Formal' || occasion === 'Interview'
          ? 'Formal Dress Shoes'
          : occasion === 'Wedding'
            ? 'Festive / Dress Footwear'
            : 'Versatile Footwear',
      reason: `No suitable ${occasion.toLowerCase()} shoes found in your wardrobe to anchor this outfit.`,
      priority: 'high',
    });
  }

  if (rules.expectsOuterwear && !hasOuterwear && !hasTraditional) {
    missing.push({
      slot: 'outerwear',
      label:
        occasion === 'Formal' || occasion === 'Interview'
          ? 'Tailored Blazer or Coat'
          : 'Structured Jacket or Blazer',
      reason: `Adding a blazer or structured layer elevates this ${occasion.toLowerCase()} look.`,
      priority: occasion === 'Formal' || occasion === 'Interview' ? 'high' : 'medium',
    });
  }

  if (rules.expectsAccessory && !hasAccessory) {
    missing.push({
      slot: 'accessory',
      label:
        occasion === 'Formal' || occasion === 'Interview'
          ? 'Tie & Classic Belt / Watch'
          : 'Pocket Square or Watch',
      reason: `Subtle accessories complete the silhouette for ${occasion.toLowerCase()} occasions.`,
      priority: 'low',
    });
  }

  return missing;
};

/**
 * Generates candidate outfits using deterministic styling rules.
 * Returns { outfits, readinessMessage, missingCategories }.
 */
export const generateRuleBasedCandidates = (
  garments,
  { occasion = 'Casual', colorHint = null, limit = 12 } = {}
) => {
  const normalizedOccasion = SUPPORTED_OCCASIONS.includes(occasion) ? occasion : 'Casual';
  const rules = OCCASION_RULES[normalizedOccasion] || OCCASION_RULES.Other;

  const byRole = {
    top: [],
    bottom: [],
    outerwear: [],
    shoes: [],
    traditional: [],
    accessory: [],
  };

  for (const garment of garments) {
    const role = getGarmentRole(garment.category);
    if (byRole[role]) {
      byRole[role].push(garment);
    }
  }

  const canBuildStandard = byRole.top.length > 0 && byRole.bottom.length > 0;
  const canBuildTraditional =
    (normalizedOccasion === 'Wedding' || normalizedOccasion === 'Party' || normalizedOccasion === 'Other') &&
    byRole.traditional.length > 0;

  if (!canBuildStandard && !canBuildTraditional) {
    const missingCategories = [];
    if (byRole.top.length === 0) missingCategories.push('Top (Shirt / T-shirt)');
    if (byRole.bottom.length === 0) missingCategories.push('Bottom (Trousers / Jeans)');
    return {
      outfits: [],
      missingCategories,
      readinessMessage:
        'Add at least one top (like a Shirt or T-shirt) and one bottom (like Trousers or Jeans) before generating an outfit.',
    };
  }

  const candidates = [];
  const seenKeys = new Set();

  // Traditional look candidates when occasion fits
  if (canBuildTraditional) {
    const shoeOptions = byRole.shoes.length > 0 ? byRole.shoes : [null];
    const accessoryOptions = byRole.accessory.length > 0 ? byRole.accessory : [null];

    for (const trad of byRole.traditional) {
      for (const shoe of shoeOptions.slice(0, 3)) {
        const accessory = accessoryOptions[0];
        const items = [{ slot: 'traditional', garment: trad }];
        if (shoe) items.push({ slot: 'shoes', garment: shoe });
        if (accessory) items.push({ slot: 'accessory', garment: accessory });

        const key = items.map((i) => String(i.garment._id)).sort().join('-');
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        let score = 20 + scoreOccasionFit(trad, normalizedOccasion) + getRotationScore(trad);
        if (shoe) score += 5 + getRotationScore(shoe);
        if (colorHint && normalizeText(trad.color).includes(normalizeText(colorHint))) {
          score += 10;
        }

        const missingItems = buildMissingItems({
          occasion: normalizedOccasion,
          hasOuterwear: true,
          hasShoes: Boolean(shoe),
          hasAccessory: Boolean(accessory),
          hasTraditional: true,
        });

        candidates.push({
          combinationKey: key,
          title: `${rules.titlePrefix} · ${trad.name}`,
          occasion: normalizedOccasion,
          items,
          top: trad,
          bottom: null,
          shoes: shoe,
          missingItems,
          baseScore: score,
          reasons: [
            `${trad.name} is well suited for ${normalizedOccasion.toLowerCase()} occasions.`,
            trad.wearCount === 0
              ? 'Highlights an unworn piece from your wardrobe.'
              : null,
          ].filter(Boolean),
          source: 'rule-engine',
        });
      }
    }
  }

  // Standard top + bottom + optional outerwear + shoes + accessory
  if (canBuildStandard) {
    const outerwearOptions = byRole.outerwear.length > 0 ? [...byRole.outerwear, null] : [null];
    const shoeOptions = byRole.shoes.length > 0 ? byRole.shoes : [null];
    const accessoryOptions = byRole.accessory.length > 0 ? byRole.accessory : [null];

    for (const top of byRole.top) {
      for (const bottom of byRole.bottom) {
        const colorEval = evaluateColorPair(top.color, bottom.color);

        // Pick best matching outerwear for this top/bottom if available
        let bestOuterwear = null;
        if (rules.expectsOuterwear && byRole.outerwear.length > 0) {
          bestOuterwear = [...byRole.outerwear].sort((a, b) => {
            const aScore = evaluateColorPair(a.color, top.color).score + scoreOccasionFit(a, normalizedOccasion);
            const bScore = evaluateColorPair(b.color, top.color).score + scoreOccasionFit(b, normalizedOccasion);
            return bScore - aScore;
          })[0];
        } else if (outerwearOptions[0] && normalizedOccasion !== 'Casual') {
          bestOuterwear = outerwearOptions[0];
        }

        for (const shoe of shoeOptions.slice(0, 3)) {
          const accessory = accessoryOptions[0];
          const items = [
            { slot: 'top', garment: top },
            { slot: 'bottom', garment: bottom },
          ];
          if (bestOuterwear) items.push({ slot: 'outerwear', garment: bestOuterwear });
          if (shoe) items.push({ slot: 'shoes', garment: shoe });
          if (accessory && (rules.expectsAccessory || normalizedOccasion === 'Office')) {
            items.push({ slot: 'accessory', garment: accessory });
          }

          const key = items.map((i) => String(i.garment._id)).sort().join('-');
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);

          let score =
            25 +
            colorEval.score +
            scoreOccasionFit(top, normalizedOccasion) +
            scoreOccasionFit(bottom, normalizedOccasion) +
            getRotationScore(top) +
            getRotationScore(bottom);

          if (bestOuterwear) {
            score += 6 + scoreOccasionFit(bestOuterwear, normalizedOccasion) + getRotationScore(bestOuterwear);
          }
          if (shoe) {
            score += 6 + scoreOccasionFit(shoe, normalizedOccasion) + getRotationScore(shoe);
          }
          if (colorHint) {
            const hint = normalizeText(colorHint);
            if (items.some((i) => normalizeText(i.garment.color).includes(hint))) {
              score += 12;
            }
          }

          const missingItems = buildMissingItems({
            occasion: normalizedOccasion,
            hasOuterwear: Boolean(bestOuterwear),
            hasShoes: Boolean(shoe),
            hasAccessory: items.some((i) => i.slot === 'accessory'),
            hasTraditional: false,
          });

          const reasons = [
            colorEval.reason,
            bestOuterwear
              ? `Layered with ${bestOuterwear.name} for ${normalizedOccasion.toLowerCase()} polish.`
              : `Clean ${normalizedOccasion.toLowerCase()} pairing of ${top.name} and ${bottom.name}.`,
            (top.wearCount ?? 0) === 0 || (bottom.wearCount ?? 0) === 0
              ? 'Prioritizes less-worn items in your wardrobe to add variety.'
              : null,
          ].filter(Boolean);

          candidates.push({
            combinationKey: key,
            title: `${rules.titlePrefix}`,
            occasion: normalizedOccasion,
            items,
            top,
            bottom,
            shoes: shoe,
            missingItems,
            baseScore: score,
            reasons,
            source: 'rule-engine',
          });
        }
      }
    }
  }

  candidates.sort((a, b) => b.baseScore - a.baseScore);

  return {
    outfits: candidates.slice(0, limit),
    missingCategories: [],
    readinessMessage: null,
  };
};


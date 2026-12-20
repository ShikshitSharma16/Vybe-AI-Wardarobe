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
  'Gym',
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
  trackpant: 'bottom',
  trackpants: 'bottom',
  'track pant': 'bottom',
  'track pants': 'bottom',
  joggers: 'bottom',
  jogger: 'bottom',
  sweatpants: 'bottom',
  sweatpant: 'bottom',
  shorts: 'bottom',
  skirt: 'bottom',
  jacket: 'outerwear',
  blazer: 'outerwear',
  coat: 'outerwear',
  cardigan: 'outerwear',
  waistcoat: 'outerwear',
  shoes: 'shoes',
  'formal shoes': 'shoes',
  'dress shoes': 'shoes',
  'formal leather shoes': 'shoes',
  derbies: 'shoes',
  brogues: 'shoes',
  'running shoes': 'shoes',
  'training shoes': 'shoes',
  sneakers: 'shoes',
  loafers: 'shoes',
  boots: 'shoes',
  sandals: 'shoes',
  heels: 'shoes',
  oxfords: 'shoes',
  accessories: 'accessory',
  accessory: 'accessory',
  tie: 'accessory',
  necktie: 'accessory',
  bowtie: 'accessory',
  belt: 'accessory',
  watch: 'accessory',
  cufflinks: 'accessory',
  'pocket square': 'accessory',
  handkerchief: 'accessory',
  bag: 'accessory',
  bracelet: 'accessory',
  bangle: 'accessory',
  wristband: 'accessory',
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
  navy: ['white', 'cream', 'ivory', 'beige', 'khaki', 'grey', 'gray', 'light blue', 'blue', 'tan', 'brown', 'olive', 'pink', 'teal', 'coral', 'mustard'],
  blue: ['white', 'black', 'grey', 'gray', 'beige', 'khaki', 'navy', 'light blue', 'tan', 'brown', 'olive', 'orange', 'coral', 'ivory'],
  'light blue': ['navy', 'blue', 'beige', 'khaki', 'grey', 'gray', 'charcoal', 'white', 'ivory', 'brown', 'tan', 'coral'],
  olive: ['white', 'cream', 'ivory', 'beige', 'black', 'navy', 'tan', 'brown', 'khaki', 'grey', 'gray', 'denim', 'mustard', 'coral'],
  green: ['white', 'cream', 'ivory', 'beige', 'black', 'navy', 'tan', 'brown', 'khaki'],
  maroon: ['white', 'cream', 'ivory', 'beige', 'black', 'navy', 'grey', 'gray', 'charcoal', 'tan'],
  burgundy: ['white', 'cream', 'ivory', 'beige', 'black', 'navy', 'grey', 'gray', 'charcoal', 'tan'],
  red: ['black', 'white', 'ivory', 'navy', 'denim', 'beige', 'grey', 'gray'],
  pink: ['navy', 'white', 'ivory', 'grey', 'gray', 'beige', 'denim', 'black'],
  yellow: ['navy', 'denim', 'white', 'black', 'olive', 'grey', 'gray'],
  mustard: ['navy', 'black', 'white', 'ivory', 'olive', 'brown', 'denim', 'teal'],
  purple: ['white', 'ivory', 'black', 'grey', 'gray', 'beige', 'navy'],
  orange: ['white', 'ivory', 'black', 'navy', 'blue', 'denim', 'grey', 'gray', 'beige', 'cream', 'olive', 'brown', 'khaki'],
  teal: ['white', 'ivory', 'cream', 'beige', 'black', 'navy', 'grey', 'gray', 'charcoal', 'tan', 'brown', 'khaki', 'denim', 'coral', 'mustard'],
  coral: ['white', 'ivory', 'cream', 'beige', 'black', 'navy', 'blue', 'light blue', 'grey', 'gray', 'khaki', 'denim', 'olive', 'teal'],
};

const MULTI_WORD_COLORS = ['light blue', 'off-white', 'off white'];

const KNOWN_COLORS = new Set([
  ...NEUTRAL_COLORS,
  ...Object.keys(HARMONIOUS_COLOR_PAIRS),
  ...Object.values(HARMONIOUS_COLOR_PAIRS).flat(),
]);

const OCCASION_RULES = {
  Casual: {
    preferredCategories: ['t-shirt', 'shirt', 'hoodie', 'sweater', 'jeans', 'shorts', 'trousers', 'trackpant', 'trackpants', 'joggers', 'sweatpants', 'jacket', 'shoes', 'sneakers'],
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
    preferredCategories: [
      'shirt',
      'trousers',
      'chinos',
      'blazer',
      'coat',
      'formal shoes',
      'dress shoes',
      'shoes',
      'oxfords',
      'loafers',
      'tie',
      'watch',
      'accessories',
    ],
    preferredStyles: ['smart-casual', 'smart casual', 'formal', 'classic', 'minimal'],
    expectsOuterwear: true,
    expectsAccessory: false,
    titlePrefix: 'Smart Office Look',
  },
  Formal: {
    preferredCategories: [
      'shirt',
      'trousers',
      'coat',
      'blazer',
      'formal shoes',
      'dress shoes',
      'shoes',
      'oxfords',
      'loafers',
      'tie',
      'watch',
      'pocket square',
      'accessories',
    ],
    preferredStyles: ['formal', 'classic'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Tailored Formal Look',
  },
  Interview: {
    preferredCategories: [
      'shirt',
      'trousers',
      'coat',
      'blazer',
      'formal shoes',
      'dress shoes',
      'shoes',
      'oxfords',
      'loafers',
      'tie',
      'watch',
      'accessories',
    ],
    preferredStyles: ['formal', 'classic'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Interview Ready Look',
  },
  Party: {
    preferredCategories: ['shirt', 't-shirt', 'jacket', 'blazer', 'jeans', 'trousers', 'traditional', 'shoes', 'watch', 'accessories'],
    preferredStyles: ['party', 'streetwear', 'smart-casual', 'smart casual', 'classic', 'ethnic'],
    expectsOuterwear: true,
    expectsAccessory: false,
    titlePrefix: 'Evening Out Look',
  },
  Wedding: {
    preferredCategories: [
      'traditional',
      'kurta',
      'sherwani',
      'saree',
      'shirt',
      'trousers',
      'coat',
      'blazer',
      'formal shoes',
      'dress shoes',
      'shoes',
      'oxfords',
      'loafers',
      'tie',
      'watch',
      'pocket square',
      'accessories',
    ],
    preferredStyles: ['ethnic', 'traditional', 'formal', 'classic'],
    expectsOuterwear: true,
    expectsAccessory: true,
    titlePrefix: 'Festive Wedding Look',
  },
  Gym: {
    preferredCategories: [
      'trackpant',
      'trackpants',
      'track pant',
      'track pants',
      'joggers',
      'jogger',
      'sweatpants',
      'sweatpant',
      'shorts',
      't-shirt',
      'tshirt',
      'hoodie',
      'shoes',
      'sneakers',
    ],
    preferredStyles: ['sporty', 'athletic', 'streetwear'],
    expectsOuterwear: false,
    expectsAccessory: false,
    titlePrefix: 'Active Gym Look',
  },
  Other: {
    preferredCategories: [],
    preferredStyles: [],
    expectsOuterwear: false,
    expectsAccessory: false,
    titlePrefix: 'Versatile Curated Look',
  },
};

const GYM_TOP_CATEGORIES = new Set(['t-shirt', 'tshirt', 'top', 'hoodie']);
const GYM_BOTTOM_CATEGORIES = new Set([
  'trackpant',
  'trackpants',
  'track pant',
  'track pants',
  'joggers',
  'jogger',
  'sweatpants',
  'sweatpant',
  'shorts',
]);
const GYM_UNSUITABLE_TOPS = new Set(['shirt', 'blouse', 'polo', 'sweater']);
const GYM_UNSUITABLE_BOTTOMS = new Set([
  'jeans',
  'trousers',
  'chinos',
  'skirt',
  'kurta',
  'traditional',
  'sherwani',
  'saree',
]);
const GYM_UNSUITABLE_SHOES = new Set(['loafers', 'oxfords', 'heels', 'boots']);

export const normalizeText = (value) => (value || '').toString().trim().toLowerCase();

const inferCategoryFromName = (name) => {
  const normalizedName = normalizeText(name);
  if (!normalizedName) return null;
  // Infer only from explicit activewear-bottom terms when stored category is 'Other'.
  if (/\b(track\s*pants?|trackpants?)\b/i.test(normalizedName)) return 'trackpants';
  if (/\bjoggers?\b/i.test(normalizedName)) return 'joggers';
  if (/\bsweat\s*pants?\b/i.test(normalizedName)) return 'sweatpants';
  return null;
};

export const resolveEffectiveCategory = (garmentOrCategory) => {
  if (garmentOrCategory && typeof garmentOrCategory === 'object') {
    const rawCategory = normalizeText(garmentOrCategory.category);
    if (rawCategory && rawCategory !== 'other') {
      return rawCategory;
    }
    return inferCategoryFromName(garmentOrCategory.name) || rawCategory;
  }
  return normalizeText(garmentOrCategory);
};

export const getGarmentRole = (garmentOrCategory) => {
  const normalized = resolveEffectiveCategory(garmentOrCategory);
  if (CATEGORY_ROLE_MAP[normalized]) {
    return CATEGORY_ROLE_MAP[normalized];
  }
  if (normalized.includes('shirt') && !normalized.includes('t-shirt')) return 'top';
  if (normalized.includes('tee') || normalized.includes('top')) return 'top';
  if (
    normalized.includes('pant') ||
    normalized.includes('trouser') ||
    normalized.includes('jean') ||
    normalized.includes('jogger')
  ) {
    return 'bottom';
  }
  if (normalized.includes('jacket') || normalized.includes('coat') || normalized.includes('blazer')) return 'outerwear';
  if (normalized.includes('shoe') || normalized.includes('sneaker') || normalized.includes('loafer')) return 'shoes';
  if (normalized.includes('tradition') || normalized.includes('kurta') || normalized.includes('ethnic')) return 'traditional';
  if (normalized.includes('access') || normalized.includes('tie') || normalized.includes('watch')) return 'accessory';
  return 'other';
};

export const extractColorTokens = (rawColor) => {
  let remaining = normalizeText(rawColor);
  if (!remaining) return [];

  const tokens = [];
  for (const phrase of MULTI_WORD_COLORS) {
    if (remaining.includes(phrase)) {
      tokens.push(phrase === 'off white' ? 'off-white' : phrase);
      remaining = remaining.replaceAll(phrase, ' ');
    }
  }

  for (const part of remaining.split(/[\s,/&+-]+/)) {
    if (part && KNOWN_COLORS.has(part) && !tokens.includes(part)) {
      tokens.push(part);
    }
  }

  return tokens;
};

const evaluateSingleColorPair = (a, b, rawA, rawB) => {
  if (a === b) {
    if (NEUTRAL_COLORS.has(a)) {
      return { score: 8, reason: `Tonal ${a} creates a clean monochrome base` };
    }
    return { score: 2, reason: `Monochrome ${a} pairing` };
  }
  if (NEUTRAL_COLORS.has(a) && NEUTRAL_COLORS.has(b)) {
    return { score: 12, reason: `${rawA} and ${rawB} are timeless neutrals that balance easily` };
  }
  if (NEUTRAL_COLORS.has(a) || NEUTRAL_COLORS.has(b)) {
    return { score: 10, reason: `Pairing ${rawA} with ${rawB} keeps the palette grounded and cohesive` };
  }
  const aHarmonies = HARMONIOUS_COLOR_PAIRS[a] || [];
  const bHarmonies = HARMONIOUS_COLOR_PAIRS[b] || [];
  if (aHarmonies.includes(b) || bHarmonies.includes(a)) {
    return { score: 9, reason: `${rawA} and ${rawB} complement each other well` };
  }
  return { score: -2, reason: `${rawA} and ${rawB} is a bolder contrast combination` };
};

const BLUE_DENIM_TOKENS = new Set(['blue', 'light blue', 'navy', 'denim']);
const NON_CLEAN_DENIM_FINISH_REGEX =
  /\b(?:neon|acid(?:[-\s]?wash(?:ed)?)?|acidwash|distressed|ripped|shredded|bleached|torn|frayed|patchwork|splatter|tie[-\s]?dye)\b/i;
const PATTERN_OR_MULTICOLOR_DENIM_REGEX =
  /\b(?:multi[-\s]?colou?r(?:ed)?|multicolou?r(?:ed)?|multi|printed|patterned|plaid|check(?:ed|ered)?|striped?|floral|camo(?:uflage)?|color[-\s]?block(?:ed)?)\b/i;

const isCleanBlueDenimGarment = (garment, tokens = []) => {
  if (!garment || typeof garment !== 'object') return false;
  if (resolveEffectiveCategory(garment) !== 'jeans') return false;

  const normalizedColor = normalizeText(garment.color);
  if (!normalizedColor) return false;
  if (/[,/&+]|\band\b/i.test(normalizedColor)) return false;

  const garmentTokens = extractColorTokens(garment.color);
  if (
    garmentTokens.length === 0 ||
    !garmentTokens.every((token) => BLUE_DENIM_TOKENS.has(token))
  ) {
    return false;
  }

  if (
    !Array.isArray(tokens) ||
    tokens.length === 0 ||
    !tokens.every((token) => BLUE_DENIM_TOKENS.has(token))
  ) {
    return false;
  }

  const descriptor = `${normalizeText(garment.name)} ${normalizedColor} ${normalizeText(garment.pattern)}`.trim();
  if (
    NON_CLEAN_DENIM_FINISH_REGEX.test(descriptor) ||
    PATTERN_OR_MULTICOLOR_DENIM_REGEX.test(descriptor)
  ) {
    return false;
  }

  return true;
};

export const evaluateColorPair = (colorA, colorB, options = {}) => {
  const safeOptions = options && typeof options === 'object' ? options : {};
  const garmentA = safeOptions.garmentA ?? null;
  const garmentB = safeOptions.garmentB ?? null;

  const tokensA = extractColorTokens(colorA);
  const tokensB = extractColorTokens(colorB);

  if (tokensA.length === 0 || tokensB.length === 0) {
    return { score: 0, reason: 'Neutral pairing potential' };
  }

  let bestEval = null;
  for (const ta of tokensA) {
    for (const tb of tokensB) {
      const candidateEval = evaluateSingleColorPair(ta, tb, colorA, colorB);
      if (!bestEval || candidateEval.score > bestEval.score) {
        bestEval = candidateEval;
      }
    }
  }

  if (
    bestEval &&
    bestEval.score < 0 &&
    (isCleanBlueDenimGarment(garmentA, tokensA) ||
      isCleanBlueDenimGarment(garmentB, tokensB))
  ) {
    return {
      score: 0,
      reason: `Pairing ${colorA} with ${colorB} works neutrally because classic blue denim grounds the palette`,
    };
  }

  return bestEval;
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

const FORMAL_SHOE_CATEGORIES = new Set([
  'formal shoes',
  'dress shoes',
  'formal leather shoes',
  'oxfords',
  'loafers',
  'derbies',
  'brogues',
  'heels',
]);

const CASUAL_OR_ATHLETIC_SHOE_CATEGORIES = new Set([
  'sneakers',
  'running shoes',
  'training shoes',
  'sandals',
]);

export const isFormalShoe = (garment) => {
  if (!garment || getGarmentRole(garment) !== 'shoes') return false;
  const cat = resolveEffectiveCategory(garment);
  const name = normalizeText(garment.name);
  const style = normalizeText(garment.style);

  if (/\b(sneaker|trainer|running|gym|sports?|canvas|crocs|flip\s*flop|slipper)\b/i.test(name)) {
    return false;
  }
  if (FORMAL_SHOE_CATEGORIES.has(cat)) return true;
  if (
    /\b(formal|oxford|loafer|derby|derbies|brogue|dress\s+shoe|monk\s+strap|jutti|mojari)\b/i.test(
      name
    )
  ) {
    return true;
  }
  return cat === 'shoes' && (style === 'formal' || style === 'classic' || style === 'ethnic');
};

export const isAthleticOrCasualShoe = (garment) => {
  if (!garment || getGarmentRole(garment) !== 'shoes') return false;
  const cat = resolveEffectiveCategory(garment);
  const name = normalizeText(garment.name);
  const style = normalizeText(garment.style);

  if (CASUAL_OR_ATHLETIC_SHOE_CATEGORIES.has(cat)) return true;
  if (
    /\b(sneaker|trainer|running|gym|sports?|canvas|crocs|flip\s*flop|slipper|sandal)\b/i.test(
      name
    )
  ) {
    return true;
  }
  return ATHLETIC_OR_STREET_STYLES.has(style);
};

export const isShoeSuitableForOccasion = (shoe, occasion) => {
  if (!shoe) return false;
  if (occasion === 'Formal' || occasion === 'Interview') {
    return isFormalShoe(shoe);
  }
  if (occasion === 'Office' || occasion === 'Wedding') {
    return !isAthleticOrCasualShoe(shoe);
  }
  if (occasion === 'Gym') {
    const cat = resolveEffectiveCategory(shoe);
    return !GYM_UNSUITABLE_SHOES.has(cat) && !isFormalShoe(shoe);
  }
  return true;
};

const scoreShoeForOutfit = (shoe, coreGarments = [], occasion = 'Casual') => {
  if (!shoe) return -999;
  let score = getRotationScore(shoe) + scoreOccasionFit(shoe, occasion);
  for (const piece of coreGarments) {
    if (piece?.color) {
      score += evaluateColorPair(shoe.color, piece.color, {
        garmentA: shoe,
        garmentB: piece,
      }).score;
    }
  }
  if (['Formal', 'Interview', 'Office', 'Wedding'].includes(occasion)) {
    if (isFormalShoe(shoe)) score += 16;
    if (isAthleticOrCasualShoe(shoe)) score -= 20;
  } else if (occasion === 'Gym') {
    if (isAthleticOrCasualShoe(shoe)) score += 12;
    if (isFormalShoe(shoe)) score -= 22;
  } else if (occasion === 'Casual' || occasion === 'College') {
    if (isAthleticOrCasualShoe(shoe)) score += 4;
    if (isFormalShoe(shoe)) score -= 8;
  }
  return score;
};

export const getAccessoryKind = (garment) => {
  if (!garment) return 'other';
  const cat = resolveEffectiveCategory(garment);
  const name = normalizeText(garment.name);
  if (cat === 'tie' || cat === 'necktie' || cat === 'bowtie' || /\b(necktie|bowtie|tie)\b/i.test(name)) {
    return 'tie';
  }
  if (cat === 'watch' || /\b(watch|chronograph|timepiece|smartwatch)\b/i.test(name)) {
    return 'watch';
  }
  if (cat === 'pocket square' || cat === 'handkerchief' || /\bpocket\s+square\b/i.test(name)) {
    return 'pocket-square';
  }
  if (cat === 'belt' || /\bbelt\b/i.test(name)) {
    return 'belt';
  }
  if (cat === 'bracelet' || cat === 'bangle' || cat === 'wristband' || /\b(bracelet|bangle|wristband)\b/i.test(name)) {
    return 'bracelet';
  }
  return 'other';
};

const isAccessoryCompatibleForOutfit = (
  accessory,
  baseGarments = [],
  occasion = 'Casual',
  { hasTraditional = false } = {}
) => {
  if (!accessory || getGarmentRole(accessory) !== 'accessory') return false;
  if (['Gym', 'Other'].includes(occasion)) {
    return false;
  }

  const kind = getAccessoryKind(accessory);
  if (['Casual', 'College'].includes(occasion) && !['watch', 'bracelet', 'belt'].includes(kind)) {
    return false;
  }

  const style = normalizeText(accessory.style);
  const name = normalizeText(accessory.name);
  const isSportyAccessory =
    ATHLETIC_OR_STREET_STYLES.has(style) ||
    /\b(sport|gym|fitness|sweatband|smartband)\b/i.test(name);

  if (['Formal', 'Interview', 'Wedding', 'Office'].includes(occasion) && isSportyAccessory) {
    return false;
  }

  if (kind === 'tie') {
    if (hasTraditional) return false;
    if (!['Formal', 'Interview', 'Office', 'Wedding'].includes(occasion)) {
      return false;
    }
    const topPiece = baseGarments.find((g) => getGarmentRole(g) === 'top');
    const topCat = resolveEffectiveCategory(topPiece);
    // Do not pair a formal tie without a shirt/blouse or over casual knits
    if (!topPiece || !['shirt', 'blouse'].includes(topCat)) {
      return false;
    }
  }

  return true;
};

const selectCompatibleAccessoriesForOutfit = (
  accessories = [],
  baseGarments = [],
  occasion = 'Casual',
  { hasTraditional = false, maxCount = 2 } = {}
) => {
  const compatible = accessories
    .filter((acc) =>
      isAccessoryCompatibleForOutfit(acc, baseGarments, occasion, { hasTraditional })
    )
    .map((acc) => {
      let colorSum = 0;
      for (const base of baseGarments) {
        if (base?.color) {
          colorSum += evaluateColorPair(acc.color, base.color, {
            garmentA: acc,
            garmentB: base,
          }).score;
        }
      }
      const kind = getAccessoryKind(acc);
      let occasionBonus = 0;
      if ((occasion === 'Formal' || occasion === 'Interview') && kind === 'tie') {
        occasionBonus += 12;
      } else if (kind === 'watch') {
        occasionBonus += occasion === 'Office' ? 10 : 8;
      } else if (kind === 'pocket-square' && (occasion === 'Wedding' || occasion === 'Formal')) {
        occasionBonus += 10;
      }
      return {
        garment: acc,
        kind,
        score: colorSum + occasionBonus + getRotationScore(acc),
      };
    })
    .sort((a, b) => b.score - a.score);

  const picked = [];
  const pickedKinds = new Set();
  for (const entry of compatible) {
    if (picked.length >= maxCount) break;
    // Avoid adding two items of the same accessory sub-kind (e.g. two ties)
    if (entry.kind !== 'other' && pickedKinds.has(entry.kind)) continue;
    picked.push(entry.garment);
    if (entry.kind !== 'other') {
      pickedKinds.add(entry.kind);
    }
  }

  return picked;
};

const isGymTopSuitable = (garment) => {
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment?.style);
  return (
    GYM_TOP_CATEGORIES.has(cat) ||
    (!GYM_UNSUITABLE_TOPS.has(cat) && (style === 'sporty' || style === 'athletic'))
  );
};

const isGymBottomSuitable = (garment) => {
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment?.style);
  return (
    GYM_BOTTOM_CATEGORIES.has(cat) ||
    (!GYM_UNSUITABLE_BOTTOMS.has(cat) && (style === 'sporty' || style === 'athletic'))
  );
};

const ACTIVEWEAR_BOTTOM_CATEGORIES = new Set([
  'trackpant',
  'trackpants',
  'track pant',
  'track pants',
  'joggers',
  'jogger',
  'sweatpants',
  'sweatpant',
  'shorts',
]);
const FORMAL_OUTERWEAR_CATEGORIES = new Set(['blazer', 'coat']);
const FORMAL_STYLES = new Set(['formal', 'classic']);
const OFFICE_STYLES = new Set(['formal', 'classic', 'smart-casual', 'smart casual', 'minimal']);
const FESTIVE_STYLES = new Set(['ethnic', 'traditional', 'formal', 'classic']);
const ATHLETIC_OR_STREET_STYLES = new Set(['sporty', 'athletic', 'streetwear']);
const CASUAL_OR_ATHLETIC_STYLES = new Set(['casual', 'sporty', 'athletic', 'streetwear']);
const TAILORED_BOTTOM_CATEGORIES = new Set(['trousers', 'chinos', 'skirt']);
const TRADITIONAL_CATEGORIES = new Set(['traditional', 'traditional clothing', 'kurta', 'sherwani', 'ethnic', 'saree']);

const isFormalOuterwear = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return FORMAL_OUTERWEAR_CATEGORIES.has(cat) || (cat === 'jacket' && FORMAL_STYLES.has(style));
};

const isOfficeOuterwear = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return FORMAL_OUTERWEAR_CATEGORIES.has(cat) || (cat === 'jacket' && OFFICE_STYLES.has(style));
};

const isWeddingOuterwear = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return FORMAL_OUTERWEAR_CATEGORIES.has(cat) || (cat === 'jacket' && FESTIVE_STYLES.has(style));
};

const isFormalTopSuitable = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return ['shirt', 'blouse'].includes(cat) && !ATHLETIC_OR_STREET_STYLES.has(style);
};

const isFormalBottomSuitable = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return TAILORED_BOTTOM_CATEGORIES.has(cat) && !ATHLETIC_OR_STREET_STYLES.has(style);
};

const isOfficeTopSuitable = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return ['shirt', 'blouse', 'polo'].includes(cat) && !ATHLETIC_OR_STREET_STYLES.has(style);
};

const isOfficeBottomSuitable = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return TAILORED_BOTTOM_CATEGORIES.has(cat) && !ATHLETIC_OR_STREET_STYLES.has(style);
};

const isWeddingBottomSuitable = (garment) => {
  if (!garment) return false;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  return (
    (TAILORED_BOTTOM_CATEGORIES.has(cat) || TRADITIONAL_CATEGORIES.has(cat)) &&
    !ATHLETIC_OR_STREET_STYLES.has(style)
  );
};

export const scoreOccasionFit = (garment, occasion) => {
  const rules = OCCASION_RULES[occasion] || OCCASION_RULES.Other;
  const cat = resolveEffectiveCategory(garment);
  const style = normalizeText(garment.style);
  let score = 0;

  if (rules.preferredCategories.includes(cat)) {
    score += 10;
  }
  if (rules.preferredStyles.includes(style)) {
    score += 8;
  }

  // Penalize clearly mismatched formality
  if (occasion === 'Formal' || occasion === 'Interview') {
    if (ACTIVEWEAR_BOTTOM_CATEGORIES.has(cat) || ['t-shirt', 'tshirt', 'hoodie'].includes(cat)) {
      score -= 22;
    } else if (cat === 'jeans') {
      score -= 16;
    }
    if (cat === 'jacket' && !FORMAL_STYLES.has(style)) {
      score -= 14;
    }
    if (FORMAL_OUTERWEAR_CATEGORIES.has(cat) || (cat === 'trousers' && FORMAL_STYLES.has(style))) {
      score += 4;
    }
  } else if (occasion === 'Office') {
    if (ACTIVEWEAR_BOTTOM_CATEGORIES.has(cat)) {
      score -= 18;
    } else if (['t-shirt', 'tshirt', 'hoodie'].includes(cat)) {
      score -= 10;
    } else if (cat === 'jeans') {
      score -= 6;
    }
    if (cat === 'jacket' && ATHLETIC_OR_STREET_STYLES.has(style)) {
      score -= 12;
    }
    if (FORMAL_OUTERWEAR_CATEGORIES.has(cat)) {
      score += 4;
    }
  } else if (occasion === 'Wedding') {
    if (ACTIVEWEAR_BOTTOM_CATEGORIES.has(cat) || ['t-shirt', 'tshirt', 'hoodie'].includes(cat)) {
      score -= 22;
    } else if (cat === 'jeans') {
      score -= 14;
    }
    if (cat === 'jacket' && CASUAL_OR_ATHLETIC_STYLES.has(style)) {
      score -= 14;
    }
    if (TRADITIONAL_CATEGORIES.has(cat)) {
      score += 8;
    }
  } else if (occasion === 'Party') {
    if (ACTIVEWEAR_BOTTOM_CATEGORIES.has(cat)) {
      score -= 20;
    }
    if (cat === 'jacket' && (style === 'sporty' || style === 'athletic')) {
      score -= 10;
    }
  } else if (occasion === 'Gym') {
    if (GYM_UNSUITABLE_BOTTOMS.has(cat)) score -= 18;
    if (GYM_UNSUITABLE_TOPS.has(cat)) score -= 16;
    if (GYM_UNSUITABLE_SHOES.has(cat)) score -= 12;
  }

  return score;
};

const evaluateOccasionSuitability = ({
  occasion,
  top,
  bottom,
  outerwear,
  hasTraditional = false,
}) => {
  if (occasion === 'Gym') {
    const topOk = isGymTopSuitable(top);
    const bottomOk = isGymBottomSuitable(bottom);
    const missingSlots = [];
    if (!topOk) missingSlots.push('athletic top');
    if (!bottomOk) missingSlots.push('gym bottom');
    return {
      topOk,
      bottomOk,
      outerwearOk: true,
      isClosestAvailable: !topOk || !bottomOk,
      missingSummary: missingSlots.join(' and '),
    };
  }

  if (occasion === 'Formal' || occasion === 'Interview') {
    const topOk = isFormalTopSuitable(top);
    const bottomOk = isFormalBottomSuitable(bottom);
    const outerwearOk = isFormalOuterwear(outerwear);
    const missingSlots = [];
    if (!topOk) missingSlots.push(occasion === 'Interview' ? 'professional shirt' : 'formal shirt');
    if (!bottomOk) missingSlots.push('tailored trousers');
    if (!outerwearOk) missingSlots.push('formal blazer or coat');
    return {
      topOk,
      bottomOk,
      outerwearOk,
      isClosestAvailable: !topOk || !bottomOk || !outerwearOk,
      missingSummary: missingSlots.join(', '),
    };
  }

  if (occasion === 'Office') {
    const topOk = isOfficeTopSuitable(top);
    const bottomOk = isOfficeBottomSuitable(bottom);
    const outerwearOk = isOfficeOuterwear(outerwear);
    const missingSlots = [];
    if (!topOk) missingSlots.push('collared office shirt');
    if (!bottomOk) missingSlots.push('tailored trousers');
    return {
      topOk,
      bottomOk,
      outerwearOk,
      isClosestAvailable: !topOk || !bottomOk,
      missingSummary: missingSlots.join(' and '),
    };
  }

  if (occasion === 'Wedding') {
    if (hasTraditional) {
      return {
        topOk: true,
        bottomOk: true,
        outerwearOk: true,
        isClosestAvailable: false,
        missingSummary: '',
      };
    }
    const topOk = isFormalTopSuitable(top);
    const bottomOk = isWeddingBottomSuitable(bottom);
    const outerwearOk = isWeddingOuterwear(outerwear);
    const missingSlots = ['traditional or festive attire'];
    if (!bottomOk) missingSlots.push('tailored trousers');
    if (!outerwearOk) missingSlots.push('festive blazer or coat');
    return {
      topOk,
      bottomOk,
      outerwearOk,
      isClosestAvailable: !topOk || !bottomOk || !outerwearOk,
      missingSummary: missingSlots.join(', '),
    };
  }

  if (occasion === 'Party') {
    if (hasTraditional) {
      return {
        topOk: true,
        bottomOk: true,
        outerwearOk: true,
        isClosestAvailable: false,
        missingSummary: '',
      };
    }
    const topOk = Boolean(top) && getGarmentRole(top) === 'top';
    const bottomCat = resolveEffectiveCategory(bottom);
    const bottomStyle = normalizeText(bottom?.style);
    const bottomOk =
      Boolean(bottom) &&
      getGarmentRole(bottom) === 'bottom' &&
      !ACTIVEWEAR_BOTTOM_CATEGORIES.has(bottomCat) &&
      bottomStyle !== 'sporty' &&
      bottomStyle !== 'athletic';
    const missingSlots = [];
    if (!topOk) missingSlots.push('top');
    if (!bottomOk) missingSlots.push('party-ready jeans or trousers');
    return {
      topOk,
      bottomOk,
      outerwearOk: Boolean(outerwear),
      isClosestAvailable: !topOk || !bottomOk,
      missingSummary: missingSlots.join(' and '),
    };
  }

  if (hasTraditional) {
    return {
      topOk: true,
      bottomOk: true,
      outerwearOk: true,
      isClosestAvailable: false,
      missingSummary: '',
    };
  }

  const topOk = Boolean(top) && getGarmentRole(top) === 'top';
  const bottomOk = Boolean(bottom) && getGarmentRole(bottom) === 'bottom';
  const missingSlots = [];
  if (!topOk) missingSlots.push('top');
  if (!bottomOk) missingSlots.push('bottom');

  return {
    topOk,
    bottomOk,
    outerwearOk: true,
    isClosestAvailable: !topOk || !bottomOk,
    missingSummary: missingSlots.join(' and '),
  };
};

const pushMissingItemOnce = (missing, seenSlots, entry) => {
  if (!entry?.slot || seenSlots.has(entry.slot)) return;
  seenSlots.add(entry.slot);
  missing.push(entry);
};

const buildMissingItems = ({
  occasion,
  hasOuterwear,
  hasShoes,
  hasAccessory,
  hasTraditional,
  suitability,
}) => {
  const rules = OCCASION_RULES[occasion] || OCCASION_RULES.Other;
  const missing = [];
  const seenSlots = new Set();
  const topOk = suitability?.topOk ?? true;
  const bottomOk = suitability?.bottomOk ?? true;
  const outerwearOk = suitability?.outerwearOk ?? hasOuterwear;

  if (occasion === 'Gym') {
    if (!topOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'top',
        label: 'Breathable Athletic T-shirt',
        reason:
          'No breathable t-shirt or athletic top found in your wardrobe; a button-down shirt is only an available fallback.',
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: 'Trackpants, Joggers, or Gym Shorts',
        reason:
          'Jeans and formal trousers restrict movement and are not suitable for gym workouts.',
        priority: 'high',
      });
    }
  } else if (occasion === 'Formal' || occasion === 'Interview') {
    const isInterview = occasion === 'Interview';
    if (!topOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'top',
        label: isInterview ? 'Suitable Professional Shirt' : 'Formal Shirt',
        reason: `A crisp collared dress shirt is needed for ${occasion.toLowerCase()} standards.`,
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: isInterview ? 'Professional Trousers' : 'Tailored Formal Trousers',
        reason: `Jeans and trackpants are too casual for ${occasion.toLowerCase()} attire; tailored trousers are recommended.`,
        priority: 'high',
      });
    }
  } else if (occasion === 'Office') {
    if (!topOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'top',
        label: 'Professional Collared Shirt',
        reason: 'A crisp button-down or polo shirt fits professional office dress codes.',
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: 'Tailored Trousers',
        reason: 'Tailored trousers or chinos provide a sharper office silhouette than jeans or trackpants.',
        priority: 'high',
      });
    }
  } else if (occasion === 'Wedding' && !hasTraditional) {
    if (!topOk || !bottomOk || !outerwearOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'traditional',
        label: 'Traditional / Festive Outfit',
        reason: 'No traditional or festive ensemble found in your wardrobe for wedding wear.',
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: 'Tailored Formal Trousers',
        reason: 'Jeans and trackpants are too casual for wedding ceremonies or receptions.',
        priority: 'high',
      });
    }
  } else if (occasion === 'Party' && !hasTraditional) {
    if (!topOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'top',
        label: 'Party Shirt or Stylish Top',
        reason: 'A party-ready shirt or top is missing from your wardrobe to complete this look.',
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: 'Jeans or Tailored Trousers',
        reason: 'Trackpants and joggers are too athletic for party attire; jeans or tailored trousers work better.',
        priority: 'high',
      });
    }
  } else if (!hasTraditional) {
    if (!topOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'top',
        label: occasion === 'College' ? 'Casual Shirt, Polo, or T-shirt' : 'Shirt or T-shirt',
        reason: `A suitable top is missing from your wardrobe to complete this ${occasion.toLowerCase()} outfit.`,
        priority: 'high',
      });
    }
    if (!bottomOk) {
      pushMissingItemOnce(missing, seenSlots, {
        slot: 'bottom',
        label: occasion === 'College' ? 'Jeans, Chinos, or Trousers' : 'Trousers or Jeans',
        reason: `A suitable bottom is missing from your wardrobe to complete this ${occasion.toLowerCase()} outfit.`,
        priority: 'high',
      });
    }
  }

  if (!hasShoes) {
    pushMissingItemOnce(missing, seenSlots, {
      slot: 'shoes',
      label:
        occasion === 'Formal' || occasion === 'Interview'
          ? 'Formal Dress Shoes'
          : occasion === 'Office'
            ? 'Professional Footwear'
            : occasion === 'Wedding'
              ? 'Festive / Dress Footwear'
              : occasion === 'Gym'
                ? 'Athletic Sneakers / Training Shoes'
                : 'Versatile Footwear',
      reason:
        occasion === 'Gym'
          ? 'No athletic or training shoes found in your wardrobe for workout support.'
          : `No suitable ${occasion.toLowerCase()} shoes found in your wardrobe to anchor this outfit.`,
      priority: 'high',
    });
  }

  const needsTailoredOuterwear =
    rules.expectsOuterwear &&
    !hasTraditional &&
    (occasion === 'Formal' ||
    occasion === 'Interview' ||
    occasion === 'Office' ||
    occasion === 'Wedding'
      ? !outerwearOk
      : !hasOuterwear);

  if (needsTailoredOuterwear) {
    pushMissingItemOnce(missing, seenSlots, {
      slot: 'outerwear',
      label:
        occasion === 'Formal'
          ? 'Formal Blazer or Coat'
          : occasion === 'Interview'
            ? 'Professional Blazer or Coat'
            : occasion === 'Wedding'
              ? 'Appropriate Festive Outerwear'
              : occasion === 'Office'
                ? 'Blazer or Formal Coat'
                : 'Structured Jacket or Blazer',
      reason: `Adding a ${
        occasion === 'Wedding' ? 'festive blazer or tailored layer' : 'tailored blazer or formal coat'
      } elevates this ${occasion.toLowerCase()} look.`,
      priority:
        occasion === 'Formal' || occasion === 'Interview' || occasion === 'Wedding'
          ? 'high'
          : 'medium',
    });
  }

  if (rules.expectsAccessory && !hasAccessory) {
    pushMissingItemOnce(missing, seenSlots, {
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

const TITLE_SLOT_ORDER = [
  'traditional',
  'top',
  'bottom',
  'outerwear',
  'shoes',
  'accessory',
];

const MAX_OUTFIT_TITLE_LENGTH = 76;

const getSlotFallbackLabel = (slot) => {
  const normalized = normalizeText(slot);
  if (!normalized) return 'Item';
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

const getPieceLabel = (item) => {
  const rawName = typeof item?.garment?.name === 'string' ? item.garment.name.trim() : '';
  if (rawName) return rawName;

  const rawCategory =
    typeof item?.garment?.category === 'string' ? item.garment.category.trim() : '';
  if (rawCategory && rawCategory.toLowerCase() !== 'other') {
    return rawCategory;
  }

  return getSlotFallbackLabel(item?.slot);
};

const truncateLabel = (text, maxLength) => {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
};

const joinTitleLabels = (labels) => {
  if (labels.length === 0) return '';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')} & ${labels[labels.length - 1]}`;
};

const sortItemsForTitle = (items = []) => {
  return [...items].sort((a, b) => {
    const aIdx = TITLE_SLOT_ORDER.indexOf(normalizeText(a?.slot));
    const bIdx = TITLE_SLOT_ORDER.indexOf(normalizeText(b?.slot));
    const aRank = aIdx === -1 ? TITLE_SLOT_ORDER.length : aIdx;
    const bRank = bIdx === -1 ? TITLE_SLOT_ORDER.length : bIdx;
    return aRank - bRank;
  });
};

export const buildOutfitTitle = ({
  items = [],
  occasion = 'Casual',
  suffix = null,
  maxIncludedPieces = 3,
} = {}) => {
  const ordered = sortItemsForTitle(items);
  const rawLabels = ordered
    .slice(0, maxIncludedPieces)
    .map(getPieceLabel)
    .filter(Boolean);

  const fallbackPrefix =
    (OCCASION_RULES[occasion] || OCCASION_RULES.Other).titlePrefix;
  let baseTitle = joinTitleLabels(rawLabels) || fallbackPrefix;

  if (baseTitle.length > MAX_OUTFIT_TITLE_LENGTH && rawLabels.length > 0) {
    const budgetPerPiece = Math.max(
      14,
      Math.floor((MAX_OUTFIT_TITLE_LENGTH - (rawLabels.length - 1) * 3) / rawLabels.length)
    );
    baseTitle = joinTitleLabels(
      rawLabels.map((label) => truncateLabel(label, budgetPerPiece))
    );
  }

  return suffix ? `${baseTitle} · ${suffix}` : baseTitle;
};

const CORE_ROLE_SLOTS = new Set(['top', 'bottom', 'traditional']);

const extractGarmentId = (garmentOrRef) => {
  if (!garmentOrRef) return '';
  const raw =
    typeof garmentOrRef === 'object'
      ? (garmentOrRef._id ?? garmentOrRef.id ?? '')
      : garmentOrRef;
  const str = String(raw || '').trim();
  return str && str !== 'undefined' && str !== 'null' ? str : '';
};

const isCandidateFallback = (candidate) =>
  Boolean(
    candidate?.titleSuffix === 'Closest Available' ||
      String(candidate?.title || '').includes('Closest Available')
  );

/**
 * Returns a deterministic core-outfit key derived strictly from the principal
 * core garments (top + bottom, or traditional one-piece), ignoring shoes,
 * outerwear, and optional accessories.
 */
export const getCoreCombinationKey = (candidate) => {
  if (!candidate || typeof candidate !== 'object') return '';

  const coreIds = new Set();
  const items = Array.isArray(candidate.items) ? candidate.items : [];

  for (const item of items) {
    const slot = normalizeText(item?.slot);
    let isCore = false;
    if (CORE_ROLE_SLOTS.has(slot)) {
      isCore = true;
    } else if (!slot || slot === 'item') {
      const inferredRole = getGarmentRole(item?.garment);
      isCore = CORE_ROLE_SLOTS.has(inferredRole);
    }

    if (isCore) {
      const id = extractGarmentId(item?.garment);
      if (id) coreIds.add(id);
    }
  }

  if (coreIds.size === 0) {
    for (const ref of [candidate.top, candidate.bottom]) {
      const id = extractGarmentId(ref);
      if (id) coreIds.add(id);
    }
  }

  if (coreIds.size > 0) {
    return [...coreIds].sort().join('-');
  }

  // Fallback for synthetic candidates without garment IDs
  if (typeof candidate.combinationKey === 'string' && candidate.combinationKey.trim()) {
    return candidate.combinationKey.trim();
  }
  return '';
};

const partitionByCoreDiversity = (tierCandidates) => {
  const primary = [];
  const backfill = [];
  const seenCoreKeys = new Set();

  for (const candidate of tierCandidates) {
    const coreKey = getCoreCombinationKey(candidate);
    if (!coreKey || !seenCoreKeys.has(coreKey)) {
      primary.push(candidate);
      if (coreKey) seenCoreKeys.add(coreKey);
    } else {
      backfill.push(candidate);
    }
  }

  return [...primary, ...backfill];
};

/**
 * Reorders already-ranked candidates to prioritize distinct core combinations
 * before controlled backfill of shoe/outerwear permutations, while strictly
 * keeping suitable outfits ahead of Closest Available fallback candidates.
 */
export const diversifyRankedCandidates = (candidates = [], limit = null) => {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const suitable = [];
  const fallbacks = [];
  for (const candidate of candidates) {
    if (isCandidateFallback(candidate)) {
      fallbacks.push(candidate);
    } else {
      suitable.push(candidate);
    }
  }

  const ordered = [
    ...partitionByCoreDiversity(suitable),
    ...partitionByCoreDiversity(fallbacks),
  ];

  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    return ordered.slice(0, limit);
  }
  return ordered;
};

const ensureUniqueCandidateTitles = (candidates) => {
  const titleCounts = new Map();
  for (const candidate of candidates) {
    titleCounts.set(candidate.title, (titleCounts.get(candidate.title) || 0) + 1);
  }

  const seenFinalTitles = new Set();
  for (const candidate of candidates) {
    let resolvedTitle = candidate.title;

    if ((titleCounts.get(candidate.title) || 0) > 1) {
      const ordered = sortItemsForTitle(candidate.items);
      if (ordered.length > 3) {
        const expanded = buildOutfitTitle({
          items: ordered,
          occasion: candidate.occasion,
          suffix: candidate.titleSuffix || null,
          maxIncludedPieces: ordered.length,
        });
        resolvedTitle = expanded;
      }
    }

    if (seenFinalTitles.has(resolvedTitle)) {
      let counter = 2;
      while (seenFinalTitles.has(`${resolvedTitle} (${counter})`)) {
        counter += 1;
      }
      resolvedTitle = `${resolvedTitle} (${counter})`;
    }

    seenFinalTitles.add(resolvedTitle);
    candidate.title = resolvedTitle;
    delete candidate.titleSuffix;
  }
};

const isOuterwearSuitable = (outerwear, top, bottom, occasion) => {
  const topEval = top
    ? evaluateColorPair(outerwear.color, top.color, { garmentA: outerwear, garmentB: top })
    : { score: 0 };
  const bottomEval = bottom
    ? evaluateColorPair(outerwear.color, bottom.color, { garmentA: outerwear, garmentB: bottom })
    : { score: 0 };
  const occasionFit = scoreOccasionFit(outerwear, occasion);
  const outerStyle = normalizeText(outerwear.style);

  if (occasion === 'Formal' || occasion === 'Interview') {
    if (!isFormalOuterwear(outerwear)) return false;
  } else if (occasion === 'Wedding') {
    if (!isWeddingOuterwear(outerwear)) return false;
  } else if (occasion === 'Office') {
    if (ATHLETIC_OR_STREET_STYLES.has(outerStyle)) return false;
  }

  return topEval.score >= 0 && bottomEval.score >= 0 && occasionFit >= 0;
};

const scoreOuterwearForOutfit = (outerwear, top, bottom, occasion) => {
  const topEval = top
    ? evaluateColorPair(outerwear.color, top.color, { garmentA: outerwear, garmentB: top })
    : { score: 0 };
  const bottomEval = bottom
    ? evaluateColorPair(outerwear.color, bottom.color, { garmentA: outerwear, garmentB: bottom })
    : { score: 0 };
  const occasionFit = scoreOccasionFit(outerwear, occasion);
  const rotation = getRotationScore(outerwear);

  const outerStyle = normalizeText(outerwear.style);
  const topStyle = normalizeText(top?.style);
  const bottomStyle = normalizeText(bottom?.style);
  const outerCat = resolveEffectiveCategory(outerwear);

  let synergy = 0;
  if (outerStyle && (outerStyle === topStyle || outerStyle === bottomStyle)) {
    synergy += 3;
  }
  if (
    (outerStyle === 'sporty' || outerStyle === 'athletic') &&
    (bottomStyle === 'streetwear' || topStyle === 'streetwear' || bottomStyle === 'sporty')
  ) {
    synergy += 3;
  }
  if (['Formal', 'Interview', 'Office', 'Wedding'].includes(occasion)) {
    if (outerCat === 'blazer' || outerCat === 'coat') synergy += 10;
    if (ATHLETIC_OR_STREET_STYLES.has(outerStyle)) synergy -= 12;
  }

  return topEval.score + bottomEval.score + occasionFit + rotation + synergy;
};

const clampScore = (value, min = 0, max = 100) =>
  Math.max(min, Math.min(max, value));

export const BASE_SCORE_MAX = 90;

const normalizeOccasionFit = (rawFit, occasion) => {
  if (occasion === 'Other') {
    return 0.75;
  }
  return clampScore((rawFit + 22) / 40, 0, 1);
};

const normalizeRotationPoints = (garments = []) => {
  if (garments.length === 0) return 0;
  const totalRotation = garments.reduce((sum, g) => sum + getRotationScore(g), 0);
  const avgRotation = totalRotation / garments.length;
  return Math.round(clampScore((avgRotation + 10) / 22, 0, 1) * 14);
};

const normalizeColorHarmonyPoints = (colorEvalScore, outerwear = null, top = null, bottom = null) => {
  const basePoints = 4 + ((clampScore(colorEvalScore, -2, 12) + 2) / 14) * 16;
  let outerwearBonus = 0;
  if (outerwear && (top || bottom)) {
    const scores = [top, bottom]
      .filter(Boolean)
      .map((piece) =>
        evaluateColorPair(outerwear.color, piece.color, {
          garmentA: outerwear,
          garmentB: piece,
        }).score
      );
    if (scores.every((s) => s >= 8)) outerwearBonus = 2;
    else if (scores.every((s) => s >= 0)) outerwearBonus = 1;
  }
  return Math.round(clampScore(basePoints + outerwearBonus, 0, 22));
};

const matchesColorHint = (garments, colorHint) => {
  if (!colorHint) return false;
  const hint = normalizeText(colorHint);
  if (!hint) return false;
  return garments.some((g) => {
    const tokens = extractColorTokens(g?.color);
    return tokens.includes(hint) || normalizeText(g?.color).includes(hint);
  });
};

const getSeasonScoreAdjustment = (garments = [], seasonHint = null) => {
  const hint = normalizeText(seasonHint);
  if (!hint || hint === 'all-season') return 0;

  let adjustment = 0;
  for (const garment of garments) {
    const gSeason = normalizeText(garment?.season);
    if (!gSeason) continue;
    if (gSeason === hint) {
      adjustment += 3;
    } else if (hint === 'summer' && gSeason === 'winter') {
      adjustment -= 8;
    } else if (hint === 'winter' && gSeason === 'summer') {
      adjustment -= 4;
    } else if (hint === 'monsoon' && gSeason === 'winter') {
      adjustment -= 4;
    }
  }
  return clampScore(adjustment, -10, 6);
};

const WEATHER_BREATHABLE_TERMS = [
  'linen',
  'cotton',
  'breathable',
  'lightweight',
  'mesh',
  'summer',
];

const WEATHER_HEAVY_WARM_TERMS = [
  'wool',
  'fleece',
  'knit',
  'puffer',
  'thermal',
  'heavy',
  'sweater',
  'hoodie',
  'coat',
  'jacket',
];

const WEATHER_RAIN_LAYER_TERMS = [
  'rain',
  'waterproof',
  'water-resistant',
  'windbreaker',
  'trench',
  'monsoon',
];

const WEATHER_SUEDE_OPEN_TERMS = [
  'suede',
  'sandal',
  'sandals',
  'flip-flop',
  'slipper',
];

const getGarmentMetadataBlob = (g) =>
  `${normalizeText(g?.name)} ${normalizeText(g?.category)} ${normalizeText(
    g?.style
  )} ${normalizeText(g?.season)} ${normalizeText(g?.notes)}`.trim();

/**
 * Adjusts base outfit score deterministically using live Open-Meteo weather metrics
 * (temperature bands, feels-like, wind, humidity, rain probability) and garment fabrics.
 * Returns 0 when weatherContext is absent so baseline behavior stays untouched.
 */
export const getWeatherScoreAdjustment = (garments = [], weatherContext = null) => {
  if (!weatherContext || !weatherContext.ok) return 0;

  const flags = weatherContext.flags || {};
  let delta = 0;

  let hasWarmOuterOrKnit = false;
  let hasClosedShoes = false;
  let hasRainLayer = false;

  for (const garment of garments) {
    const blob = getGarmentMetadataBlob(garment);
    const cat = normalizeText(garment?.category);

    const isOuterOrWarm =
      ['coat', 'jacket', 'blazer', 'cardigan', 'waistcoat', 'sweater', 'hoodie'].includes(cat) ||
      WEATHER_HEAVY_WARM_TERMS.some((t) => blob.includes(t));
    if (isOuterOrWarm) hasWarmOuterOrKnit = true;

    const isBreathableOrLight =
      ['t-shirt', 'shirt', 'polo', 'shorts'].includes(cat) ||
      WEATHER_BREATHABLE_TERMS.some((t) => blob.includes(t));

    if (
      ['shoes', 'formal shoes', 'boots', 'sneakers', 'derbies', 'oxfords', 'loafers'].includes(
        cat
      ) &&
      !WEATHER_SUEDE_OPEN_TERMS.some((t) => blob.includes(t))
    ) {
      hasClosedShoes = true;
    }

    if (WEATHER_RAIN_LAYER_TERMS.some((t) => blob.includes(t))) {
      hasRainLayer = true;
    }

    if (flags.isHot || flags.isHumid) {
      if (isBreathableOrLight && !isOuterOrWarm) delta += 3;
      if (isOuterOrWarm || cat === 'coat' || cat === 'sweater' || cat === 'hoodie') {
        delta -= flags.isHot ? 6 : 3;
      }
    }

    if (flags.isVeryCold || flags.isCold) {
      if (cat === 'shorts') delta -= 8;
      if (cat === 'coat' || cat === 'sweater' || cat === 'hoodie') delta += 5;
      else if (cat === 'jacket' || cat === 'blazer') delta += 4;
      if (WEATHER_HEAVY_WARM_TERMS.some((t) => blob.includes(t))) delta += 2;
    }

    if (flags.isRainy && WEATHER_SUEDE_OPEN_TERMS.some((t) => blob.includes(t))) {
      delta -= 8;
    }
  }

  if (flags.isVeryCold || flags.isCold) {
    delta += hasWarmOuterOrKnit ? 6 : -8;
  } else if (flags.isCool || flags.isWindy) {
    delta += hasWarmOuterOrKnit ? 5 : flags.isWindy ? -4 : 0;
  }

  if (flags.isRainy) {
    if (hasRainLayer || hasWarmOuterOrKnit) delta += 5;
    if (hasClosedShoes) delta += 3;
  }

  return clampScore(delta, -16, 14);
};

const computeNormalizedBaseScore = ({
  occasion,
  rules,
  coreGarments,
  allGarments,
  colorPoints,
  suitability,
  hasShoe,
  hasTraditional = false,
  selectedOuterwear = null,
  optionalOuterwearIdx = 0,
  colorHint = null,
  seasonHint = null,
  weatherContext = null,
}) => {
  const avgCoreFit =
    coreGarments.reduce(
      (sum, g) => sum + normalizeOccasionFit(scoreOccasionFit(g, occasion), occasion),
      0
    ) / Math.max(1, coreGarments.length);

  const coreFitPoints = avgCoreFit * 36;

  let completenessPoints = 12;
  if (!suitability.topOk) completenessPoints -= 4;
  if (!suitability.bottomOk) completenessPoints -= 4;
  if (rules.expectsOuterwear && !hasTraditional && !suitability.outerwearOk) {
    completenessPoints -= 3;
  }
  if (!hasShoe) {
    completenessPoints -= 2;
  }
  const weatherPrefersLayer = Boolean(
    weatherContext?.ok &&
      (weatherContext.flags?.isVeryCold ||
        weatherContext.flags?.isCold ||
        weatherContext.flags?.isCool ||
        weatherContext.flags?.isWindy ||
        weatherContext.flags?.isRainy)
  );
  if (!rules.expectsOuterwear && selectedOuterwear && !weatherPrefersLayer) {
    completenessPoints += optionalOuterwearIdx === 1 ? 0 : -3;
  }
  completenessPoints = clampScore(completenessPoints, 0, 12);

  const rotationPoints = normalizeRotationPoints(allGarments);
  const hintPoints = matchesColorHint(allGarments, colorHint) ? 6 : 0;
  const seasonPoints = getSeasonScoreAdjustment(allGarments, seasonHint);
  const weatherPoints = getWeatherScoreAdjustment(allGarments, weatherContext);

  let rawBase = Math.round(
    coreFitPoints +
      completenessPoints +
      colorPoints +
      rotationPoints +
      hintPoints +
      seasonPoints +
      weatherPoints
  );

  // Ensure Closest Available fallbacks stay clearly below fully suitable outfits
  if (suitability.isClosestAvailable) {
    rawBase = Math.min(rawBase, 72);
  }

  return clampScore(rawBase, 0, BASE_SCORE_MAX);
};

/**
 * Generates candidate outfits using deterministic styling rules.
 * Returns { outfits, readinessMessage, missingCategories }.
 */
export const generateRuleBasedCandidates = (
  garments,
  {
    occasion = 'Casual',
    colorHint = null,
    seasonHint = null,
    weatherContext = null,
    limit = 12,
  } = {}
) => {
  const effectiveSeasonHint =
    seasonHint && normalizeText(seasonHint) !== 'all-season'
      ? seasonHint
      : weatherContext?.ok && weatherContext.inferredSeason !== 'All-Season'
        ? weatherContext.inferredSeason
        : seasonHint;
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
    const role = getGarmentRole(garment);
    if (byRole[role]) {
      byRole[role].push(garment);
    }
  }

  const canBuildStandard = byRole.top.length > 0 && byRole.bottom.length > 0;
  const canBuildTraditional =
    (normalizedOccasion === 'Wedding' || normalizedOccasion === 'Party' || normalizedOccasion === 'Other') &&
    byRole.traditional.length > 0;
  const canBuildPartialStandard =
    !canBuildStandard &&
    !canBuildTraditional &&
    (byRole.top.length > 0 || byRole.bottom.length > 0);

  if (!canBuildStandard && !canBuildPartialStandard && !canBuildTraditional) {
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
    for (const trad of byRole.traditional) {
      const rankedShoes =
        byRole.shoes.length > 0
          ? [...byRole.shoes].sort(
              (a, b) =>
                scoreShoeForOutfit(b, [trad], normalizedOccasion) -
                scoreShoeForOutfit(a, [trad], normalizedOccasion)
            )
          : [null];

      for (const shoe of rankedShoes.slice(0, 3)) {
        const baseForAcc = shoe ? [trad, shoe] : [trad];
        const selectedAccessories = selectCompatibleAccessoriesForOutfit(
          byRole.accessory,
          baseForAcc,
          normalizedOccasion,
          { hasTraditional: true }
        );
        const items = [{ slot: 'traditional', garment: trad }];
        if (shoe) items.push({ slot: 'shoes', garment: shoe });
        for (const acc of selectedAccessories) {
          items.push({ slot: 'accessory', garment: acc });
        }

        const key = items.map((i) => String(i.garment._id)).sort().join('-');
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const tradItems = items.map((i) => i.garment);
        const tradColorPoints = shoe
          ? Math.round(
              clampScore(
                16 +
                  (evaluateColorPair(trad.color, shoe.color, {
                    garmentA: trad,
                    garmentB: shoe,
                  }).score >= 8
                    ? 4
                    : 1),
                0,
                22
              )
            )
          : 16;

        const score = computeNormalizedBaseScore({
          occasion: normalizedOccasion,
          rules,
          coreGarments: [trad],
          allGarments: tradItems,
          colorPoints: tradColorPoints,
          suitability: {
            topOk: true,
            bottomOk: true,
            outerwearOk: true,
            isClosestAvailable: false,
          },
          hasShoe: Boolean(shoe),
          hasTraditional: true,
          colorHint,
          seasonHint: effectiveSeasonHint,
          weatherContext,
        });

        const hasSuitableShoe = shoe
          ? isShoeSuitableForOccasion(shoe, normalizedOccasion)
          : false;
        const missingItems = buildMissingItems({
          occasion: normalizedOccasion,
          hasOuterwear: true,
          hasShoes: hasSuitableShoe,
          hasAccessory: selectedAccessories.length > 0,
          hasTraditional: true,
        });

        candidates.push({
          combinationKey: key,
          title: buildOutfitTitle({
            items,
            occasion: normalizedOccasion,
          }),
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

  // Standard top + bottom (or Closest Available single-anchor partial look when one essential core piece is absent)
  if (canBuildStandard || canBuildPartialStandard) {
    const topPool = byRole.top.length > 0 ? byRole.top : [null];
    const bottomPool = byRole.bottom.length > 0 ? byRole.bottom : [null];

    for (const top of topPool) {
      for (const bottom of bottomPool) {
        const coreGarments = [top, bottom].filter(Boolean);
        const anchorGarment = coreGarments[0];
        const colorEval =
          top && bottom
            ? evaluateColorPair(top.color, bottom.color, {
                garmentA: top,
                garmentB: bottom,
              })
            : {
                score: 4,
                reason: `${anchorGarment.name} provides a clean ${anchorGarment.color || 'neutral'} base while you complete the remaining piece.`,
              };

        const scoredOuterwear = byRole.outerwear
          .filter((outerwear) =>
            isOuterwearSuitable(outerwear, top, bottom, normalizedOccasion)
          )
          .map((outerwear) => ({
            garment: outerwear,
            compatibilityScore: scoreOuterwearForOutfit(
              outerwear,
              top,
              bottom,
              normalizedOccasion
            ),
          }))
          .sort((a, b) => b.compatibilityScore - a.compatibilityScore);

        let outerwearVariants;
        if (normalizedOccasion === 'Gym') {
          outerwearVariants = [null];
        } else if (rules.expectsOuterwear) {
          outerwearVariants =
            scoredOuterwear.length > 0 ? [scoredOuterwear[0].garment] : [null];
        } else {
          // For Casual, College, and Other: include unlayered base plus compatible jacket options
          outerwearVariants = [
            null,
            ...scoredOuterwear.slice(0, 2).map((entry) => entry.garment),
          ];
        }

        const rankedShoes =
          byRole.shoes.length > 0
            ? [...byRole.shoes].sort(
                (a, b) =>
                  scoreShoeForOutfit(b, coreGarments, normalizedOccasion) -
                  scoreShoeForOutfit(a, coreGarments, normalizedOccasion)
              )
            : [null];

        for (let outerIdx = 0; outerIdx < outerwearVariants.length; outerIdx += 1) {
          const selectedOuterwear = outerwearVariants[outerIdx];
          for (const shoe of rankedShoes.slice(0, 3)) {
            const baseForAcc = [...coreGarments, selectedOuterwear, shoe].filter(Boolean);
            const selectedAccessories =
              rules.expectsAccessory || normalizedOccasion === 'Office'
                ? selectCompatibleAccessoriesForOutfit(
                    byRole.accessory,
                    baseForAcc,
                    normalizedOccasion,
                    { hasTraditional: false }
                  )
                : [];

            const items = [];
            if (top) items.push({ slot: 'top', garment: top });
            if (bottom) items.push({ slot: 'bottom', garment: bottom });
            if (selectedOuterwear) {
              items.push({ slot: 'outerwear', garment: selectedOuterwear });
            }
            if (shoe) items.push({ slot: 'shoes', garment: shoe });
            for (const acc of selectedAccessories) {
              items.push({ slot: 'accessory', garment: acc });
            }

            const key = items.map((i) => String(i.garment._id)).sort().join('-');
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);

            const suitability = evaluateOccasionSuitability({
              occasion: normalizedOccasion,
              top,
              bottom,
              outerwear: selectedOuterwear,
              hasTraditional: false,
            });

            const hasSuitableShoe = shoe
              ? isShoeSuitableForOccasion(shoe, normalizedOccasion)
              : false;

            const colorPoints = normalizeColorHarmonyPoints(
              colorEval.score,
              selectedOuterwear,
              top,
              bottom
            );
            const score = computeNormalizedBaseScore({
              occasion: normalizedOccasion,
              rules,
              coreGarments,
              allGarments: items.map((i) => i.garment),
              colorPoints,
              suitability,
              hasShoe: hasSuitableShoe,
              hasTraditional: false,
              selectedOuterwear,
              optionalOuterwearIdx: outerIdx,
              colorHint,
              seasonHint: effectiveSeasonHint,
              weatherContext,
            });

            const missingItems = buildMissingItems({
              occasion: normalizedOccasion,
              hasOuterwear: Boolean(selectedOuterwear),
              hasShoes: hasSuitableShoe,
              hasAccessory: selectedAccessories.length > 0,
              hasTraditional: false,
              suitability,
            });

            let pairingReason;
            if (!top || !bottom) {
              const presentPiece = top || bottom;
              const missingRoleDesc = !top ? 'top' : 'bottom';
              pairingReason = `Closest available wardrobe look featuring ${presentPiece.name}; add a suitable ${missingRoleDesc} to complete this ${normalizedOccasion.toLowerCase()} outfit.`;
            } else if (normalizedOccasion === 'Gym') {
              if (!suitability.isClosestAvailable) {
                pairingReason = `Active gym pairing of ${top.name} and ${bottom.name}.`;
              } else if (suitability.bottomOk) {
                pairingReason = `${bottom.name} is gym-suitable, while ${top.name} is only an available wardrobe fallback because no athletic top is saved.`;
              } else if (suitability.topOk) {
                pairingReason = `${top.name} works for the gym, while ${bottom.name} is an available wardrobe fallback rather than workout bottoms.`;
              } else {
                pairingReason = `Available wardrobe fallback (${top.name} and ${bottom.name}); neither piece is suitable for a gym workout.`;
              }
            } else if (suitability.isClosestAvailable) {
              pairingReason = `Closest available wardrobe combination for ${normalizedOccasion.toLowerCase()}; missing ${suitability.missingSummary} for full ${normalizedOccasion.toLowerCase()} standards.`;
            } else {
              pairingReason = selectedOuterwear
                ? `Layered with ${selectedOuterwear.name} for ${normalizedOccasion.toLowerCase()} polish.`
                : `Clean ${normalizedOccasion.toLowerCase()} pairing of ${top.name} and ${bottom.name}.`;
            }

            const reasons = [
              colorEval.reason,
              pairingReason,
              (top?.wearCount ?? 0) === 0 || (bottom?.wearCount ?? 0) === 0
                ? 'Prioritizes less-worn items in your wardrobe to add variety.'
                : null,
            ].filter(Boolean);

            const titleSuffix = suitability.isClosestAvailable
              ? 'Closest Available'
              : null;
            const title = buildOutfitTitle({
              items,
              occasion: normalizedOccasion,
              suffix: titleSuffix,
            });

            candidates.push({
              combinationKey: key,
              title,
              titleSuffix,
              occasion: normalizedOccasion,
              items,
              top: top || null,
              bottom: bottom || null,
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
  }

  candidates.sort((a, b) => b.baseScore - a.baseScore);

  const selected = diversifyRankedCandidates(candidates, limit);
  ensureUniqueCandidateTitles(selected);

  return {
    outfits: selected,
    missingCategories: [],
    readinessMessage: null,
  };
};

/**
 * Selects the best single outfit for Today's Pick / contextual display:
 * - Prefers genuinely suitable looks over Closest Available fallbacks.
 * - Handles All-Season, Summer, Winter, and Monsoon consistently.
 */
export const selectBestOutfitForContext = (
  outfits = [],
  { seasonHint = null } = {}
) => {
  if (!Array.isArray(outfits) || outfits.length === 0) return null;

  const suitablePool = outfits.filter(
    (o) => !String(o?.title || '').includes('Closest Available')
  );
  const candidatePool = suitablePool.length > 0 ? suitablePool : outfits;

  const hint = normalizeText(seasonHint);
  if (!hint || hint === 'all-season') {
    return candidatePool[0];
  }

  const hasSeason = (outfit, target) =>
    (outfit.items || []).some(
      (item) => normalizeText(item?.garment?.season) === target
    );

  if (hint === 'summer') {
    const exactSummer = candidatePool.filter(
      (o) => hasSeason(o, 'summer') && !hasSeason(o, 'winter')
    );
    if (exactSummer.length > 0) return exactSummer[0];

    const nonWinter = candidatePool.filter((o) => !hasSeason(o, 'winter'));
    if (nonWinter.length > 0) return nonWinter[0];
  } else if (hint === 'winter') {
    const exactWinter = candidatePool.filter(
      (o) => hasSeason(o, 'winter') && !hasSeason(o, 'summer')
    );
    if (exactWinter.length > 0) return exactWinter[0];

    const anyWinter = candidatePool.filter((o) => hasSeason(o, 'winter'));
    if (anyWinter.length > 0) return anyWinter[0];
  } else if (hint === 'monsoon') {
    const exactMonsoon = candidatePool.filter((o) => hasSeason(o, 'monsoon'));
    if (exactMonsoon.length > 0) return exactMonsoon[0];

    const nonWinter = candidatePool.filter((o) => !hasSeason(o, 'winter'));
    if (nonWinter.length > 0) return nonWinter[0];
  }

  return candidatePool[0];
};


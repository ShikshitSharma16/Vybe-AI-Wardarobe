/**
 * Budget-Aware Shopping Suggestions Service
 *
 * Identifies missing wardrobe items, builds INR budget constraints (tier,
 * overall custom cap, or per-category cap), validates external retailer product
 * URLs & prices strictly when an approved catalog provider is connected,
 * and falls back cleanly to transparent search links + static guidance without
 * ever fabricating demo products, prices, ratings, or fake direct URLs.
 */

export const BUDGET_TIER_LABELS = {
  'under-2000': 'Under ₹2,000',
  '2000-5000': '₹2,000–₹5,000',
  '5000-plus': '₹5,000+',
  flexible: 'Flexible budget',
};

export const SUPPORTED_BUDGET_CATEGORIES = [
  'top',
  'bottom',
  'outerwear',
  'shoes',
  'traditional',
  'accessory',
  'belt',
  'bracelet',
  'pocket-square',
  'fragrance',
];

export const INDIAN_SHOPPING_RETAILERS = [
  { key: 'amazon-in', name: 'Amazon India', host: 'www.amazon.in' },
  { key: 'flipkart', name: 'Flipkart', host: 'www.flipkart.com' },
  { key: 'myntra', name: 'Myntra', host: 'www.myntra.com' },
  { key: 'ajio', name: 'Ajio', host: 'www.ajio.com' },
];

const RETAILER_PRIORITY_MAP = new Map([
  ['amazon india', 4],
  ['amazon.in', 4],
  ['flipkart', 3],
  ['myntra', 3],
  ['ajio', 2],
]);

const SLOT_KEYWORDS_FOR_RELEVANCE = {
  shoes: ['shoe', 'shoes', 'footwear', 'oxford', 'oxfords', 'derby', 'derbies', 'loafer', 'loafers', 'sneaker', 'sneakers', 'trainer', 'trainers', 'running', 'boot', 'boots', 'brogue', 'brogues', 'jutti', 'juttis', 'mojari', 'mojaris', 'waterproof'],
  outerwear: ['blazer', 'blazers', 'coat', 'coats', 'jacket', 'jackets', 'bandhgala', 'nehru jacket', 'overshirt', 'waistcoat', 'bomber', 'raincoat', 'rain jacket', 'windbreaker', 'trench', 'cardigan', 'parka', 'puffer'],
  accessory: ['tie', 'ties', 'necktie', 'neckties', 'watch', 'watches', 'belt', 'belts', 'pocket square', 'cufflink', 'cufflinks', 'umbrella', 'sunglasses', 'shades', 'cap', 'hat', 'beanie', 'glove', 'gloves', 'muffler', 'scarf', 'sock', 'socks'],
  top: ['shirt', 'shirts', 't-shirt', 't-shirts', 'tshirt', 'tshirts', 'tee', 'tees', 'polo', 'polos', 'oxford', 'kurta', 'kurtas', 'blouse', 'top', 'tops', 'sweater', 'sweatshirt', 'hoodie', 'thermal', 'base layer', 'inner'],
  bottom: ['trouser', 'trousers', 'pant', 'pants', 'chino', 'chinos', 'jean', 'jeans', 'trackpant', 'trackpants', 'jogger', 'joggers', 'short', 'shorts'],
  traditional: ['kurta', 'kurtas', 'sherwani', 'ethnic', 'bandhgala', 'saree', 'traditional', 'dhoti'],
};

const SLOT_NEGATIVE_KEYWORDS = {
  shoes: ['sock', 'socks', 'insole', 'insoles', 'shoelace', 'shoelaces', 'shoe lace', 'shoe laces', 'shoe polish', 'polish', 'shoe horn', 'shoe tree', 'shoe bag', 'shoe rack', 'shoe brush', 'cleaner', 'deodorizer'],
  outerwear: ['hanger', 'hangers', 'garment bag', 'lint roller', 'sock', 'socks'],
  top: ['hanger', 'hangers', 'garment bag', 'collar stay', 'collar stays', 'lint roller', 'sock', 'socks', 'underwear', 'boxer', 'briefs', 'cufflink', 'cufflinks'],
  bottom: ['hanger', 'hangers', 'garment bag', 'lint roller', 'sock', 'socks', 'underwear', 'belt buckle'],
  traditional: ['hanger', 'hangers', 'garment bag', 'lint roller', 'sock', 'socks'],
  accessory: ['hanger', 'hangers', 'watch strap cleaner', 'shoe polish'],
};

const INCOMPATIBLE_CATEGORY_KEYWORDS_BY_SLOT = {
  shoes: ['socks', 'sock', 'shoe care', 'accessories', 'accessory', 'electronics', 'shirt', 'trousers'],
  top: ['socks', 'sock', 'shoes', 'footwear', 'electronics', 'accessories', 'belt', 'belts'],
  bottom: ['socks', 'sock', 'shoes', 'footwear', 'electronics', 'accessories', 'belt', 'belts'],
  outerwear: ['socks', 'sock', 'shoes', 'footwear', 'electronics', 'accessories'],
  traditional: ['socks', 'sock', 'electronics'],
};

const RELEVANCE_STOPWORDS = new Set([
  'for',
  'and',
  'with',
  'the',
  'wear',
  'pair',
  'set',
  'item',
  'items',
  'pack',
]);

const BUYING_GUIDANCE_BY_SLOT = {
  shoes: {
    Formal:
      'Look for classic black or dark-brown Oxford or Derby shoes in matte leather or clean faux leather.',
    Interview:
      'Closed-toe black or dark-brown Derby or Oxford shoes keep the look crisp and professional.',
    Office:
      'Loafers or clean Derby shoes in brown, tan, or black pair well with both trousers and chinos.',
    Wedding:
      'Polished loafers, brogues, or embroidered juttis/mojaris (for traditional looks) elevate festive outfits.',
    Party:
      'Chelsea boots, sleek loafers, or minimalist clean sneakers complement evening looks.',
    Gym:
      'Look for cushioned athletic training or running shoes with breathable mesh and stable grip.',
    default:
      'Versatile white minimalist sneakers or neutral loafers work across most everyday outfits.',
  },
  outerwear: {
    Formal:
      'A structured single-breasted blazer in navy, charcoal, or black immediately sharpens formalwear.',
    Interview:
      'A tailored navy or charcoal blazer creates a confident, polished first impression.',
    Office:
      'A lightweight navy, olive, or grey blazer or overshirt adds structure without feeling stiff.',
    Wedding:
      'A tailored blazer, Nehru jacket, or structured bandhgala layers cleanly over festive wear.',
    Party:
      'A textured blazer, bomber, or clean denim/leather jacket adds evening depth.',
    default:
      'An olive, navy, or charcoal lightweight jacket layers easily across seasons.',
  },
  accessory: {
    Formal:
      'A dark silk tie, matching leather belt, and a subtle pocket square complete a formal suit or blazer.',
    Interview:
      'A solid or subtly textured navy/burgundy tie and matching leather belt keep focus on your presentation.',
    Wedding:
      'A pocket square, classic watch, or subtle lapel pin ties festive colors together.',
    default:
      'A classic leather belt and minimalist watch anchor the outfit cleanly.',
  },
  bottom: {
    Formal:
      'Choose tailored wool or cotton-blend dress trousers in charcoal, navy, or black.',
    Interview:
      'Cleanly pressed charcoal or navy tailored trousers project confidence and professionalism.',
    Office:
      'Tailored chinos or pleated/flat-front trousers in navy, charcoal, beige, or olive pair effortlessly with shirts.',
    Wedding:
      'Pair tailored formal trousers or matching ethnic bottoms depending on the ceremony dress code.',
    Gym:
      'Look for breathable trackpants, joggers, or athletic shorts with stretch for unrestricted movement.',
    default:
      'Tailored neutral trousers (navy, charcoal, or beige) or dark clean-wash jeans form a versatile base.',
  },
  top: {
    Formal:
      'A crisp long-sleeve Oxford, poplin, or twill dress shirt in white or pale blue is a formal staple.',
    Interview:
      'A well-fitted plain white or light-blue button-down dress shirt keeps the focus professional.',
    Office:
      'A crisp button-down shirt or structured polo in solid or subtle checks works across office settings.',
    Gym:
      'Look for a moisture-wicking athletic t-shirt or breathable cotton training tee.',
    default:
      'A crisp white or light-blue Oxford/poplin shirt pairs effortlessly across casual and formal settings.',
  },
  traditional: {
    Wedding:
      'A tailored kurta-pyjama set, bandhgala, or festive ethnic ensemble suits wedding celebrations.',
    default:
      'Consider adding a classic kurta or festive ethnic outfit for traditional celebrations.',
  },
};

export const formatInrPrice = (amount) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
};

const readCategoryBudgetValue = (categoryBudgetsInr, slot) => {
  if (!categoryBudgetsInr || !slot) return null;
  const key = String(slot).trim().toLowerCase();
  const raw =
    typeof categoryBudgetsInr.get === 'function'
      ? categoryBudgetsInr.get(key)
      : categoryBudgetsInr[key];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0
    ? Math.round(raw)
    : null;
};

export const resolveEffectiveBudget = ({
  budgetPreference = '2000-5000',
  overallBudgetInr = null,
  categoryBudgetsInr = null,
  slot = null,
} = {}) => {
  const categoryMax = readCategoryBudgetValue(categoryBudgetsInr, slot);
  if (categoryMax !== null) {
    return {
      source: 'category',
      tier: budgetPreference,
      minInr: null,
      maxInr: categoryMax,
      label: `Max ${formatInrPrice(categoryMax)} (${slot})`,
    };
  }

  if (
    typeof overallBudgetInr === 'number' &&
    Number.isFinite(overallBudgetInr) &&
    overallBudgetInr > 0
  ) {
    const rounded = Math.round(overallBudgetInr);
    return {
      source: 'overall',
      tier: budgetPreference,
      minInr: null,
      maxInr: rounded,
      label: `Max ${formatInrPrice(rounded)}`,
    };
  }

  if (budgetPreference === 'under-2000') {
    return {
      source: 'tier',
      tier: 'under-2000',
      minInr: null,
      maxInr: 2000,
      label: BUDGET_TIER_LABELS['under-2000'],
    };
  }
  if (budgetPreference === '2000-5000') {
    return {
      source: 'tier',
      tier: '2000-5000',
      minInr: null,
      maxInr: 5000,
      label: BUDGET_TIER_LABELS['2000-5000'],
    };
  }
  if (budgetPreference === '5000-plus') {
    return {
      source: 'tier',
      tier: '5000-plus',
      minInr: 5000,
      maxInr: null,
      label: BUDGET_TIER_LABELS['5000-plus'],
    };
  }

  return {
    source: 'tier',
    tier: 'flexible',
    minInr: null,
    maxInr: null,
    label: BUDGET_TIER_LABELS.flexible,
  };
};

const GOOGLE_HOST_PATTERN = /(^|\.)google\.[a-z.]+$/i;
const SEARCH_PATH_SEGMENTS = new Set([
  's',
  'search',
  'catalogsearch',
  'collection',
  'collections',
  'category',
  'categories',
  'c',
  'browse',
  'pr',
]);
const SEARCH_QUERY_PARAMS = ['k', 'q', 'rawQuery', 'text', 'search', 'query'];
const NON_PRODUCT_PATHS = new Set([
  'help',
  'about',
  'cart',
  'checkout',
  'login',
  'signup',
  'account',
  'privacy',
  'terms',
  'contact',
  'offers',
  'deals',
  'bestsellers',
  'gp',
]);
const PRODUCT_ROUTE_SEGMENTS = new Set([
  'product',
  'products',
  'p',
  'pd',
  'dp',
  'item',
  'items',
  't',
]);

const isGoogleHost = (host) => GOOGLE_HOST_PATTERN.test(host);

const isKnownIndianMarketplace = (host) =>
  host.includes('amazon.') ||
  host.includes('flipkart.') ||
  host.includes('myntra.') ||
  host.includes('ajio.');

const matchesVerifiedMarketplacePdp = (host, path, parsed) => {
  if (
    host.includes('amazon.') &&
    (/\/dp\/[a-z0-9]{8,}/i.test(path) || /\/gp\/product\/[a-z0-9]{8,}/i.test(path))
  ) {
    return true;
  }
  if (host.includes('flipkart.') && (path.includes('/p/') || parsed.searchParams.has('pid'))) {
    return true;
  }
  if (host.includes('myntra.') && /\/\d+\/buy/i.test(path)) {
    return true;
  }
  if (host.includes('ajio.') && path.includes('/p/')) {
    return true;
  }
  return false;
};

/**
 * Strictly validates an external product/search URL and classifies it:
 * - 'direct_product': valid HTTPS merchant product-detail page (PDP)
 * - 'search_link': valid HTTPS search/category/comparison-listing URL (never a homepage)
 * - 'invalid': missing, non-HTTPS, embedded-credential, malformed, or generic homepage
 */
export const validateAndClassifyShoppingUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  const segments = path.split('/').filter(Boolean);
  const full = parsed.toString();

  const hasSearchQueryParam = SEARCH_QUERY_PARAMS.some((param) =>
    parsed.searchParams.has(param)
  );

  // Reject generic homepages (including tracking-only query strings without search params)
  if (segments.length === 0 && !hasSearchQueryParam) {
    return { valid: false, urlType: 'invalid', normalizedUrl: null };
  }

  // Never classify Google domains or Google Shopping product/listing URLs as direct merchant PDPs
  if (isGoogleHost(host)) {
    if (
      segments.length === 0 &&
      !hasSearchQueryParam &&
      !parsed.searchParams.has('ibp')
    ) {
      return { valid: false, urlType: 'invalid', normalizedUrl: null };
    }
    return { valid: true, urlType: 'search_link', normalizedUrl: full };
  }

  // Verified merchant product detail pages (checked before search fallback where PIDs exist)
  if (matchesVerifiedMarketplacePdp(host, path, parsed)) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }

  // Known search-result or marketplace browse URLs
  const firstSegment = segments[0] || '';
  if (
    hasSearchQueryParam ||
    SEARCH_PATH_SEGMENTS.has(firstSegment) ||
    segments.some((seg) => SEARCH_PATH_SEGMENTS.has(seg) && seg !== 's')
  ) {
    return { valid: true, urlType: 'search_link', normalizedUrl: full };
  }

  // If on a known Indian marketplace but not a verified PDP pattern, keep conservative as search/listing link
  if (isKnownIndianMarketplace(host)) {
    return { valid: true, urlType: 'search_link', normalizedUrl: full };
  }

  // Other HTTPS retail stores: require clear product route indicators rather than any 2 segments
  if (segments.some((seg) => NON_PRODUCT_PATHS.has(seg))) {
    return { valid: true, urlType: 'search_link', normalizedUrl: full };
  }

  const hasExplicitProductRoute = segments.some(
    (seg, idx) => PRODUCT_ROUTE_SEGMENTS.has(seg) && idx < segments.length - 1
  );
  const lastSegment = segments[segments.length - 1] || '';
  const hasSkuOrExtension =
    /\.(html?|aspx)$/i.test(lastSegment) ||
    /(?:^|[-_])[a-z]*\d{3,}[a-z0-9]*$/i.test(lastSegment) ||
    /^p-mp/i.test(lastSegment);

  if (hasExplicitProductRoute || (segments.length >= 2 && hasSkuOrExtension)) {
    return { valid: true, urlType: 'direct_product', normalizedUrl: full };
  }

  return { valid: true, urlType: 'search_link', normalizedUrl: full };
};

const WEATHER_UTILITY_ITEM_PATTERN =
  /\b(?:umbrella|sunglass|sunglasses|shades|beanie|muffler|scarf|glove|gloves|mitten|socks?|sock|rain\s*jacket|raincoat|thermal|base\s*layer|sun\s*cap|cap)\b/i;

export const buildRetailerSearchQuery = ({
  slot,
  label,
  occasion,
}) => {
  const baseLabel = (label || slot || 'clothing').trim();
  const isWeatherUtility = WEATHER_UTILITY_ITEM_PATTERN.test(baseLabel);
  const occasionHint =
    !isWeatherUtility &&
    occasion &&
    !baseLabel.toLowerCase().includes(occasion.toLowerCase()) &&
    !['Other', 'Casual'].includes(occasion)
      ? `${occasion} `
      : '';
  return `${occasionHint}${baseLabel}`.replace(/\s+/g, ' ').trim();
};

const QUERY_STOPWORDS = new Set([
  'suitable',
  'appropriate',
  'versatile',
  'clean',
  'breathable',
  'structured',
  'stylish',
  'classic',
  'minimalist',
  'matching',
  'everyday',
  'needed',
  'recommended',
  'requested',
  'explicitly',
  'missing',
  'outfit',
  'attire',
  'wear',
  'look',
  'looks',
  'piece',
  'item',
  'items',
  'your',
  'wardrobe',
]);

const BROADER_SLOT_FALLBACK_QUERIES = {
  top: 'shirt',
  bottom: 'trousers',
  outerwear: 'jacket',
  shoes: 'shoes',
  traditional: 'ethnic wear',
  accessory: 'analog watch',
  belt: 'leather belt',
  bracelet: 'mens bracelet',
  'pocket-square': 'pocket square',
  fragrance: 'eau de parfum',
};

const SLOT_PRIMARY_NOUN = {
  top: 'shirt',
  bottom: 'trousers',
  outerwear: 'jacket',
  shoes: 'shoes',
  traditional: 'kurta',
  accessory: 'watch',
  belt: 'belt',
  bracelet: 'bracelet',
  'pocket-square': 'pocket square',
  fragrance: 'perfume',
};

const ACCESSORY_SEARCH_NOUNS = [
  { keywords: ['pocket square'], noun: 'pocket square' },
  { keywords: ['necktie', 'tie'], noun: 'tie' },
  { keywords: ['watch', 'wristwatch'], noun: 'watch' },
  { keywords: ['warm socks', 'wool socks', 'thermal socks'], noun: 'wool socks' },
  { keywords: ['socks', 'sock'], noun: 'socks' },
  { keywords: ['umbrella'], noun: 'umbrella' },
  { keywords: ['gloves', 'glove', 'mitten'], noun: 'winter gloves' },
  { keywords: ['muffler', 'scarf'], noun: 'muffler' },
  { keywords: ['beanie'], noun: 'beanie' },
  { keywords: ['sunglass', 'shades', 'eyewear'], noun: 'sunglasses' },
  { keywords: ['sun cap', 'baseball cap', 'cap', 'sun hat', 'hat', 'visor'], noun: 'cap' },
  { keywords: ['belt'], noun: 'belt' },
  { keywords: ['bag', 'briefcase', 'tote', 'backpack'], noun: 'bag' },
];

const cleanCatalogTokens = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/\bfootwear\b/g, 'shoes')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((tok) => tok && !QUERY_STOPWORDS.has(tok));

const deduplicateOrderedWords = (words) => {
  const seen = new Set();
  const result = [];
  for (const word of words) {
    if (!word || seen.has(word)) continue;
    seen.add(word);
    result.push(word);
  }
  return result;
};

const segmentHasSlotNoun = (tokens, slot) => {
  const slotTerms = new Set(SLOT_KEYWORDS_FOR_RELEVANCE[slot] || []);
  return tokens.some((tok) => slotTerms.has(tok));
};

/**
 * Builds concise, e-commerce-friendly catalog search keywords without altering
 * human-readable missing.label strings or inventing unsupported attributes (gender, brand).
 */
export const buildNormalizedCatalogSearchQuery = ({
  slot = null,
  label = '',
  occasion = '',
} = {}) => {
  const safeSlot = String(slot || '').trim().toLowerCase();
  const safeOccasion = String(occasion || '').trim();
  const rawLabel = String(label || '').trim();

  if (safeSlot === 'traditional' && /\b(?:traditional|festive|ethnic)\b/i.test(rawLabel) && !/\b(?:kurta|sherwani|saree|lehenga|dhoti)\b/i.test(rawLabel)) {
    const tradTokens = cleanCatalogTokens(rawLabel.replace(/[\/,&]+/g, ' ')).filter(
      (t) => t !== 'ethnic'
    );
    if (safeOccasion && safeOccasion.toLowerCase() === 'wedding' && !tradTokens.includes('festive') && !tradTokens.includes('wedding')) {
      tradTokens.unshift('festive');
    }
    return deduplicateOrderedWords([...tradTokens, 'ethnic', 'wear']).join(' ');
  }

  const rawSegments = rawLabel
    .split(/\s*(?:,|\/|&|\bor\b|\band\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  let chosenTokens = [];
  if (rawSegments.length > 0) {
    const nounSegment = rawSegments.find((seg) => segmentHasSlotNoun(cleanCatalogTokens(seg), safeSlot));
    const firstTokens = cleanCatalogTokens(rawSegments[0]);
    if (nounSegment && nounSegment === rawSegments[0]) {
      chosenTokens = firstTokens;
    } else if (nounSegment && firstTokens.length <= 2) {
      // Preserve qualifier from leading token (e.g., "Festive / Dress Footwear" -> "festive shoes")
      const nounTokens = cleanCatalogTokens(nounSegment);
      const slotNoun = nounTokens[nounTokens.length - 1] || SLOT_PRIMARY_NOUN[safeSlot] || '';
      chosenTokens = [...firstTokens, ...(slotNoun ? [slotNoun] : [])];
    } else if (nounSegment) {
      chosenTokens = cleanCatalogTokens(nounSegment);
    } else {
      chosenTokens = firstTokens;
    }
  }

  // Replace generic word "outerwear" with concrete search term without changing outerwear context
  chosenTokens = chosenTokens.map((tok) => {
    if (tok !== 'outerwear') return tok;
    const occLower = safeOccasion.toLowerCase();
    return ['formal', 'interview', 'office', 'wedding'].includes(occLower) ? 'blazer' : 'jacket';
  });

  // Drop empty lifestyle keyword "interview" verbatim; ensure formal/professional tone remains
  chosenTokens = chosenTokens.filter((t) => t !== 'interview' && t !== 'college');

  if (chosenTokens.length === 0 && safeSlot && SLOT_PRIMARY_NOUN[safeSlot]) {
    chosenTokens = [SLOT_PRIMARY_NOUN[safeSlot]];
  }

  // Append slot noun if qualifiers alone remain (e.g. "Formal" without noun)
  if (safeSlot && SLOT_KEYWORDS_FOR_RELEVANCE[safeSlot] && !segmentHasSlotNoun(chosenTokens, safeSlot)) {
    const defaultNoun = SLOT_PRIMARY_NOUN[safeSlot];
    if (defaultNoun) {
      chosenTokens.push(...defaultNoun.split(' '));
    }
  }

  // Include occasion modifier ONLY when it helps search specificity and is not a weather/utility item
  const occLower = safeOccasion.toLowerCase();
  const joinedLower = chosenTokens.join(' ');
  const isWeatherUtility = WEATHER_UTILITY_ITEM_PATTERN.test(rawLabel) || WEATHER_UTILITY_ITEM_PATTERN.test(joinedLower);
  let occasionPrefix = '';
  if (!isWeatherUtility) {
    if (occLower === 'gym' && !/\b(?:gym|athletic|training|running|workout|sport)\b/i.test(joinedLower)) {
      occasionPrefix = 'gym';
    } else if (occLower === 'formal' && !/\b(?:formal|dress|tailored|professional|suit)\b/i.test(joinedLower)) {
      occasionPrefix = 'formal';
    } else if (occLower === 'interview' && !/\b(?:formal|dress|tailored|professional)\b/i.test(joinedLower)) {
      occasionPrefix = 'formal';
    } else if (occLower === 'office' && !/\b(?:office|formal|professional|tailored|dress|collared)\b/i.test(joinedLower)) {
      occasionPrefix = 'formal';
    } else if (occLower === 'wedding' && !/\b(?:wedding|festive|traditional|ethnic|formal|dress|tailored)\b/i.test(joinedLower)) {
      occasionPrefix = 'festive';
    } else if (occLower === 'party' && safeSlot !== 'accessory' && !/\b(?:party|festive|sequin)\b/i.test(joinedLower)) {
      occasionPrefix = 'party';
    }
  }

  const finalWords = deduplicateOrderedWords(
    occasionPrefix ? [occasionPrefix, ...chosenTokens] : chosenTokens
  );

  return finalWords.join(' ').trim() || BROADER_SLOT_FALLBACK_QUERIES[safeSlot] || 'clothing';
};

/**
 * Builds a single broader slot-level query for controlled fallback retry
 * after SerpApi returns a recognized zero-results error on the primary query.
 */
export const buildBroaderFallbackSearchQuery = ({
  slot = null,
  label = '',
} = {}) => {
  const safeSlot = String(slot || '').trim().toLowerCase();
  const lowerLabel = String(label || '').toLowerCase();

  if (safeSlot === 'top') {
    if (/\b(?:thermal|base\s*layer|inner\s*layer|innerwear)\b/i.test(lowerLabel)) {
      return 'thermal innerwear';
    }
    if (/\bsweater\b/i.test(lowerLabel)) return 'sweater';
    if (/\bhoodie\b/i.test(lowerLabel)) return 'hoodie';
    if (/\bsweatshirt\b/i.test(lowerLabel)) return 'sweatshirt';
    if (/\b(?:t-?shirt|tee)\b/i.test(lowerLabel) && !/\bshirt\b(?!.*\b(?:t-?shirt|tee)\b)/i.test(lowerLabel)) {
      return 't-shirt';
    }
    if (/\bpolo\b/i.test(lowerLabel) && !/\bshirt\b/i.test(lowerLabel)) {
      return 'polo shirt';
    }
    return 'shirt';
  }

  if (safeSlot === 'bottom') {
    if (/^\s*jeans\b/i.test(lowerLabel)) return 'jeans';
    if (/\b(?:trackpants?|joggers?)\b/i.test(lowerLabel)) return 'trackpants';
    if (/\bshorts?\b/i.test(lowerLabel) && !/\b(?:trouser|pant|jean|jogger)\b/i.test(lowerLabel)) {
      return 'shorts';
    }
    return 'trousers';
  }

  if (safeSlot === 'outerwear') {
    if (/\b(?:rain\s*jacket|raincoat|waterproof)\b/i.test(lowerLabel)) return 'rain jacket';
    if (/\bwindbreaker\b/i.test(lowerLabel)) return 'windbreaker';
    if (/\bblazer\b/i.test(lowerLabel)) return 'blazer';
    if (/\bcoat\b/i.test(lowerLabel) && !/\bjacket\b/i.test(lowerLabel)) return 'coat';
    return 'jacket';
  }

  if (safeSlot === 'shoes') {
    if (/\b(?:waterproof|rain)\b/i.test(lowerLabel)) return 'waterproof shoes';
    if (/\b(?:sneakers?|trainers?)\b/i.test(lowerLabel)) return 'sneakers';
    if (/\bloafers?\b/i.test(lowerLabel)) return 'loafers';
    return 'shoes';
  }

  if (safeSlot === 'accessory') {
    for (const entry of ACCESSORY_SEARCH_NOUNS) {
      if (entry.keywords.some((kw) => lowerLabel.includes(kw))) {
        return entry.noun;
      }
    }
    const labelTokens = cleanCatalogTokens(lowerLabel).slice(0, 2);
    if (labelTokens.length > 0 && !/^accessor(?:y|ies)$/.test(lowerLabel.trim())) {
      return labelTokens.join(' ');
    }
    return 'leather belt';
  }

  if (safeSlot === 'traditional') {
    return 'ethnic wear';
  }

  return BROADER_SLOT_FALLBACK_QUERIES[safeSlot] || 'clothing';
};

/**
 * Generates transparent shopping SEARCH links (explicitly labeled as search links,
 * NEVER disguised as direct product pages or carrying fake prices/ratings).
 */
export const buildRetailerSearchLinks = ({
  slot,
  label,
  occasion,
  pairedColors = [],
  effectiveBudget = null,
}) => {
  const queryText = buildRetailerSearchQuery({
    slot,
    label,
    occasion,
    pairedColors,
  });
  const encodedQuery = encodeURIComponent(queryText);

  const priceMaxParam =
    effectiveBudget?.maxInr && effectiveBudget.maxInr > 0
      ? Math.round(effectiveBudget.maxInr)
      : null;

  return [
    {
      retailer: 'Amazon India',
      label: `Search on Amazon India`,
      query: queryText,
      url: `https://www.amazon.in/s?k=${encodedQuery}${priceMaxParam ? `&high-price=${priceMaxParam}` : ''}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Flipkart',
      label: `Search on Flipkart`,
      query: queryText,
      url: `https://www.flipkart.com/search?q=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Myntra',
      label: `Search on Myntra`,
      query: queryText,
      url: `https://www.myntra.com/${encodeURIComponent(queryText.toLowerCase().replace(/\s+/g, '-'))}?rawQuery=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Ajio',
      label: `Search on Ajio`,
      query: queryText,
      url: `https://www.ajio.com/search/?text=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
  ];
};

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const containsTerm = (text, term) => {
  if (!text || !term) return false;
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}(?:$|[^a-z0-9])`, 'i').test(text);
};

const SPECIFIC_ITEM_FAMILY_RULES = [
  {
    triggers: ['socks', 'sock'],
    requiredTerms: ['sock', 'socks'],
  },
  {
    triggers: ['umbrella'],
    requiredTerms: ['umbrella', 'umbrellas', 'parasol'],
  },
  {
    triggers: ['gloves', 'glove', 'mitten'],
    requiredTerms: ['glove', 'gloves', 'mitten', 'mittens'],
  },
  {
    triggers: ['beanie'],
    requiredTerms: ['beanie', 'beanies', 'knit cap', 'wool cap', 'winter cap'],
  },
  {
    triggers: ['muffler', 'scarf'],
    requiredTerms: ['muffler', 'mufflers', 'scarf', 'scarves', 'stole'],
  },
  {
    triggers: ['sunglasses', 'sunglass', 'shades'],
    requiredTerms: ['sunglass', 'sunglasses', 'shades', 'eyewear', 'aviator', 'wayfarer'],
  },
  {
    triggers: ['sun cap', 'baseball cap', 'cap', 'sun hat', 'visor'],
    requiredTerms: ['cap', 'caps', 'hat', 'hats', 'visor'],
  },
  {
    triggers: ['rain jacket', 'raincoat', 'waterproof'],
    requiredTerms: ['rain', 'raincoat', 'rainwear', 'waterproof', 'windbreaker', 'poncho'],
  },
  {
    triggers: ['thermal', 'innerwear', 'base layer', 'inner layer'],
    requiredTerms: ['thermal', 'thermals', 'inner', 'innerwear', 'base layer', 'warmer'],
  },
  {
    triggers: ['tie', 'necktie', 'bowtie'],
    requiredTerms: ['tie', 'ties', 'necktie', 'neckties', 'bowtie'],
  },
  {
    triggers: ['watch', 'wristwatch'],
    requiredTerms: ['watch', 'watches', 'wristwatch', 'smartwatch'],
  },
  {
    triggers: ['belt'],
    requiredTerms: ['belt', 'belts'],
  },
  {
    triggers: ['bracelet', 'bangle', 'wristband'],
    requiredTerms: ['bracelet', 'bracelets', 'bangle', 'wristband', 'cuff'],
  },
  {
    triggers: ['pocket square', 'handkerchief'],
    requiredTerms: ['pocket square', 'pocket squares', 'handkerchief'],
  },
  {
    triggers: ['cufflink', 'cufflinks'],
    requiredTerms: ['cufflink', 'cufflinks'],
  },
  {
    triggers: ['fragrance', 'perfume', 'cologne', 'parfum', 'scent', 'woody', 'citrus', 'aquatic', 'floral', 'spicy', 'amber', 'fresh'],
    requiredTerms: ['perfume', 'perfumes', 'cologne', 'fragrance', 'fragrances', 'eau de parfum', 'eau de toilette', 'edp', 'edt', 'attar', 'mist'],
  },
  {
    triggers: ['sweater', 'pullover'],
    requiredTerms: ['sweater', 'sweaters', 'pullover', 'cardigan', 'knitwear'],
  },
  {
    triggers: ['hoodie', 'sweatshirt'],
    requiredTerms: ['hoodie', 'hoodies', 'sweatshirt', 'sweatshirts'],
  },
];

export const computeProductCategoryRelevance = (
  product,
  { slot = null, label = '' } = {}
) => {
  const titleText = String(product?.title || product?.name || '').toLowerCase();
  const categoryText = String(product?.category || '').toLowerCase();
  const haystack = `${titleText} ${categoryText}`.trim();
  if (!haystack) return 0;

  // Reject explicitly incompatible declared product categories
  const incompatibleCats = INCOMPATIBLE_CATEGORY_KEYWORDS_BY_SLOT[slot] || [];
  if (
    categoryText &&
    incompatibleCats.some((badCat) => containsTerm(categoryText, badCat))
  ) {
    return 0;
  }

  // Reject accessory/care items masquerading inside title ("Socks for Formal Shoes", "Shoe Polish")
  const negativeTerms = SLOT_NEGATIVE_KEYWORDS[slot] || [];
  const labelLower = String(label || '').toLowerCase();
  if (
    negativeTerms.some(
      (neg) => !containsTerm(labelLower, neg) && containsTerm(haystack, neg)
    )
  ) {
    return 0;
  }

  // Hard invariant: never substitute sock products for any non-sock request (even unlisted accessories)
  if (
    !containsTerm(labelLower, 'sock') &&
    !containsTerm(labelLower, 'socks') &&
    (containsTerm(haystack, 'sock') || containsTerm(haystack, 'socks'))
  ) {
    return 0;
  }

  // Enforce exact item-family lock when label names a specific item (e.g. Socks never accepts Belts)
  const matchedFamilies = SPECIFIC_ITEM_FAMILY_RULES.filter((rule) =>
    rule.triggers.some((trig) => containsTerm(labelLower, trig) || labelLower.includes(trig))
  );
  if (matchedFamilies.length > 0) {
    const requiredSet = new Set(matchedFamilies.flatMap((rule) => rule.requiredTerms));
    let exactHits = 0;
    for (const reqTerm of requiredSet) {
      if (containsTerm(haystack, reqTerm)) {
        exactHits += 1;
      }
    }
    if (exactHits === 0) {
      return 0;
    }
  }

  const targetTerms = new Set(SLOT_KEYWORDS_FOR_RELEVANCE[slot] || []);
  for (const token of labelLower.split(/[^a-z0-9]+/)) {
    if (token.length >= 3 && !RELEVANCE_STOPWORDS.has(token)) {
      targetTerms.add(token);
    }
  }

  let hits = 0;
  for (const term of targetTerms) {
    if (containsTerm(haystack, term)) hits += 1;
  }
  return hits;
};

const FOREIGN_CURRENCY_PATTERN =
  /(\$|€|£|¥|₩|₽|฿|\b(?:USD|EUR|GBP|CAD|AUD|NZD|SGD|AED|SAR|JPY|CNY|RMB|CHF|HKD|MYR|THB|US\$|CA\$|AU\$|S\$)\b)/i;
const INR_CURRENCY_ALLOWLIST = new Set(['INR', '₹', 'RS', 'RS.']);

const parseFormattedInrString = (rawStr) => {
  if (typeof rawStr !== 'string') return null;
  const trimmed = rawStr.trim();
  if (!trimmed || FOREIGN_CURRENCY_PATTERN.test(trimmed)) return null;

  // Reject ambiguous price ranges such as "₹1,000 - ₹2,500"
  if (/[-–~]/.test(trimmed)) return null;

  const inrMarkerPattern = /(?:₹|\bINR\b|\bRs\.?(?=\s|\d|$))/gi;
  const hasInrMarker = inrMarkerPattern.test(trimmed);
  if (!hasInrMarker) return null;

  const stripped = trimmed
    .replace(inrMarkerPattern, '')
    .replace(/\s+/g, '')
    .trim();

  if (!/^\d{1,3}(?:,?\d{2,3})*(?:\.\d{1,2})?$/.test(stripped) && !/^\d+(?:\.\d{1,2})?$/.test(stripped)) {
    return null;
  }

  const parsed = Number(stripped.replace(/,/g, ''));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  const rounded = Math.round(parsed);
  return rounded > 0 ? rounded : null;
};

export const extractValidatedInrPrice = (raw) => {
  if (!raw || typeof raw !== 'object') return null;

  if (typeof raw.currency === 'string' && raw.currency.trim() !== '') {
    const normalizedCurrency = raw.currency.trim().toUpperCase();
    if (!INR_CURRENCY_ALLOWLIST.has(normalizedCurrency)) {
      return null;
    }
  }

  const stringCandidates = [raw.priceFormatted, raw.formattedPrice, raw.price].filter(
    (v) => typeof v === 'string' && v.trim().length > 0
  );
  for (const strCandidate of stringCandidates) {
    if (FOREIGN_CURRENCY_PATTERN.test(strCandidate)) {
      return null;
    }
  }

  const numericCandidates = [raw.priceInr, raw.extracted_price, raw.price];
  for (const num of numericCandidates) {
    if (typeof num === 'number') {
      if (!Number.isFinite(num) || num <= 0) {
        return null;
      }
      const rounded = Math.round(num);
      return rounded > 0 ? rounded : null;
    }
  }

  for (const strCandidate of stringCandidates) {
    const parsedFromString = parseFormattedInrString(strCandidate);
    if (parsedFromString !== null) {
      return parsedFromString;
    }
  }

  return null;
};

const normalizeCatalogProductRecord = (
  raw,
  { slot, label, effectiveBudget }
) => {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || raw.name || '').trim();
  if (!title) return null;

  const urlCheck = validateAndClassifyShoppingUrl(raw.productUrl || raw.url);
  if (!urlCheck.valid) {
    return null;
  }

  const relevance = computeProductCategoryRelevance(raw, { slot, label });
  if (relevance === 0 && slot && SLOT_KEYWORDS_FOR_RELEVANCE[slot]) {
    return null;
  }

  const validPrice = extractValidatedInrPrice(raw);

  const formattedPrice = formatInrPrice(validPrice);
  const priceAvailable = validPrice !== null;

  const maxInr = effectiveBudget?.maxInr ?? null;
  const minInr = effectiveBudget?.minInr ?? null;

  let budgetMatch = 'within_budget';
  let exceedsBudgetByInr = 0;
  if (!priceAvailable) {
    budgetMatch = 'price_unavailable';
  } else if (maxInr !== null && validPrice > maxInr) {
    budgetMatch = 'above_budget';
    exceedsBudgetByInr = validPrice - maxInr;
  } else if (minInr !== null && validPrice < minInr) {
    budgetMatch = 'below_preferred_tier';
  }

  const retailerName = String(raw.retailer || raw.platform || 'Verified Store').trim();
  const validRating =
    typeof raw.rating === 'number' &&
    Number.isFinite(raw.rating) &&
    raw.rating > 0 &&
    raw.rating <= 5
      ? Number(raw.rating.toFixed(1))
      : null;

  const validImage =
    typeof raw.imageUrl === 'string' && raw.imageUrl.trim().startsWith('https://')
      ? raw.imageUrl.trim()
      : null;

  const validReviews =
    typeof raw.reviews === 'number' && Number.isFinite(raw.reviews) && raw.reviews >= 0
      ? Math.round(raw.reviews)
      : null;

  return {
    id: raw.id ? String(raw.id) : urlCheck.normalizedUrl,
    title,
    brand: raw.brand ? String(raw.brand).trim() : null,
    category: raw.category ? String(raw.category).trim() : label || slot,
    priceInr: validPrice,
    formattedPrice: formattedPrice || 'Price unavailable',
    priceAvailable,
    currency: 'INR',
    rating: validRating,
    ...(validReviews !== null ? { reviews: validReviews } : {}),
    imageUrl: validImage,
    retailer: retailerName,
    productUrl: urlCheck.normalizedUrl,
    urlType: urlCheck.urlType,
    isDirectProductLink: urlCheck.urlType === 'direct_product',
    budgetMatch,
    exceedsBudgetByInr,
    relevanceScore: relevance,
    retailerPriority: RETAILER_PRIORITY_MAP.get(retailerName.toLowerCase()) || 1,
  };
};

const sortCatalogProducts = (items) =>
  [...items].sort((a, b) => {
    if (a.isDirectProductLink !== b.isDirectProductLink) {
      return a.isDirectProductLink ? -1 : 1;
    }
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    if (b.retailerPriority !== a.retailerPriority) {
      return b.retailerPriority - a.retailerPriority;
    }
    return (a.priceInr ?? Number.MAX_SAFE_INTEGER) - (b.priceInr ?? Number.MAX_SAFE_INTEGER);
  });

/**
 * Fetches verified catalog products when an approved provider adapter/config exists.
 * Never fabricates demo products, URLs, prices, or ratings.
 */
export const fetchApprovedCatalogProducts = async ({
  slot,
  label = '',
  searchQuery = null,
  occasion,
  pairedColors = [],
  budgetPreference = '2000-5000',
  overallBudgetInr = null,
  categoryBudgetsInr = null,
  excludeTitles = [],
  avoidTerms = [],
  catalogFetcher = null,
}) => {
  const effectiveBudget = resolveEffectiveBudget({
    budgetPreference,
    overallBudgetInr,
    categoryBudgetsInr,
    slot,
  });

  const searchLinks = buildRetailerSearchLinks({
    slot,
    label,
    occasion,
    pairedColors,
    effectiveBudget,
  });

  if (typeof catalogFetcher !== 'function') {
    return {
      integrationStatus: 'not_configured',
      provider: null,
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus: 'provider_not_configured',
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      note: 'Live shopping catalog integration is not connected yet. Review the buying guidance or open a verified retailer search link below.',
    };
  }

  try {
    const cleanExplicitQuery =
      typeof searchQuery === 'string' &&
      searchQuery.trim().length > 0 &&
      computeProductCategoryRelevance(
        { title: searchQuery.trim() },
        { slot, label }
      ) > 0
        ? searchQuery.trim()
        : null;
    const primaryQuery =
      cleanExplicitQuery ||
      buildNormalizedCatalogSearchQuery({
        slot,
        label,
        occasion,
      });
    const fallbackQuery = buildBroaderFallbackSearchQuery({
      slot,
      label,
      occasion,
    });

    const providerResponse = await catalogFetcher({
      slot,
      label,
      occasion,
      query: primaryQuery,
      fallbackQuery,
      effectiveBudget,
    });

    if (providerResponse?.integrationStatus === 'not_configured') {
      return {
        integrationStatus: 'not_configured',
        provider: null,
        slot,
        occasion,
        budgetTier: effectiveBudget.label,
        effectiveBudget,
        budgetStatus: 'provider_not_configured',
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks,
        note:
          providerResponse.note ||
          'Live shopping catalog integration is not connected yet. Review the buying guidance or open a verified retailer search link below.',
      };
    }

    if (providerResponse?.integrationStatus === 'unavailable') {
      return {
        integrationStatus: 'unavailable',
        provider: null,
        ...(providerResponse.errorCode ? { errorCode: providerResponse.errorCode } : {}),
        slot,
        occasion,
        budgetTier: effectiveBudget.label,
        effectiveBudget,
        budgetStatus: 'provider_unavailable',
        products: [],
        aboveBudgetAlternatives: [],
        searchLinks,
        note:
          providerResponse.note ||
          'Shopping catalog provider is temporarily unavailable. Use the buying guidance or retailer search links below.',
      };
    }

    const rawList = Array.isArray(providerResponse?.products)
      ? providerResponse.products
      : [];
    const normalizedExcludeTitles = (excludeTitles || [])
      .map((t) => String(t || '').trim().toLowerCase())
      .filter((t) => t.length >= 3);
    const normalizedAvoidTerms = (avoidTerms || [])
      .map((t) => String(t || '').trim().toLowerCase())
      .filter((t) => t.length >= 3);

    const normalized = rawList
      .map((raw) =>
        normalizeCatalogProductRecord(raw, { slot, label, effectiveBudget })
      )
      .filter(Boolean)
      .filter((item) => {
        if (typeof item.relevanceScore === 'number' && item.relevanceScore <= 0) {
          return false;
        }
        const titleLower = String(item.title || '').toLowerCase();
        if (
          normalizedExcludeTitles.some(
            (ownedTitle) =>
              titleLower.includes(ownedTitle) || ownedTitle.includes(titleLower)
          )
        ) {
          return false;
        }
        if (
          normalizedAvoidTerms.some((term) => containsTerm(titleLower, term))
        ) {
          return false;
        }
        return true;
      });

    const withinBudget = sortCatalogProducts(
      normalized.filter(
        (p) => p.priceAvailable && p.budgetMatch === 'within_budget'
      )
    );
    const aboveBudget = sortCatalogProducts(
      normalized.filter(
        (p) =>
          p.priceAvailable &&
          (p.budgetMatch === 'above_budget' || p.budgetMatch === 'below_preferred_tier')
      )
    ).slice(0, 3);
    const unpricedProducts = sortCatalogProducts(
      normalized.filter((p) => !p.priceAvailable)
    ).slice(0, 2);

    const cacheMeta =
      typeof providerResponse?.cacheHit === 'boolean'
        ? { cacheHit: providerResponse.cacheHit }
        : {};

    if (withinBudget.length > 0) {
      return {
        integrationStatus: 'configured',
        provider: providerResponse?.provider || 'approved-catalog',
        ...cacheMeta,
        slot,
        occasion,
        budgetTier: effectiveBudget.label,
        effectiveBudget,
        budgetStatus: 'within_budget_available',
        products: withinBudget.slice(0, 4),
        aboveBudgetAlternatives: [],
        unavailableProducts: unpricedProducts,
        searchLinks,
        note: `Showing verified products within ${effectiveBudget.label}.`,
      };
    }

    return {
      integrationStatus: 'configured',
      provider: providerResponse?.provider || 'approved-catalog',
      ...cacheMeta,
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus:
        aboveBudget.length > 0
          ? 'no_within_budget_matches'
          : 'no_matching_products',
      products: [],
      aboveBudgetAlternatives: aboveBudget,
      unavailableProducts: unpricedProducts,
      searchLinks,
      note:
        aboveBudget.length > 0
          ? `No verified products found within ${effectiveBudget.label}. Showing closest options above budget with actual prices.`
          : 'No verified matching products were returned for this item right now. Try a retailer search link below.',
    };
  } catch {
    return {
      integrationStatus: 'unavailable',
      provider: null,
      slot,
      occasion,
      budgetTier: effectiveBudget.label,
      effectiveBudget,
      budgetStatus: 'provider_unavailable',
      products: [],
      aboveBudgetAlternatives: [],
      searchLinks,
      note: 'Shopping catalog provider is temporarily unavailable. Use the buying guidance or retailer search links below.',
    };
  }
};

export const getBuyingGuidanceForSlot = (
  slot,
  occasion = 'Casual',
  label = ''
) => {
  const cleanLabel = String(label || slot || 'clothing item').trim().toLowerCase();
  if (cleanLabel.includes('umbrella')) {
    return 'Look for a compact, wind-resistant folding umbrella easy to carry daily.';
  }
  if (cleanLabel.includes('rain jacket') || cleanLabel.includes('raincoat')) {
    return 'Choose a lightweight waterproof, hooded shell with sealed seams for wet commutes.';
  }
  if (cleanLabel.includes('thermal')) {
    return 'A breathable cotton-blend or merino thermal inner top adds warmth without bulk.';
  }
  if (cleanLabel.includes('beanie') || cleanLabel.includes('muffler')) {
    return 'Knit wool or soft fleece headwear/neckwear traps heat effectively in windy chill.';
  }
  if (cleanLabel.includes('glove')) {
    return 'Windproof knit or fleece-lined gloves keep hands comfortable outdoors.';
  }
  if (cleanLabel.includes('sunglass')) {
    return 'Pick UV400 polarized lenses for strong glare and daytime sun protection.';
  }
  if (cleanLabel.includes('cap') || cleanLabel.includes('hat')) {
    return 'A breathable cotton cap shields against direct midday sun.';
  }
  if (cleanLabel.includes('sock')) {
    return cleanLabel.includes('warm') || cleanLabel.includes('wool')
      ? 'Cushioned merino or thermal wool socks pair cleanly with closed winter shoes.'
      : 'Breathable cotton ankle or crew socks prevent moisture build-up inside shoes.';
  }

  const slotGuidance = BUYING_GUIDANCE_BY_SLOT[slot] || {};
  return (
    slotGuidance[occasion] ||
    slotGuidance.default ||
    `Consider adding a versatile ${cleanLabel} suited for ${String(occasion).toLowerCase()} wear.`
  );
};

export const resolveMissingItemRequirementType = (item = {}) => {
  if (
    item.requirementType === 'essential' ||
    item.requirementType === 'weather_required' ||
    item.requirementType === 'optional_weather' ||
    item.requirementType === 'styling_improvement'
  ) {
    return item.requirementType;
  }

  const isWeatherGap = Boolean(item.weatherGap);
  const isEssential =
    item.importance === 'essential' || item.priority === 'high';

  if (isWeatherGap) {
    return isEssential ? 'weather_required' : 'optional_weather';
  }
  return isEssential ? 'essential' : 'styling_improvement';
};

export const computeOutfitPurchaseStatus = ({
  missingItems = [],
  weatherGuidance = null,
  weatherVerified = null,
} = {}) => {
  const list = Array.isArray(missingItems) ? missingItems : [];
  let essentialCount = 0;
  let weatherRequiredCount = 0;
  let optionalWeatherCount = 0;
  let stylingImprovementCount = 0;

  const seenMissingKeys = new Set();
  for (const item of list) {
    if (!item || !item.label) continue;
    const normLabel = String(item.label).trim().toLowerCase();
    seenMissingKeys.add(normLabel);
    const reqType = resolveMissingItemRequirementType(item);
    if (reqType === 'weather_required') weatherRequiredCount += 1;
    else if (reqType === 'optional_weather') optionalWeatherCount += 1;
    else if (reqType === 'styling_improvement') stylingImprovementCount += 1;
    else essentialCount += 1;
  }

  // Include any unmerged weather gaps so dropped items can never produce a false "covered" state
  for (const wgEss of weatherGuidance?.missingEssentials || []) {
    const lbl = String(wgEss?.label || '').trim().toLowerCase();
    if (lbl && !seenMissingKeys.has(lbl)) {
      seenMissingKeys.add(lbl);
      weatherRequiredCount += 1;
    }
  }
  for (const wgOpt of weatherGuidance?.missingOptional || []) {
    const lbl = String(wgOpt?.label || '').trim().toLowerCase();
    if (lbl && !seenMissingKeys.has(lbl)) {
      seenMissingKeys.add(lbl);
      optionalWeatherCount += 1;
    }
  }

  const requiredMissingCount = essentialCount + weatherRequiredCount;
  const isWeatherVerified =
    weatherVerified !== null ? Boolean(weatherVerified) : Boolean(weatherGuidance);

  let status = 'covered';
  let headline = 'NO ADDITIONAL PURCHASE NEEDED';
  let message =
    'Your wardrobe already covers the pieces needed for this outfit and current conditions.';

  if (requiredMissingCount > 0) {
    status = 'required_missing';
    headline = 'REQUIRED ITEMS UNAVAILABLE';
    message =
      'One or more required outfit or weather items are not available in your wardrobe.';
  } else if (optionalWeatherCount > 0) {
    status = 'optional_available';
    headline = 'OPTIONAL WEATHER SUGGESTIONS AVAILABLE';
    message =
      'Core pieces are owned, and optional weather-suited additions are unavailable in your wardrobe.';
  } else if (stylingImprovementCount > 0) {
    status = 'styling_optional';
    headline = 'OPTIONAL STYLING ADDITIONS AVAILABLE';
    message =
      'Required pieces are covered, with optional styling additions suggested to elevate the look.';
  } else if (!isWeatherVerified) {
    status = 'unverified';
    headline = 'CORE OUTFIT COVERED — WEATHER UNVERIFIED';
    message =
      'Your wardrobe covers the core outfit garments. Weather-specific accessories could not be verified without active weather conditions.';
  }

  return {
    status,
    hasRequiredMissing: requiredMissingCount > 0,
    hasOptionalWeather: optionalWeatherCount > 0,
    hasStylingAdditions: stylingImprovementCount > 0,
    weatherVerified: isWeatherVerified,
    counts: {
      essential: essentialCount,
      weatherRequired: weatherRequiredCount,
      optionalWeather: optionalWeatherCount,
      stylingImprovement: stylingImprovementCount,
    },
    reason: status,
    headline,
    message,
  };
};

/**
 * Reconciles normalized missingItems against independent weatherGuidance gaps
 * so missing essentials or optional items are never dropped or duplicated,
 * and computes authoritative purchaseStatus without allowing contradictory "covered" claims.
 */
export const resolveAuthoritativeOutfitPurchaseState = ({
  missingItems = [],
  weatherGuidance = null,
  weatherVerified = null,
  occasion = 'Casual',
  pairedColors = [],
} = {}) => {
  const normalizedList = [];
  const indexByKey = new Map();
  const indexByLabel = new Map();

  const registerItem = (rawItem, fallbackWeatherMeta = null) => {
    if (!rawItem || !rawItem.label) return;
    const labelKey = String(rawItem.label).trim().toLowerCase();
    const needKey = rawItem.key ? String(rawItem.key).trim().toLowerCase() : null;
    const mergedItem = {
      ...rawItem,
      weatherGap: Boolean(rawItem.weatherGap ?? fallbackWeatherMeta?.weatherGap),
      importance:
        rawItem.importance ||
        fallbackWeatherMeta?.importance ||
        (rawItem.priority === 'high' ? 'essential' : 'optional'),
    };
    mergedItem.requirementType = resolveMissingItemRequirementType(mergedItem);
    if (!mergedItem.searchQuery) {
      mergedItem.searchQuery = buildNormalizedCatalogSearchQuery({
        slot: mergedItem.slot || 'accessory',
        label: mergedItem.label,
        occasion,
        pairedColors,
      });
    }

    const existingIdx =
      (needKey && indexByKey.has(needKey) ? indexByKey.get(needKey) : undefined) ??
      (indexByLabel.has(labelKey) ? indexByLabel.get(labelKey) : undefined);

    if (existingIdx !== undefined) {
      const existing = normalizedList[existingIdx];
      // Preserve higher severity when item exists in both sources
      const existingReq = resolveMissingItemRequirementType(existing);
      const nextReq = mergedItem.requirementType;
      const rank = {
        essential: 4,
        weather_required: 3,
        optional_weather: 2,
        styling_improvement: 1,
      };
      if ((rank[nextReq] || 0) > (rank[existingReq] || 0)) {
        normalizedList[existingIdx] = {
          ...existing,
          ...mergedItem,
          requirementType: nextReq,
        };
      }
      return;
    }

    const idx = normalizedList.length;
    normalizedList.push(mergedItem);
    indexByLabel.set(labelKey, idx);
    if (needKey) indexByKey.set(needKey, idx);
  };

  for (const item of Array.isArray(missingItems) ? missingItems : []) {
    registerItem(item, null);
  }
  for (const wgEss of weatherGuidance?.missingEssentials || []) {
    registerItem(wgEss, { weatherGap: true, importance: 'essential' });
  }
  for (const wgOpt of weatherGuidance?.missingOptional || []) {
    registerItem(wgOpt, { weatherGap: true, importance: 'optional' });
  }

  const purchaseStatus = computeOutfitPurchaseStatus({
    missingItems: normalizedList,
    weatherGuidance,
    weatherVerified,
  });

  const weatherMissingCount =
    (weatherGuidance?.missingEssentials?.length || 0) +
    (weatherGuidance?.missingOptional?.length || 0);

  return {
    authoritativeMissingItems: normalizedList,
    purchaseStatus,
    normalizedMissingCount: Array.isArray(missingItems) ? missingItems.length : 0,
    weatherMissingCount,
    shouldRenderCta: normalizedList.length > 0,
    suppressionReason:
      normalizedList.length > 0 ? null : purchaseStatus.status,
  };
};

export const enrichMissingItemsWithShoppingGuidance = async (
  missingItems = [],
  {
    occasion = 'Casual',
    budgetPreference = '2000-5000',
    overallBudgetInr = null,
    categoryBudgetsInr = null,
    pairedColors = [],
    catalogFetcher = null,
    autoFetched = false,
  } = {}
) => {
  return Promise.all(
    missingItems.map(async (item) => {
      const buyingTip = getBuyingGuidanceForSlot(
        item.slot,
        occasion,
        item.label
      );
      const weatherGap = Boolean(item.weatherGap);
      const importance =
        item.importance ||
        (item.priority === 'high' ? 'essential' : 'optional');
      const requirementType = resolveMissingItemRequirementType({
        ...item,
        weatherGap,
        importance,
      });
      const searchQuery =
        item.searchQuery ||
        buildNormalizedCatalogSearchQuery({
          slot: item.slot,
          label: item.label,
          occasion,
          pairedColors,
        });

      const catalogResult = await fetchApprovedCatalogProducts({
        slot: item.slot,
        label: item.label,
        occasion,
        pairedColors,
        budgetPreference,
        overallBudgetInr,
        categoryBudgetsInr,
        catalogFetcher,
      });

      return {
        ...item,
        weatherGap,
        importance,
        requirementType,
        searchQuery,
        budgetTier: budgetPreference,
        budgetLabel: catalogResult.budgetTier,
        effectiveBudget: catalogResult.effectiveBudget,
        buyingTip,
        catalogIntegration: autoFetched
          ? { ...catalogResult, autoFetched: true }
          : catalogResult,
      };
    })
  );
};


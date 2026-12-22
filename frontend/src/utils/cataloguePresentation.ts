import type { CatalogueFraming, Garment } from '../types/vybe';

export type CatalogueFramingPresentation = {
  framing: CatalogueFraming;
  label: string;
  contentPosition: 'top' | 'center';
  aspectRatio: number;
};

const UPPER_CATS = new Set(['shirt', 't-shirt', 'tshirt', 'tee', 'top', 'tops', 'blouse', 'polo', 'kurta']);
const LOWER_CATS = new Set(['trousers', 'trouser', 'jeans', 'jean', 'trackpants', 'trackpant', 'jogger', 'joggers', 'pants', 'chinos']);
const SHORTS_CATS = new Set(['shorts', 'short']);
const THREE_QUARTER_CATS = new Set(['hoodie', 'jacket', 'blazer', 'coat', 'sweater', 'sweatshirt', 'cardigan', 'outerwear']);
const FOOTWEAR_CATS = new Set(['shoes', 'shoe', 'footwear', 'sneakers', 'sneaker', 'loafers', 'boots', 'sandals']);

export const resolveFrontendCategoryFraming = (
  category?: string,
  explicitFraming?: CatalogueFraming | null
): CatalogueFramingPresentation => {
  const key = String(category || '').trim().toLowerCase();
  const framing: CatalogueFraming =
    explicitFraming ||
    (UPPER_CATS.has(key)
      ? 'upper_body'
      : LOWER_CATS.has(key)
        ? 'lower_body'
        : SHORTS_CATS.has(key)
          ? 'waist_to_knee'
          : THREE_QUARTER_CATS.has(key)
            ? 'three_quarter'
            : FOOTWEAR_CATS.has(key)
              ? 'footwear'
              : 'full_or_detail');

  switch (framing) {
    case 'upper_body':
      return { framing, label: 'Upper-body framing', contentPosition: 'top', aspectRatio: 3 / 4 };
    case 'lower_body':
      return { framing, label: 'Lower-body framing', contentPosition: 'center', aspectRatio: 3 / 4 };
    case 'waist_to_knee':
      return { framing, label: 'Waist-to-knee framing', contentPosition: 'center', aspectRatio: 3 / 4 };
    case 'three_quarter':
      return { framing, label: 'Three-quarter framing', contentPosition: 'top', aspectRatio: 3 / 4 };
    case 'footwear':
      return { framing, label: 'Footwear framing', contentPosition: 'center', aspectRatio: 4 / 3 };
    default:
      return { framing: 'full_or_detail', label: 'Detail framing', contentPosition: 'center', aspectRatio: 3 / 4 };
  }
};

export const resolveGarmentCatalogueDisplay = (
  garment: Garment,
  preferOriginal = false
) => {
  const originalUri = typeof garment.imageUrl === 'string' ? garment.imageUrl.trim() : '';
  const modelUri =
    typeof garment.catalogueImageUrl === 'string'
      ? garment.catalogueImageUrl.trim()
      : '';
  const status = garment.cataloguePresentationStatus || 'not_generated';
  const hasReadyModelImage = status === 'ready' && modelUri.length > 0;
  const isModelWorn = !preferOriginal && hasReadyModelImage;
  const providerKey = String(garment.catalogueProvider || '').trim().toLowerCase();
  const isCutout =
    isModelWorn &&
    (providerKey === 'removebg-bd' ||
      providerKey.startsWith('rembg-') ||
      providerKey.startsWith('repaired-'));
  const displayUri = isModelWorn ? modelUri : originalUri;
  const framingSpec = resolveFrontendCategoryFraming(
    garment.category,
    garment.catalogueFraming
  );

  return {
    displayUri,
    originalUri,
    modelUri,
    hasReadyModelImage,
    isModelWorn,
    isCutout,
    contentFit: isCutout ? ('contain' as const) : ('cover' as const),
    isPending: status === 'pending',
    isFailed: status === 'failed',
    isUnavailable: status === 'unavailable' || status === 'not_generated',
    framingSpec,
  };
};

const DISPLAY_NAME_WORD_FIXES: Record<string, string> = {
  tshirt: 'T-shirt',
  tshirts: 'T-shirts',
  hoddie: 'Hoodie',
  hoody: 'Hoodie',
  bkack: 'Black',
  trackpant: 'Trackpants',
  trackpants: 'Trackpants',
};

/**
 * Produces one clean, human-readable garment display name without duplicating
 * category and color metadata. Never mutates stored database records.
 */
export const formatGarmentDisplayName = (garment: Pick<Garment, 'name' | 'category' | 'color'>): string => {
  const raw = String(garment?.name || '').trim().replace(/\s+/g, ' ');
  if (!raw) {
    return [garment?.color, garment?.category].filter(Boolean).join(' ').trim() || 'Garment';
  }
  return raw
    .split(' ')
    .map((word) => {
      const lower = word.toLowerCase();
      if (DISPLAY_NAME_WORD_FIXES[lower]) return DISPLAY_NAME_WORD_FIXES[lower];
      if (word === word.toLowerCase() || word === word.toUpperCase()) {
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }
      return word;
    })
    .join(' ');
};

const OCCASION_STYLE_NAMES: Record<string, readonly string[]> = {
  formal: ['Sharp Tailoring', 'Evening Sharp', 'Crisp Formal'],
  office: ['Smart Everyday', 'Desk Classic', 'Clean Office'],
  party: ['Night Edit', 'Evening Sleek', 'After Hours'],
  date: ['Refined Evening', 'Soft Tailoring', 'Clean Classic'],
  college: ['Campus Casual', 'Easy Everyday', 'Relaxed Edit'],
  sports: ['Active Move', 'Clean Athletic', 'Street Sport'],
  casual: ['Urban Casual', 'Minimal Edit', 'Easy Classic'],
};

const BANNED_NAME_WORDS = new Set([
  'big', 'beautiful', 'amazing', 'perfect', 'awesome', 'outfit', 'look', 'style', 'combination',
]);

/**
 * Generates short, modern 2-3 word fashion outfit titles (e.g., "Clean Classic",
 * "Urban Casual", "Minimal Edit") without changing underlying outfit data.
 */
export const formatShortOutfitName = (
  outfit: {
    title?: string;
    occasion?: string;
    items?: { garment?: { color?: string; category?: string } }[];
  },
  index = 0
): string => {
  const colors = Array.from(
    new Set(
      (outfit.items || [])
        .map((s) => String(s?.garment?.color || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const allNeutral =
    colors.length > 0 &&
    colors.every((c) => ['black', 'white', 'grey', 'gray', 'charcoal', 'beige', 'ivory'].includes(c));
  const hasBlack = colors.includes('black');
  const hasWhite = colors.includes('white');
  const hasBlue = colors.includes('blue') || colors.includes('navy');
  const occasionKey = String(outfit.occasion || 'casual').trim().toLowerCase();

  // Palette-driven crisp editorial titles first
  if (hasBlack && hasWhite && colors.length <= 2) return 'Minimal Edit';
  if (allNeutral && hasBlack && !hasWhite) return 'Monochrome Dark';
  if (hasWhite && hasBlue && colors.length <= 2) return 'Clean Classic';
  if (hasBlack && hasBlue && occasionKey !== 'formal') return 'Urban Casual';

  // Fallback to clean occasion-matched 2-word name if raw title is verbose or awkward
  const rawWords = String(outfit.title || '')
    .replace(/[&+\-/]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0 && !BANNED_NAME_WORDS.has(w.toLowerCase()));

  if (rawWords.length >= 2 && rawWords.length <= 3) {
    return rawWords
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }

  const pool = OCCASION_STYLE_NAMES[occasionKey] || OCCASION_STYLE_NAMES.casual;
  return pool[Math.abs(index) % pool.length];
};

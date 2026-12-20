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
    isPending: status === 'pending',
    isFailed: status === 'failed',
    isUnavailable: status === 'unavailable' || status === 'not_generated',
    framingSpec,
  };
};

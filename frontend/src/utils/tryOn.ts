import type {
  OutfitRecommendation,
  TryOnJob,
  TryOnModelType,
  TryOnUnownedItem,
} from '@/types/vybe';

export const TRYON_EXPERIMENT_CATEGORIES = [
  'Shirt',
  'T-shirt',
  'Trousers',
  'Jeans',
  'Shorts',
  'Sweater',
  'Jacket',
  'Coat',
  'Dress',
  'Tie',
  'Pocket Square',
  'Belt',
  'Watch',
  'Bracelet',
  'Bag',
  'Shoes',
] as const;

export const UNSUPPORTED_TRYON_ACCESSORIES = new Set([
  'tie',
  'pocket square',
  'belt',
  'watch',
  'bracelet',
  'bag',
  'shoes',
  'sneakers',
  'boots',
  'loafers',
  'sandals',
  'sunglasses',
  'cap',
  'hat',
  'scarf',
  'socks',
]);

export function isCategorySupportedByWearo(category: string): boolean {
  const norm = String(category || '').trim().toLowerCase();
  if (!norm) return false;
  return !UNSUPPORTED_TRYON_ACCESSORIES.has(norm);
}

export function isValidHttpsProductUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface TryOnSessionState {
  sessionId: string;
  modelType: TryOnModelType;
  builtinModelId: 'studio-woman' | 'studio-man';
  personalPhotoUri: string | null;
  photoConsentGranted: boolean;
  fitDisclaimerAccepted: boolean;
  outfitId: string | null;
  outfitTitle: string;
  occasion: string;
  weatherLocation: string | null;
  selectedGarmentIds: string[];
  unownedItems: TryOnUnownedItem[];
  latestResultUri: string | null;
  latestResultContextKey: string | null;
  latestResultJob: TryOnJob | null;
  viewMode: 'result' | 'original';
  wishlistTempIds: string[];
}

export function createInitialTryOnSession(): TryOnSessionState {
  return {
    sessionId: `tryon-session-${Date.now()}`,
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    personalPhotoUri: null,
    photoConsentGranted: false,
    fitDisclaimerAccepted: false,
    outfitId: null,
    outfitTitle: 'Curated Look',
    occasion: 'Casual',
    weatherLocation: null,
    selectedGarmentIds: [],
    unownedItems: [],
    latestResultUri: null,
    latestResultContextKey: null,
    latestResultJob: null,
    viewMode: 'original',
    wishlistTempIds: [],
  };
}

let activeTryOnSession: TryOnSessionState = createInitialTryOnSession();

export function getTryOnSession(): TryOnSessionState {
  return activeTryOnSession;
}

export function patchTryOnSession(
  partial: Partial<TryOnSessionState>
): TryOnSessionState {
  activeTryOnSession = {
    ...activeTryOnSession,
    ...partial,
  };
  return activeTryOnSession;
}

export function resetTryOnSession(): TryOnSessionState {
  activeTryOnSession = createInitialTryOnSession();
  return activeTryOnSession;
}

export const MAX_TRYON_PHOTO_BYTES = 5 * 1024 * 1024;
export const MIN_TRYON_PHOTO_WIDTH = 256;
export const MIN_TRYON_PHOTO_HEIGHT = 384;

export interface BuiltinStudioModelMeta {
  id: 'studio-woman' | 'studio-man';
  label: string;
  poseLabel: string;
  assetRelativePath: string;
}

export const BUILTIN_STUDIO_MODELS: readonly BuiltinStudioModelMeta[] = [
  {
    id: 'studio-woman',
    label: 'Studio Model A',
    poseLabel: 'Full-Body Neutral',
    assetRelativePath: 'assets/tryon-models/model-woman-studio.jpg',
  },
  {
    id: 'studio-man',
    label: 'Studio Model B',
    poseLabel: 'Full-Body Neutral',
    assetRelativePath: 'assets/tryon-models/model-man-studio.jpg',
  },
];

export interface TryOnOutfitSeed {
  outfitId?: string | null;
  title: string;
  occasion: string;
  garmentIds: string[];
  location?: string | null;
}

let pendingTryOnSeed: TryOnOutfitSeed | null = null;

export function setPendingTryOnSeed(outfit: OutfitRecommendation | null, location?: string | null) {
  if (!outfit) {
    pendingTryOnSeed = null;
    return;
  }
  const garmentIds = (outfit.items || [])
    .map((slotItem) => slotItem.garment?._id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  pendingTryOnSeed = {
    outfitId: outfit.combinationKey || null,
    title: outfit.title || 'Selected Outfit',
    occasion: outfit.occasion || 'Casual',
    garmentIds,
    location: location || null,
  };
}

export function consumePendingTryOnSeed(): TryOnOutfitSeed | null {
  const next = pendingTryOnSeed;
  pendingTryOnSeed = null;
  return next;
}

export function buildTryOnContextKey(params: {
  modelType: TryOnModelType;
  builtinModelId: string;
  personalPhotoUri: string | null;
  garmentIds: readonly string[];
  unownedItemIds?: readonly string[];
}): string {
  const sortedIds = [...params.garmentIds].map((id) => id.trim()).filter(Boolean).sort();
  const sortedUnowned = [...(params.unownedItemIds || [])]
    .map((id) => id.trim())
    .filter(Boolean)
    .sort();
  const modelKey =
    params.modelType === 'builtin'
      ? `builtin:${params.builtinModelId}`
      : `personal:${params.personalPhotoUri || 'none'}`;
  return `${modelKey}::${sortedIds.join(',')}::${sortedUnowned.join(',')}`;
}

export function validatePersonalTryOnSelection(asset: {
  uri?: string | null;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
  mimeType?: string | null;
}): { ok: boolean; reason?: string } {
  const uri = typeof asset.uri === 'string' ? asset.uri.trim() : '';
  if (!uri) {
    return { ok: false, reason: 'Please select a valid photograph.' };
  }

  if (
    typeof asset.mimeType === 'string' &&
    asset.mimeType.trim() &&
    !['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(
      asset.mimeType.trim().toLowerCase()
    )
  ) {
    return { ok: false, reason: 'Only JPEG, PNG, and WebP photographs are supported.' };
  }

  if (
    typeof asset.fileSize === 'number' &&
    asset.fileSize > MAX_TRYON_PHOTO_BYTES
  ) {
    return {
      ok: false,
      reason: 'Photograph exceeds the 5 MB limit. Choose a smaller or cropped photo.',
    };
  }

  if (
    typeof asset.width === 'number' &&
    typeof asset.height === 'number' &&
    (asset.width < MIN_TRYON_PHOTO_WIDTH || asset.height < MIN_TRYON_PHOTO_HEIGHT)
  ) {
    return {
      ok: false,
      reason: `Photo (${asset.width}×${asset.height}) is too small. Use at least ${MIN_TRYON_PHOTO_WIDTH}×${MIN_TRYON_PHOTO_HEIGHT}px full-body framing.`,
    };
  }

  return { ok: true };
}

export function mapTryOnErrorMessage(
  err: unknown,
  fallback = 'Virtual Try-On could not complete right now.'
): string {
  if (err && typeof err === 'object') {
    const code = 'code' in err ? String((err as { code?: unknown }).code || '') : '';
    const message =
      'message' in err ? String((err as { message?: unknown }).message || '') : '';

    if (code === 'TRYON_PROVIDER_NOT_CONFIGURED') {
      return (
        message ||
        'AI Try-On inference requires a server-side WEARO_API_KEY configuration. Wardrobe completeness & SerpApi shopping remain active.'
      );
    }
    if (code === 'TRYON_INSUFFICIENT_CREDITS') {
      return 'Virtual Try-On credits are exhausted or the demo cap has been reached. Please top up Wearo credits to continue.';
    }
    if (code === 'TRYON_PROVIDER_AUTH_ERROR' || code === 'TRYON_PROVIDER_FORBIDDEN') {
      return 'Virtual Try-On provider authentication failed. Please verify the server WEARO_API_KEY configuration.';
    }
    if (code === 'TRYON_CONTENT_REJECTED') {
      return (
        message ||
        'The selected photo or garment could not be processed. Try another clear full-body photo.'
      );
    }
    if (code === 'TRYON_PROVIDER_UNAVAILABLE') {
      return 'Virtual Try-On service is temporarily unavailable. Please try again in a moment.';
    }
    if (code === 'TRYON_TIMEOUT') {
      return 'Virtual Try-On generation took longer than expected and timed out. Please try again.';
    }
    if (code === 'TRYON_MALFORMED_RESPONSE') {
      return 'Virtual Try-On returned an unexpected response. Please try again.';
    }
    if (code === 'TRYON_CONSENT_REQUIRED') {
      return 'Please confirm both consent and the AI fit disclaimer before using a personal photograph.';
    }
    if (code === 'TRYON_IMAGE_TOO_SMALL' || code === 'TRYON_INVALID_IMAGE') {
      return message || 'Unsupported photograph format or resolution.';
    }
    if (code === 'TRYON_RATE_LIMITED') {
      return message || 'Too many Try-On requests. Please wait a moment.';
    }
    if (message) return message;
  }
  return fallback;
}

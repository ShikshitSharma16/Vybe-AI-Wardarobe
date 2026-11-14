export type BudgetPreference =
  | 'under-2000'
  | '2000-5000'
  | '5000-plus'
  | 'flexible';

export interface Garment {
  _id: string;
  userId?: string;
  name: string;
  category: string;
  color: string;
  brand?: string;
  style?: string;
  season?: string;
  notes?: string;
  imageUrl: string;
  wearCount: number;
  lastWornAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface OutfitItemSlot {
  slot: string;
  garment: Garment;
}

export interface MissingLookItem {
  slot: string;
  label: string;
  reason: string;
  priority: string;
  budgetTier?: string;
  budgetLabel?: string;
  buyingTip?: string;
  catalogIntegration?: {
    integrationStatus: string;
    note: string;
    products: unknown[];
  };
}

export interface OutfitRecommendation {
  combinationKey?: string;
  title: string;
  occasion: string;
  items: OutfitItemSlot[];
  top?: Garment | null;
  bottom?: Garment | null;
  shoes?: Garment | null;
  missingItems: MissingLookItem[];
  explanation: string;
  score: number;
  source: string;
}

export interface SavedOutfit {
  _id: string;
  userId: string;
  title: string;
  occasion: string;
  items: OutfitItemSlot[];
  garmentIds: Garment[];
  missingItems: MissingLookItem[];
  explanation: string;
  score: number;
  source: string;
  wearCount: number;
  lastWornAt: string | null;
  createdAt: string;
}

export interface WearHistoryEntry {
  _id: string;
  userId: string;
  outfitId?: string | null;
  outfitTitle: string;
  occasion: string;
  garments: Garment[];
  wornAt: string;
  notes?: string;
}

export interface WardrobeStats {
  totalItems: number;
  totalWears: number;
  neverWornCount: number;
  savedOutfitsCount: number;
  wearEventsCount: number;
  mostWorn: Garment[];
  leastWorn: Garment[];
  categoryBreakdown: Record<string, number>;
}

export interface UserProfile {
  _id: string;
  userId: string;
  name: string;
  stylePreferences: string[];
  favoriteColors: string[];
  dislikedColors: string[];
  favoriteCategories: string[];
  preferredOccasions: string[];
  budgetPreference: BudgetPreference;
  personalizationEnabled: boolean;
  learnedSignals?: {
    acceptedColors?: Record<string, number>;
    rejectedColors?: Record<string, number>;
    acceptedStyles?: Record<string, number>;
    rejectedStyles?: Record<string, number>;
    acceptedOccasions?: Record<string, number>;
  };
}

export interface CategoryPrediction {
  model_label?: string;
  suggested_vybe_category: string | null;
  confidence: number;
  manual_selection_required: boolean;
}

export interface AssistantResponse {
  success: boolean;
  mode: string;
  engineMode?: string;
  intent: {
    occasion: string;
    colorHint: string | null;
    timeContext: string | null;
  };
  reply: string;
  recommendedOutfit: OutfitRecommendation | null;
  alternatives: OutfitRecommendation[];
}

export interface StyleCheckEvaluation {
  mode: string;
  responsibleEvaluationNotice: string;
  occasion: string;
  stylingScore: number;
  summary: string;
  feedbackAreas: {
    area: string;
    observation: string;
    suggestion: string;
  }[];
}


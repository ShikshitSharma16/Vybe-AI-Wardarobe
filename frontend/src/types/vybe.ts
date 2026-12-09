export type BudgetPreference =
  | 'under-2000'
  | '2000-5000'
  | '5000-plus'
  | 'flexible';

export type PreferredSeason = 'All-Season' | 'Summer' | 'Winter' | 'Monsoon';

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

export interface EffectiveBudgetInfo {
  source: 'category' | 'overall' | 'tier';
  tier: string;
  minInr: number | null;
  maxInr: number | null;
  label: string;
}

export interface CatalogProduct {
  id: string;
  title: string;
  brand?: string | null;
  category?: string;
  priceInr: number | null;
  formattedPrice: string;
  priceAvailable: boolean;
  currency: string;
  rating?: number | null;
  reviews?: number | null;
  imageUrl?: string | null;
  retailer: string;
  productUrl: string;
  urlType: 'direct_product' | 'search_link' | 'invalid';
  isDirectProductLink: boolean;
  budgetMatch: string;
  exceedsBudgetByInr: number;
  relevanceScore?: number;
  retailerPriority?: number;
}

export interface ShoppingSearchLink {
  retailer: string;
  label: string;
  query: string;
  url: string;
  linkType: 'search_link';
  isDirectProductLink: false;
}

export interface CatalogIntegrationResult {
  integrationStatus: 'configured' | 'not_configured' | 'unavailable';
  provider: string | null;
  cacheHit?: boolean;
  errorCode?: string;
  slot: string;
  occasion: string;
  budgetTier: string;
  effectiveBudget?: EffectiveBudgetInfo;
  budgetStatus?: string;
  note: string;
  products: CatalogProduct[];
  aboveBudgetAlternatives?: CatalogProduct[];
  unavailableProducts?: CatalogProduct[];
  searchLinks?: ShoppingSearchLink[];
}

export interface ShoppingProductsRequest {
  slot: string;
  label?: string;
  searchQuery?: string;
  occasion?: string;
  pairedColors?: string[];
}

export interface ShoppingProductsResponse {
  success: boolean;
  slot: string;
  label: string;
  occasion: string;
  budgetLabel: string;
  effectiveBudget: EffectiveBudgetInfo;
  buyingTip: string;
  catalogIntegration: CatalogIntegrationResult;
  code?: string;
  message?: string;
  retryAfterSeconds?: number;
}

export interface MissingLookItem {
  slot: string;
  label: string;
  reason: string;
  priority: string;
  importance?: 'essential' | 'optional';
  weatherGap?: boolean;
  requirementType?:
    | 'essential'
    | 'weather_required'
    | 'optional_weather'
    | 'styling_improvement';
  searchQuery?: string;
  budgetTier?: string;
  budgetLabel?: string;
  effectiveBudget?: EffectiveBudgetInfo;
  buyingTip?: string;
  catalogIntegration?: CatalogIntegrationResult;
}

export interface WeatherHourlyPeriod {
  period: string;
  hourLabel: string;
  temperatureC: number | null;
  feelsLikeC: number | null;
  humidityPct: number | null;
  precipProbPct: number | null;
  windSpeedKmh: number | null;
  uvIndex: number | null;
  conditionLabel: string;
}

export interface WeatherContextSummary {
  ok: boolean;
  source: string;
  attribution: string;
  location: {
    label: string;
    city?: string | null;
    reverseGeocoded?: boolean;
    latitude: number | null;
    longitude: number | null;
  };
  targetDay: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number | null;
  windSpeedKmh: number | null;
  precipProbPct: number | null;
  precipitationMm: number | null;
  uvIndex: number | null;
  conditionLabel: string;
  summaryText: string;
  tempBand: string;
  inferredSeason: string;
  conditionTags: string[];
  hourlySummary?: WeatherHourlyPeriod[];
}

export interface WeatherAdditionItem {
  key: string;
  label: string;
  slot: string;
  importance: 'essential' | 'optional';
  owned: boolean;
  alreadyInOutfit?: boolean;
  garment?: {
    _id: string;
    name: string;
    category: string;
    color: string;
  };
  reason: string;
}

export interface WeatherGuidance {
  tempBand: string;
  conditionTags: string[];
  inferredSeason: string;
  summaryText: string;
  attribution?: string;
  layeringGuidance: string;
  ownedAdditions: WeatherAdditionItem[];
  missingEssentials: MissingLookItem[];
  missingOptional: MissingLookItem[];
  hourlyComfortNote?: string;
}

export interface OutfitPurchaseStatus {
  status:
    | 'covered'
    | 'required_missing'
    | 'optional_available'
    | 'styling_optional'
    | 'unverified';
  hasRequiredMissing: boolean;
  hasOptionalWeather: boolean;
  hasStylingAdditions: boolean;
  weatherVerified: boolean;
  counts?: {
    essential: number;
    weatherRequired: number;
    optionalWeather: number;
    stylingImprovement: number;
  };
  reason?: string;
  headline?: string;
  message?: string;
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
  purchaseStatus?: OutfitPurchaseStatus | null;
  explanation: string;
  score: number;
  source: string;
  rejectedFallback?: boolean;
  weatherGuidance?: WeatherGuidance | null;
}

export interface SavedOutfit {
  _id: string;
  userId: string;
  title: string;
  occasion: string;
  items: OutfitItemSlot[];
  garmentIds: Garment[];
  missingItems: MissingLookItem[];
  purchaseStatus?: OutfitPurchaseStatus | null;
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
  feedback?: {
    rating?: number | null;
    sentiment?: string;
    reasons?: string[];
    comment?: string;
  };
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
  preferredSeason?: PreferredSeason;
  defaultLocation?: string;
  budgetPreference: BudgetPreference;
  overallBudgetInr?: number | null;
  categoryBudgetsInr?: Record<string, number>;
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
  aiMode?: 'llm-grounded' | 'deterministic-fallback' | 'deterministic';
  llmModel?: string | null;
  engineMode?: string;
  clarificationRequired?: boolean;
  clarificationOptions?: string[];
  intent: {
    occasion: string;
    recognizedContext?: string | null;
    occasionSupported?: boolean;
    isAmbiguous?: boolean;
    clarificationRequired?: boolean;
    colorHint: string | null;
    weatherContext?: string | null;
    seasonHint?: string | null;
    timeContext: string | null;
  };
  reply: string;
  recommendedOutfit: OutfitRecommendation | null;
  alternatives: OutfitRecommendation[];
  weather?: WeatherContextSummary | null;
  weatherFallback?: { code: string; message: string } | null;
  weatherGuidance?: WeatherGuidance | null;
}

export interface StylingConversationMessage {
  role: 'user' | 'assistant';
  text: string;
  occasion?: string | null;
  season?: string | null;
  combinationKey?: string | null;
  garmentIds?: string[];
  createdAt?: string;
}

export interface StylingConversationState {
  _id: string;
  userId: string;
  title: string;
  status: 'active' | 'archived';
  messages: StylingConversationMessage[];
  currentOccasion: string;
  currentSeason?: string | null;
  constraints?: {
    preferredColors?: string[];
    avoidColors?: string[];
    requiredCategories?: string[];
    requiredGarmentIds?: string[];
    excludedGarmentIds?: string[];
    excludedCombinationKeys?: string[];
    formalityShift?: 'up' | 'down' | null;
  };
  updatedAt?: string;
  createdAt?: string;
}

export interface ConversationTurnResponse extends AssistantResponse {
  conversation: StylingConversationState;
  constraintNotices?: string[];
}

export type StyleCheckAnalysisSource =
  | 'vision-review'
  | 'metadata-review'
  | 'metadata-fallback-review';

export interface StyleCheckEvaluation {
  mode: string;
  analysisSource?: StyleCheckAnalysisSource | string;
  analysisLabel?: string;
  photoSupplied?: boolean;
  visualAnalysisPerformed?: boolean;
  consentGranted?: boolean;
  nonPersonalImageConfirmed?: boolean;
  provider?: string | null;
  model?: string | null;
  analyzedInputs?: string[];
  metadataSourceNotice?: string;
  limitations?: string[];
  strengths?: string[];
  improvements?: string[];
  unobservableDetails?: string[];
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


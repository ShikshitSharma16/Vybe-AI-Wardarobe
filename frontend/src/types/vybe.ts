export type BudgetPreference =
  | 'under-2000'
  | '2000-5000'
  | '5000-plus'
  | 'flexible';

export type PreferredSeason = 'All-Season' | 'Summer' | 'Winter' | 'Monsoon';

export type CataloguePresentationStatus =
  | 'not_generated'
  | 'pending'
  | 'ready'
  | 'failed'
  | 'unavailable';

export type CatalogueFraming =
  | 'upper_body'
  | 'lower_body'
  | 'waist_to_knee'
  | 'three_quarter'
  | 'footwear'
  | 'full_or_detail';

export interface Garment {
  _id: string;
  userId?: string;
  name: string;
  category: string;
  color: string;
  brand?: string;
  style?: string;
  season?: string;
  fabric?: string;
  subcategory?: string;
  notes?: string;
  imageUrl: string;
  catalogueImageUrl?: string | null;
  cataloguePresentationStatus?: CataloguePresentationStatus;
  catalogueFraming?: CatalogueFraming | null;
  catalogueGeneratedAt?: string | null;
  catalogueGenerationError?: string | null;
  catalogueProvider?: string | null;
  wearCount: number;
  lastWornAt: string | null;
  purchasePrice?: number | null;
  purchaseDate?: string | null;
  condition?: 'new' | 'excellent' | 'good' | 'fair' | 'worn' | '';
  size?: string;
  retailer?: string;
  source?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface GarmentQualityEvaluation {
  overallScore: number | null;
  scale: string;
  dataCompleteness: 'high' | 'partial' | 'limited';
  compatibleCount: number;
  categories: {
    fabric: number | null;
    seasonSuitability: number | null;
    versatility: number | null;
    wardrobeCompatibility: number | null;
    condition: number | null;
  };
  breakdown: {
    key: string;
    label: string;
    score: number;
    weight: number;
    status: 'verified' | 'estimated' | 'missing';
  }[];
  reasons: string[];
  missingDataFields: string[];
  recommendation:
    | 'keep_and_wear_more'
    | 'versatile_staple'
    | 'consider_replacing'
    | 'add_details';
}

export interface GarmentRoiMetrics {
  purchasePriceInr: number | null;
  wearCount: number;
  costPerWearInr: number | null;
  cpwStatus: 'calculated' | 'unworn' | 'missing_price';
  compatiblePeers: number;
  valueLabel: string;
  missingData: string[];
}

export interface WardrobeRoiSummary {
  totalItems: number;
  wornItems: number;
  unwornItems: number;
  utilizationRatePct: number | null;
  pricedItemsCount: number;
  totalTrackedSpendInr: number | null;
  averageCostPerWearInr: number | null;
  bestValueItems: {
    garmentId: string;
    name: string;
    category: string;
    costPerWearInr: number | null;
  }[];
  underusedItems: {
    garmentId: string;
    name: string;
    category: string;
    wearCount: number;
    costPerWearInr: number | null;
  }[];
}

export interface PendingWardrobeImport {
  purchaseId: string;
  itemIndex: number;
  retailer: string;
  orderId?: string | null;
  orderDate?: string | null;
  currency?: string;
  source: string;
  missingFields: string[];
  item: {
    name: string;
    category?: string;
    color?: string;
    brand?: string;
    size?: string;
    fabric?: string;
    imageUrl?: string;
    unitPrice?: number | null;
    lineTotal?: number | null;
  };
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
  pairsWithOwned?: {
    garmentId: string;
    name: string;
    category: string;
    color: string;
  }[];
  pairsWithSummary?: string;
  suitableColors?: string[];
  suitableFabrics?: string[];
  supportedOccasions?: string[];
  catalogIntegration?: CatalogIntegrationResult;
}

export interface FabricGuidance {
  status: 'great' | 'good' | 'caution' | 'neutral';
  summary: string;
  notes: string[];
  garmentFabrics?: {
    garmentId: string;
    name: string;
    fabric: string;
    source: 'confirmed' | 'hint' | 'unknown';
    statusLabel?: 'Confirmed' | 'Estimated' | 'Not specified';
  }[];
}

export interface AccessoryGuidanceItem {
  kind: string;
  slot?: string;
  label: string;
  searchQuery?: string;
  owned: boolean;
  inOutfit: boolean;
  suitable: boolean;
  missingUseful: boolean;
  garment?: {
    _id: string;
    name: string;
    category: string;
    color: string;
  } | null;
  reason: string;
}

export interface AccessoryGuidance {
  summary: string;
  items: AccessoryGuidanceItem[];
}

export interface FragranceGuidance {
  scentFamily: string;
  notes: string[];
  intensity: string;
  searchQuery?: string;
  ownedMatch?: string | null;
  ownedAssumptionWarning?: string | null;
  reason: string;
  alternatives: string[];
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
  fabricGuidance?: FabricGuidance | null;
  accessoryGuidance?: AccessoryGuidance | null;
  fragranceGuidance?: FragranceGuidance | null;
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
  preferredLanguage?:
    | 'auto'
    | 'en'
    | 'hi'
    | 'hinglish'
    | 'doi'
    | 'pa'
    | 'ur'
    | 'ta'
    | 'te'
    | 'bn'
    | 'mr';
  defaultLocation?: string;
  budgetPreference: BudgetPreference;
  overallBudgetInr?: number | null;
  categoryBudgetsInr?: Record<string, number>;
  personalizationEnabled: boolean;
  fragrancePreferences?: {
    preferredNotes: string[];
    avoidNotes: string[];
    ownedFragrances: string[];
  };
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

export type TryOnModelType = 'builtin' | 'personal';

export interface TryOnBuiltinModelMeta {
  id: 'studio-woman' | 'studio-man' | string;
  label: string;
  poseLabel: string;
}

export interface TryOnConfigResponse {
  success: boolean;
  provider: string;
  modelVersion: string;
  configured: boolean;
  integrationStatus: 'configured' | 'not_configured';
  supportedCategories: string[];
  unsupportedCategories: string[];
  retentionMinutes: number;
  privacySummary: {
    publicUrlsUsedForPersonalPhotos: boolean;
    trainsOnPersonalPhotos: boolean;
    retentionNote: string;
  };
  builtinModels: TryOnBuiltinModelMeta[];
}

export interface TryOnEvaluatedItem {
  slot: string;
  garment: Garment;
  owned: boolean;
  supportedForTryOn: boolean;
  tryOnCategory: 'tops' | 'bottoms' | 'one-pieces' | null;
  unsupportedReason?: string | null;
}

export interface TryOnUnsupportedItemNotice {
  garmentId: string;
  slot: string;
  name: string;
  category: string;
  reason: string;
}

export interface TryOnEvaluateResponse {
  success: boolean;
  occasion: string;
  title: string;
  selectedItems: TryOnEvaluatedItem[];
  availableAlternatives: TryOnEvaluatedItem[];
  missingEssentials: MissingLookItem[];
  optionalAdditions: MissingLookItem[];
  purchaseStatus: OutfitPurchaseStatus;
  weather: WeatherContextSummary | null;
  weatherGuidance: WeatherGuidance | null;
  tryOnCompatibility: {
    supportedCount: number;
    unsupportedItems: TryOnUnsupportedItemNotice[];
    canGenerate: boolean;
  };
}

export interface TryOnJob {
  _id: string;
  modelType: TryOnModelType;
  builtinModelId?: string | null;
  outfitId?: string | null;
  outfitTitle: string;
  occasion: string;
  selectedGarmentIds: string[];
  supportedItems: {
    garmentId: string;
    slot: string;
    name: string;
    category: string;
    tryOnCategory: 'tops' | 'bottoms' | 'one-pieces';
    imageUrl: string;
  }[];
  unsupportedItems: TryOnUnsupportedItemNotice[];
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  provider: string;
  progress: {
    currentStep: number;
    totalSteps: number;
    activeLayer: string | null;
  };
  resultImagePath: string | null;
  creditsRemaining?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  createdAt: string;
  expiresAt: string;
}

export type PurchaseStatus =
  | 'Pending verification'
  | 'Confirmed'
  | 'Delivered'
  | 'Cancelled'
  | 'Partially refunded'
  | 'Refunded'
  | 'Needs review';

export interface PurchaseLineItem {
  name: string;
  category: string;
  subcategory?: string;
  color?: string;
  quantity: number;
  unitPrice?: number | null;
  lineTotal?: number | null;
  status?: PurchaseStatus;
  refundedAmount?: number;
}

export interface PurchaseRecord {
  _id: string;
  source: 'gmail' | 'retailer_api' | 'android_notification' | 'sms' | 'manual';
  sourceLabel: string;
  retailer: string;
  orderId?: string | null;
  orderDate: string;
  currency: string;
  items: PurchaseLineItem[];
  shippingAmount: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  refundedAmount: number;
  netAmount: number;
  status: PurchaseStatus;
  extractionConfidence: 'high' | 'medium' | 'low';
  verificationStatus: 'verified' | 'partial' | 'needs_review' | 'manual';
  needsReviewReason?: string | null;
  notes?: string | null;
}

export interface ConnectedSourceStatus {
  sourceType: 'gmail' | 'retailer_api' | 'android_notification' | 'sms' | 'manual';
  label: string;
  mode: 'automatic' | 'manual';
  supported: boolean;
  requiresOAuth: boolean;
  description: string;
  status: 'connected' | 'disconnected' | 'error' | 'unavailable';
  accountEmail?: string | null;
  connectedAt?: string | null;
  lastSyncedAt?: string | null;
  initial12MonthImportCompleted: boolean;
  recordCount: number;
}

export interface SpendingAnalysisSummary {
  currentMonthKey: string;
  currentMonthSpentInr: number;
  last12MonthsSpentInr: number;
  pendingInrTotal: number;
  refundedOrCancelledInrTotal: number;
  averageMonthlySpendInr: number;
  averageOrderValueInr: number;
  purchaseFrequencyPerMonth: number;
  confirmedInrOrderCount: number;
  activeMonthsCount: number;
  needsReviewCount: number;
  foreignCurrencyCount: number;
  categoryBreakdown: {
    category: string;
    totalInr: number;
    count: number;
    sharePct: number;
  }[];
  retailerBreakdown: {
    retailer: string;
    totalInr: number;
    orderCount: number;
  }[];
  seasonalTrends: {
    season: string;
    totalInr: number;
    orderCount: number;
  }[];
  dataCoverage: {
    level: 'insufficient' | 'partial' | 'good';
    confirmedOrderCount: number;
    activeMonthsCount: number;
    message: string;
  };
}

export interface BudgetIntelligenceSummary {
  suggestedMonthlyBudgetInr: number | null;
  suggestionReason: string | null;
  userMonthlyBudgetInr: number | null;
  activeMonthlyBudgetInr: number | null;
  currentMonthSpentInr: number;
  remainingMonthlyBudgetInr: number | null;
  budgetUtilizationPct: number | null;
  categoryBudgetsInr: Record<string, number>;
  insufficientHistoryPrompt: string | null;
}

export interface ShoppingIntelligenceOverview {
  gmailConfigured: boolean;
  gmailConfigStatus?: {
    configured: boolean;
    missingVars: string[];
    redirectUriConfigured: boolean;
  };
  sources: ConnectedSourceStatus[];
  spending: SpendingAnalysisSummary;
  budget: BudgetIntelligenceSummary;
  purchases: PurchaseRecord[];
  pendingImports?: PendingWardrobeImport[];
  roiSummary?: WardrobeRoiSummary;
}

export interface VerifiedDealItem {
  id: string;
  title: string;
  retailer: string;
  url?: string | null;
  imageUrl?: string | null;
  priceInr: number | null;
  originalPriceInr: number | null;
  discountPercent: number;
  savingsInr: number;
  isVerifiedDiscount: boolean;
  badgeLabel: string | null;
  productStatusLabel?: string;
  withinBudget: boolean;
  pairsWithOwned?: {
    id: string;
    name: string;
    category: string;
    color?: string;
    imageUrl?: string;
  }[];
  pairsWithSummary?: string | null;
}

export interface BudgetAwareSalesResponse {
  query: string;
  category: string;
  effectiveMaxInr: number | null;
  budgetContext: {
    activeMonthlyBudgetInr: number | null;
    remainingMonthlyBudgetInr: number | null;
    currentMonthSpentInr: number;
  };
  wardrobeGapHints: string[];
  providerStatus: string;
  providerMessage?: string | null;
  deals: VerifiedDealItem[];
  retailerSearchLinks: {
    retailer: string;
    label?: string;
    query?: string;
    url: string;
    linkType?: string;
    isDirectProductLink?: boolean;
  }[];
  filteredOutDuplicates: number;
  filteredOutOverBudget: number;
}

export type SpecialistAgentName = 'stylist' | 'wardrobe' | 'shopping';

export interface AgentTraceEntry {
  agent: string;
  status: 'ok' | 'degraded';
  durationMs: number;
  reason?: string;
}

export interface DegradedAgentNotice {
  agent: string;
  reason: string;
}

export interface WardrobeAgentInsights {
  totalItems: number;
  unwornCount: number;
  savedOutfitsCount: number;
  categoryCounts?: Record<string, number>;
  unwornSample?: {
    id: string;
    name: string;
    category: string;
    color?: string;
    imageUrl?: string;
  }[];
  mostWorn?: {
    id: string;
    name: string;
    category: string;
    wearCount?: number;
  }[];
  missingEssentials?: (
    | string
    | { slot?: string; item?: string; label?: string; reason?: string }
  )[];
  pairings?: {
    targetCategory: string;
    items: {
      id: string;
      name: string;
      category: string;
      color?: string;
      imageUrl?: string;
    }[];
  }[];
  fabricSummary?: {
    confirmedCount?: number;
    dominantMaterials?: string[];
    summary?: string;
  } | null;
}

export interface ShoppingAgentRecommendations {
  query?: string | null;
  liveSearchExecuted: boolean;
  providerStatus: string;
  providerMessage?: string | null;
  suppressedDuplicates?: string[];
  deals: VerifiedDealItem[];
  retailerSearchLinks: {
    retailer: string;
    label?: string;
    query?: string;
    url: string;
    linkType?: string;
    isDirectProductLink?: boolean;
  }[];
}

export interface MultiAgentOrchestrateResponse {
  success: boolean;
  reply: string;
  primaryAgent: SpecialistAgentName;
  executionMode: 'single' | 'parallel' | 'sequential';
  agentsInvoked: SpecialistAgentName[];
  agentTrace: AgentTraceEntry[];
  outfit: OutfitRecommendation | null;
  alternatives?: OutfitRecommendation[];
  conversation?: StylingConversationState | null;
  weather?: WeatherContextSummary | null;
  weatherFallback?: { code: string; message: string } | null;
  intent?: AssistantResponse['intent'] | null;
  preferredLanguage?: string;
  detectedLanguage?: string;
  replyLanguage?: string;
  languageConfidence?: number;
  languageSource?: string;
  wardrobeInsights: WardrobeAgentInsights | null;
  shoppingRecommendations: ShoppingAgentRecommendations | null;
  budgetContext: {
    activeMonthlyBudgetInr: number | null;
    currentMonthSpentInr: number;
    remainingMonthlyBudgetInr: number | null;
    recentPurchasesCount?: number;
  } | null;
  conversationId: string | null;
  degradedAgents: DegradedAgentNotice[];
  clarificationRequired: boolean;
  clarificationOptions: string[];
}

export interface TryOnUnownedItem {
  tempId: string;
  name: string;
  category: string;
  color: string;
  imageUrl: string;
  ownership: 'unowned';
  retailer?: string;
  priceInr?: number | null;
  productUrl?: string | null;
  source?: 'shopping' | 'upload' | 'url';
}


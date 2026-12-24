import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { API_URL } from '@/config/api';
import {
  AssistantResponse,
  BudgetAwareSalesResponse,
  BudgetIntelligenceSummary,
  CategoryPrediction,
  ConversationTurnResponse,
  Garment,
  GarmentQualityEvaluation,
  GarmentRoiMetrics,
  MultiAgentOrchestrateResponse,
  OutfitRecommendation,
  PendingWardrobeImport,
  PurchaseRecord,
  SavedOutfit,
  ShoppingIntelligenceOverview,
  ShoppingProductsRequest,
  ShoppingProductsResponse,
  SpendingAnalysisSummary,
  StyleCheckEvaluation,
  StylingConversationState,
  TryOnConfigResponse,
  TryOnEvaluateResponse,
  TryOnJob,
  TryOnModelType,
  TryOnUnownedItem,
  UserProfile,
  WardrobeStats,
  WearHistoryEntry,
  WeatherContextSummary,
} from '@/types/vybe';
import {
  inferAudioMimeTypeFromUri,
  validateRecordedAudioSize,
} from '@/utils/voiceAssistant';

const DEFAULT_TIMEOUT_MS = 15000;

export interface AuthSessionResponse {
  success: boolean;
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

let activeAccessToken: string | null = null;
let activeRefreshToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let authHooks: {
  onTokensUpdated?: (session: {
    accessToken: string;
    refreshToken: string;
    user: { id: string; email: string; name: string };
  }) => Promise<void> | void;
  onSessionExpired?: () => Promise<void> | void;
} = {};

async function tryRefreshSession(): Promise<boolean> {
  if (!activeRefreshToken) return false;
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: activeRefreshToken }),
      });
      const data = (await response.json().catch(() => null)) as
        | AuthSessionResponse
        | null;
      if (!response.ok || !data?.accessToken || !data?.refreshToken) {
        activeAccessToken = null;
        activeRefreshToken = null;
        await authHooks.onSessionExpired?.();
        return false;
      }
      activeAccessToken = data.accessToken;
      activeRefreshToken = data.refreshToken;
      await authHooks.onTokensUpdated?.({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user,
      });
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export class VybeApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;

  constructor(
    message: string,
    options: { status: number; code?: string; data?: unknown }
  ) {
    super(message);
    this.name = 'VybeApiError';
    this.status = options.status;
    this.code = options.code;
    this.data = options.data;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & {
    timeoutMs?: number;
    skipAuth?: boolean;
    _isRetry?: boolean;
  } = {}
): Promise<T> {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: externalSignal,
    skipAuth = false,
    _isRetry = false,
    ...fetchOptions
  } = options;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort);
    }
  }

  const headers = new Headers(fetchOptions.headers || {});
  if (!skipAuth && activeAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeAccessToken}`);
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

    if (
      response.status === 401 &&
      !skipAuth &&
      !_isRetry &&
      activeRefreshToken
    ) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        return requestJson<T>(path, { ...options, _isRetry: true });
      }
    }

    if (!response.ok) {
      const errorMessage =
        data?.message || data?.detail || `Request failed (${response.status})`;
      throw new VybeApiError(errorMessage, {
        status: response.status,
        code: typeof data?.code === 'string' ? data.code : undefined,
        data,
      });
    }

    return data as T;
  } catch (error) {
    if (controller.signal.aborted) {
      if (externalSignal?.aborted) {
        throw new VybeApiError('Request was cancelled.', {
          status: 0,
          code: 'REQUEST_ABORTED',
        });
      }
      throw new Error(
        'Request timed out. Check that the VYBE backend is running on your Wi-Fi network.'
      );
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function appendImageToFormData(
  formData: FormData,
  fieldName: string,
  imageUri: string
) {
  if (Platform.OS === 'web') {
    const blob = await fetch(imageUri).then((r) => r.blob());
    formData.append(fieldName, blob, 'garment.jpg');
  } else {
    // Native Expo Go path verified on physical Android device
    const imageFile = new File(imageUri);
    formData.append(fieldName, imageFile as unknown as Blob);
  }
}

export const vybeApi = {
  // Authentication
  setActiveAuthTokens: (
    accessToken: string | null,
    refreshToken: string | null
  ) => {
    activeAccessToken = accessToken;
    activeRefreshToken = refreshToken;
  },

  setAuthHooks: (hooks: typeof authHooks) => {
    authHooks = hooks;
  },

  getAuthHeaders: (): Record<string, string> =>
    activeAccessToken ? { Authorization: `Bearer ${activeAccessToken}` } : {},

  auth: {
    register: (email: string, password: string, name?: string) =>
      requestJson<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name }),
        skipAuth: true,
      }),
    login: (email: string, password: string) =>
      requestJson<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        skipAuth: true,
      }),
    logout: () =>
      requestJson<{ success: boolean }>('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: activeRefreshToken }),
        skipAuth: true,
      }),
    forgotPassword: (email: string) =>
      requestJson<{ success: boolean; message: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
          skipAuth: true,
        }
      ),
    resetPassword: (payload: {
      token: string;
      password: string;
      confirmPassword: string;
    }) =>
      requestJson<{ success: boolean; message: string }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          skipAuth: true,
        }
      ),
    me: () =>
      requestJson<{
        success: boolean;
        user: { id: string; email: string; name: string };
      }>('/api/auth/me'),
  },

  // Garments
  getGarments: (params?: { category?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.category && params.category !== 'All') {
      query.set('category', params.category);
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim());
    }
    const qs = query.toString();
    return requestJson<{ success: boolean; count: number; garments: Garment[] }>(
      `/api/garments${qs ? `?${qs}` : ''}`
    );
  },

  getGarmentById: (id: string) =>
    requestJson<{
      success: boolean;
      garment: Garment;
      qualityEvaluation?: GarmentQualityEvaluation | null;
      roiMetrics?: GarmentRoiMetrics | null;
    }>(`/api/garments/${id}`),

  createGarment: (payload: {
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
  }) =>
    requestJson<{ success: boolean; message: string; garment: Garment }>(
      '/api/garments',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  updateGarment: (
    id: string,
    payload: Partial<
      Pick<
        Garment,
        | 'name'
        | 'category'
        | 'color'
        | 'brand'
        | 'style'
        | 'season'
        | 'fabric'
        | 'subcategory'
        | 'notes'
      >
    >
  ) =>
    requestJson<{ success: boolean; message: string; garment: Garment }>(
      `/api/garments/${id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  markGarmentWorn: (id: string) =>
    requestJson<{ success: boolean; message: string; garment: Garment }>(
      `/api/garments/${id}/wear`,
      { method: 'PATCH' }
    ),

  deleteGarment: (id: string) =>
    requestJson<{ success: boolean; message: string }>(`/api/garments/${id}`, {
      method: 'DELETE',
    }),

  retryGarmentCatalogue: (id: string) =>
    requestJson<{ success: boolean; garment: Garment }>(`/api/garments/${id}/catalogue-retry`, {
      method: 'POST',
    }),

  // Uploads & AI prediction
  suggestGarmentFabric: (payload: {
    name?: string;
    category?: string;
    season?: string;
    notes?: string;
  }) =>
    requestJson<{
      success: boolean;
      suggestedFabric: string;
      confidence: 'low' | 'medium';
      uncertain: boolean;
      note: string;
    }>('/api/ai/suggest-fabric', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadImage: async (imageUri: string): Promise<string> => {
    const formData = new FormData();
    await appendImageToFormData(formData, 'image', imageUri);

    const data = await requestJson<{
      success: boolean;
      imageUrl: string;
      message?: string;
    }>('/api/upload', {
      method: 'POST',
      body: formData,
      timeoutMs: 30000,
    });

    if (!data.success || !data.imageUrl) {
      throw new Error(data.message || 'Image upload failed');
    }

    return data.imageUrl;
  },

  predictCategory: async (
    imageUri: string,
    signal?: AbortSignal,
    timeoutMs = 20000
  ) => {
    const formData = new FormData();
    await appendImageToFormData(formData, 'file', imageUri);

    return requestJson<CategoryPrediction>('/api/ai/predict', {
      method: 'POST',
      body: formData,
      signal,
      timeoutMs,
    });
  },

  // Outfits & Recommendations
  recommendOutfits: (
    occasion = 'Casual',
    limit = 5,
    season?: string | null,
    weatherParams?: {
      lat?: number | null;
      lon?: number | null;
      location?: string | null;
      targetDay?: 'today' | 'tomorrow';
      departureHour?: number | null;
    }
  ) => {
    const query = new URLSearchParams({
      occasion,
      limit: String(limit),
    });
    if (season?.trim()) {
      query.set('season', season.trim());
    }
    if (
      weatherParams?.lat !== undefined &&
      weatherParams?.lat !== null &&
      weatherParams?.lon !== undefined &&
      weatherParams?.lon !== null
    ) {
      query.set('lat', String(weatherParams.lat));
      query.set('lon', String(weatherParams.lon));
    } else if (weatherParams?.location?.trim()) {
      query.set('location', weatherParams.location.trim());
    }
    if (weatherParams?.targetDay) {
      query.set('targetDay', weatherParams.targetDay);
    }
    if (
      weatherParams?.departureHour !== undefined &&
      weatherParams?.departureHour !== null
    ) {
      query.set('departureHour', String(weatherParams.departureHour));
    }
    return requestJson<{
      success: boolean;
      occasion: string;
      engineMode: string;
      message?: string;
      missingCategories?: string[];
      weather?: WeatherContextSummary | null;
      weatherFallback?: { code: string; message: string } | null;
      count: number;
      outfits: OutfitRecommendation[];
    }>(`/api/outfits/recommend?${query.toString()}`);
  },

  getSavedOutfits: () =>
    requestJson<{ success: boolean; count: number; outfits: SavedOutfit[] }>(
      '/api/outfits'
    ),

  saveOutfit: (outfit: OutfitRecommendation) =>
    requestJson<{ success: boolean; message: string; outfit: SavedOutfit }>(
      '/api/outfits',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: outfit.title,
          occasion: outfit.occasion,
          items: outfit.items.map((item) => ({
            slot: item.slot,
            garment: item.garment._id,
          })),
          garmentIds: outfit.items.map((item) => item.garment._id),
          missingItems: outfit.missingItems,
          explanation: outfit.explanation,
          score: outfit.score,
          source:
            outfit.source === 'personalized-engine'
              ? 'personalized-engine'
              : 'rule-engine',
        }),
      }
    ),

  deleteSavedOutfit: (id: string) =>
    requestJson<{ success: boolean; message: string }>(`/api/outfits/${id}`, {
      method: 'DELETE',
    }),

  submitOutfitFeedback: (payload: {
    outfitId?: string | null;
    garmentIds: string[];
    occasion: string;
    action: 'accepted' | 'rejected' | 'saved' | 'worn' | 'rated';
    rating?: number | null;
    reasons?: string[];
    reason?: string;
    worn?: boolean;
  }) =>
    requestJson<{
      success: boolean;
      message: string;
      signalUpdated?: boolean;
    }>('/api/outfits/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  checkOutfitStyling: async (payload: {
    occasion: string;
    garmentIds: string[];
    notes?: string;
    imageUri?: string | null;
    photoConsentGranted?: boolean;
    nonPersonalImageConfirmed?: boolean;
  }) => {
    if (payload.imageUri) {
      const formData = new FormData();
      await appendImageToFormData(formData, 'image', payload.imageUri);
      formData.append('occasion', payload.occasion);
      formData.append('garmentIds', JSON.stringify(payload.garmentIds));
      formData.append(
        'photoConsentGranted',
        String(payload.photoConsentGranted === true)
      );
      formData.append(
        'nonPersonalImageConfirmed',
        String(payload.nonPersonalImageConfirmed === true)
      );
      if (payload.notes) {
        formData.append('notes', payload.notes);
      }

      const data = await requestJson<{
        success: boolean;
        evaluation: StyleCheckEvaluation;
      }>('/api/outfits/style-check', {
        method: 'POST',
        body: formData,
        timeoutMs: 25000,
      });

      if (!data?.evaluation || typeof data.evaluation.stylingScore !== 'number') {
        throw new Error(
          'Received an empty or unreadable Style Check response from the server.'
        );
      }
      return data;
    }

    const data = await requestJson<{
      success: boolean;
      evaluation: StyleCheckEvaluation;
    }>('/api/outfits/style-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        occasion: payload.occasion,
        garmentIds: payload.garmentIds,
        notes: payload.notes || '',
      }),
    });

    if (!data?.evaluation || typeof data.evaluation.stylingScore !== 'number') {
      throw new Error(
        'Received an empty or unreadable Style Check response from the server.'
      );
    }
    return data;
  },

  getCurrentWeather: (params?: {
    lat?: number | null;
    lon?: number | null;
    location?: string | null;
    targetDay?: 'today' | 'tomorrow';
    departureHour?: number | null;
    timeOfDay?: string | null;
  }) => {
    const query = new URLSearchParams();
    if (
      params?.lat !== undefined &&
      params?.lat !== null &&
      params?.lon !== undefined &&
      params?.lon !== null
    ) {
      query.set('lat', String(params.lat));
      query.set('lon', String(params.lon));
    }
    if (params?.location?.trim()) {
      query.set('location', params.location.trim());
    }
    if (params?.targetDay) {
      query.set('targetDay', params.targetDay);
    }
    if (params?.departureHour !== undefined && params?.departureHour !== null) {
      query.set('departureHour', String(params.departureHour));
    }
    if (params?.timeOfDay) {
      query.set('timeOfDay', params.timeOfDay);
    }
    const qs = query.toString();
    return requestJson<{
      success: boolean;
      available: boolean;
      weather: WeatherContextSummary | null;
      fallbackCode?: string;
      message?: string;
      attribution?: string;
    }>(`/api/weather/current${qs ? `?${qs}` : ''}`, { timeoutMs: 8000 });
  },

  // Assistant (one-shot + persistent multi-turn conversations)
  askAssistant: (payload: {
    prompt: string;
    occasion?: string | null;
    lat?: number | null;
    lon?: number | null;
    location?: string | null;
  }) =>
    requestJson<AssistantResponse>('/api/assistant/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getConversations: () =>
    requestJson<{
      success: boolean;
      count: number;
      conversations: StylingConversationState[];
    }>('/api/assistant/conversations'),

  createConversation: (payload: {
    prompt: string;
    occasion?: string | null;
    lat?: number | null;
    lon?: number | null;
    location?: string | null;
    departureHour?: number | null;
    targetDay?: 'today' | 'tomorrow';
    preferredLanguage?: string;
    previousLanguage?: string;
  }) =>
    requestJson<ConversationTurnResponse>('/api/assistant/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getConversation: (id: string) =>
    requestJson<{
      success: boolean;
      conversation: StylingConversationState;
      recommendedOutfit: OutfitRecommendation | null;
      alternatives?: OutfitRecommendation[];
    }>(`/api/assistant/conversations/${id}`),

  sendConversationMessage: (
    id: string,
    payload: {
      prompt: string;
      occasion?: string | null;
      lat?: number | null;
      lon?: number | null;
      location?: string | null;
      departureHour?: number | null;
      targetDay?: 'today' | 'tomorrow';
    }
  ) =>
    requestJson<ConversationTurnResponse>(
      `/api/assistant/conversations/${id}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  deleteConversation: (id: string) =>
    requestJson<{ success: boolean; message: string }>(
      `/api/assistant/conversations/${id}`,
      { method: 'DELETE' }
    ),

  orchestrateMultiAgent: (payload: {
    prompt: string;
    occasion?: string | null;
    conversationId?: string | null;
    lat?: number | null;
    lon?: number | null;
    location?: string | null;
    departureHour?: number | null;
    targetDay?: 'today' | 'tomorrow';
    preferredLanguage?: string;
    previousLanguage?: string;
  }) =>
    requestJson<MultiAgentOrchestrateResponse>('/api/agents/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  transcribeAssistantAudio: async (
    audioUri: string,
    signal?: AbortSignal,
    preferredLanguage = 'auto'
  ): Promise<{ success: boolean; transcript: string }> => {
    const formData = new FormData();
    if (preferredLanguage && preferredLanguage !== 'auto') {
      formData.append('preferredLanguage', preferredLanguage);
    }

    if (Platform.OS === 'web') {
      const blob = await fetch(audioUri).then((r) => r.blob());
      const sizeCheck = validateRecordedAudioSize(blob.size);
      if (!sizeCheck.ok) {
        throw new Error(sizeCheck.message);
      }
      formData.append('audio', blob, 'voice-prompt.webm');
    } else {
      const audioFile = new File(audioUri);
      const sizeCheck = validateRecordedAudioSize(audioFile.size);
      if (!sizeCheck.ok) {
        throw new Error(sizeCheck.message);
      }

      if (audioFile.type && audioFile.type !== 'application/octet-stream') {
        formData.append('audio', audioFile as unknown as Blob);
      } else {
        formData.append(
          'audio',
          {
            uri: audioFile.uri || audioUri,
            name: audioFile.name || 'voice-prompt.m4a',
            type: inferAudioMimeTypeFromUri(audioUri),
          } as unknown as Blob
        );
      }
    }

    const data = await requestJson<{
      success: boolean;
      transcript: string;
    }>('/api/assistant/transcribe', {
      method: 'POST',
      body: formData,
      signal,
      timeoutMs: 32000,
    });

    const cleanTranscript =
      typeof data?.transcript === 'string' ? data.transcript.trim() : '';
    if (!data?.success || !cleanTranscript) {
      throw new Error(
        'No clear speech was detected. Try speaking again or type your request.'
      );
    }

    return {
      success: true,
      transcript: cleanTranscript,
    };
  },

  // History & Insights
  markOutfitWorn: (payload: {
    outfitId?: string | null;
    outfitTitle: string;
    occasion: string;
    garmentIds: string[];
    notes?: string;
    rating?: number | null;
    reasons?: string[];
  }) =>
    requestJson<{
      success: boolean;
      duplicatePrevented?: boolean;
      message: string;
      historyEntry: WearHistoryEntry;
    }>('/api/history/wear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getWearHistory: () =>
    requestJson<{
      success: boolean;
      count: number;
      history: WearHistoryEntry[];
    }>('/api/history'),

  getWardrobeStats: () =>
    requestJson<{ success: boolean; stats: WardrobeStats }>(
      '/api/history/stats'
    ),

  // On-demand Live Shopping Catalog
  searchShoppingProducts: (
    payload: ShoppingProductsRequest,
    signal?: AbortSignal
  ) =>
    requestJson<ShoppingProductsResponse>('/api/shopping/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
      timeoutMs: 15000,
    }),

  // Profile & Preferences
  getProfile: () =>
    requestJson<{ success: boolean; profile: UserProfile }>('/api/profile'),

  updateProfile: (payload: Partial<UserProfile>) =>
    requestJson<{ success: boolean; message: string; profile: UserProfile }>(
      '/api/profile',
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  resetLearning: () =>
    requestJson<{ success: boolean; message: string; profile: UserProfile }>(
      '/api/profile/reset-learning',
      { method: 'POST' }
    ),

  // Virtual Try-On Studio
  getTryOnConfig: () => requestJson<TryOnConfigResponse>('/api/tryon/config'),

  evaluateTryOnOutfit: (
    payload: {
      garmentIds: string[];
      occasion?: string;
      title?: string;
      location?: string | null;
      lat?: number | null;
      lon?: number | null;
      targetDay?: 'today' | 'tomorrow';
      departureHour?: number | null;
    },
    signal?: AbortSignal
  ) =>
    requestJson<TryOnEvaluateResponse>('/api/tryon/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
      timeoutMs: 20000,
    }),

  createTryOnJob: async (
    payload: {
      modelType: TryOnModelType;
      builtinModelId?: string | null;
      personImageUri: string;
      outfitId?: string | null;
      outfitTitle?: string;
      occasion?: string;
      selectedGarmentIds: string[];
      unownedItems?: TryOnUnownedItem[];
      photoConsentGranted?: boolean;
      fitDisclaimerAccepted?: boolean;
    },
    signal?: AbortSignal
  ): Promise<{ success: boolean; job: TryOnJob }> => {
    const formData = new FormData();
    formData.append('modelType', payload.modelType);
    if (payload.builtinModelId) {
      formData.append('builtinModelId', payload.builtinModelId);
    }
    if (payload.outfitId) {
      formData.append('outfitId', payload.outfitId);
    }
    if (payload.outfitTitle) {
      formData.append('outfitTitle', payload.outfitTitle);
    }
    if (payload.occasion) {
      formData.append('occasion', payload.occasion);
    }
    formData.append(
      'selectedGarmentIds',
      JSON.stringify(payload.selectedGarmentIds)
    );
    if (payload.unownedItems && payload.unownedItems.length > 0) {
      formData.append(
        'unownedItems',
        JSON.stringify(
          payload.unownedItems.map((it) => ({
            tempId: it.tempId,
            name: it.name,
            category: it.category,
            color: it.color,
            imageUrl: it.imageUrl,
          }))
        )
      );
    }
    formData.append(
      'photoConsentGranted',
      String(Boolean(payload.photoConsentGranted))
    );
    formData.append(
      'fitDisclaimerAccepted',
      String(Boolean(payload.fitDisclaimerAccepted))
    );

    const lowerUri = payload.personImageUri.toLowerCase();
    const fileName = lowerUri.endsWith('.png')
      ? 'tryon-person.png'
      : lowerUri.endsWith('.webp')
        ? 'tryon-person.webp'
        : 'tryon-person.jpg';

    let tempCacheFile: File | null = null;
    try {
      if (Platform.OS === 'web') {
        const blob = await fetch(payload.personImageUri).then((r) => r.blob());
        formData.append('personImage', blob, fileName);
      } else if (
        lowerUri.startsWith('http://') ||
        lowerUri.startsWith('https://')
      ) {
        tempCacheFile = new File(Paths.cache, `tryon-${Date.now()}-${fileName}`);
        const downloaded = await File.downloadFileAsync(
          payload.personImageUri,
          tempCacheFile,
          { idempotent: true }
        );
        formData.append('personImage', downloaded as unknown as Blob);
      } else {
        // Native Expo Go path using expo-file-system File (compatible with WinterCG FormData)
        const imageFile = new File(payload.personImageUri);
        formData.append('personImage', imageFile as unknown as Blob);
      }

      return await requestJson<{ success: boolean; job: TryOnJob }>(
        '/api/tryon/jobs',
        {
          method: 'POST',
          body: formData,
          signal,
          timeoutMs: 30000,
        }
      );
    } finally {
      if (tempCacheFile) {
        try {
          tempCacheFile.delete();
        } catch {
          // Best-effort cleanup of temporary downloaded built-in model file
        }
      }
    }
  },

  getTryOnJobStatus: (jobId: string, signal?: AbortSignal) =>
    requestJson<{ success: boolean; job: TryOnJob }>(`/api/tryon/jobs/${jobId}`, {
      signal,
      timeoutMs: 15000,
    }),

  deleteTryOnJob: (jobId: string) =>
    requestJson<{ success: boolean; deleted: boolean }>(
      `/api/tryon/jobs/${jobId}`,
      { method: 'DELETE', timeoutMs: 15000 }
    ),

  resolveProtectedTryOnImageUrl: (relativePath?: string | null) => {
    if (!relativePath) return null;
    if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
      return relativePath;
    }
    return `${API_URL}${relativePath}`;
  },

  getShoppingIntelligenceOverview: (signal?: AbortSignal) =>
    requestJson<ShoppingIntelligenceOverview>('/api/purchases/overview', {
      signal,
      timeoutMs: 15000,
    }),

  addManualPurchase: (payload: {
    retailer: string;
    itemName: string;
    category: string;
    totalAmount: number;
    currency?: string;
    orderDate?: string;
    orderId?: string;
    notes?: string;
  }) =>
    requestJson<{
      purchase: PurchaseRecord;
      action: 'created' | 'updated';
      spending: SpendingAnalysisSummary;
      budget: BudgetIntelligenceSummary;
    }>('/api/purchases/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }),

  deletePurchaseRecord: (recordId: string) =>
    requestJson<{
      deleted: boolean;
      spending: SpendingAnalysisSummary;
      budget: BudgetIntelligenceSummary;
    }>(`/api/purchases/${encodeURIComponent(recordId)}`, {
      method: 'DELETE',
      timeoutMs: 15000,
    }),

  saveMonthlyShoppingBudget: (payload: {
    monthlyBudgetInr: number | null;
    categoryBudgetsInr?: Record<string, number>;
  }) =>
    requestJson<{
      spending: SpendingAnalysisSummary;
      budget: BudgetIntelligenceSummary;
    }>('/api/purchases/budget', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }),

  startGmailPurchaseConnect: () =>
    requestJson<{ authUrl: string; configured: boolean }>(
      '/api/purchases/sources/gmail/connect',
      { method: 'POST', timeoutMs: 15000 }
    ),

  syncGmailPurchases: () =>
    requestJson<{
      syncResult: {
        mode: string;
        importedCount: number;
        updatedCount: number;
        skippedCount: number;
        needsReviewCount: number;
      };
      sources: ShoppingIntelligenceOverview['sources'];
      spending: SpendingAnalysisSummary;
      budget: BudgetIntelligenceSummary;
      purchases: PurchaseRecord[];
    }>('/api/purchases/sources/gmail/sync', {
      method: 'POST',
      timeoutMs: 30000,
    }),

  disconnectGmailPurchases: (deleteRecords = false) =>
    requestJson<{
      disconnected: boolean;
      deletedRecordsCount: number;
      sources: ShoppingIntelligenceOverview['sources'];
      spending: SpendingAnalysisSummary;
      budget: BudgetIntelligenceSummary;
    }>('/api/purchases/sources/gmail/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deleteRecords }),
      timeoutMs: 15000,
    }),

  searchBudgetAwareSales: (payload: {
    query: string;
    category?: string;
    maxBudgetInr?: number | null;
    onlyVerifiedDiscounts?: boolean;
  }) =>
    requestJson<BudgetAwareSalesResponse>('/api/purchases/sales/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 20000,
    }),

  importPurchaseOrder: (payload: {
    retailer: string;
    orderId?: string | null;
    orderDate?: string;
    currency?: string;
    source?: 'retailer_export' | 'gmail' | 'manual';
    extractionConfidence?: 'high' | 'medium' | 'low';
    items: {
      name: string;
      category?: string;
      color?: string;
      brand?: string;
      fabric?: string;
      size?: string;
      imageUrl?: string;
      unitPrice?: number | null;
      quantity?: number;
      sku?: string;
    }[];
  }) =>
    requestJson<{
      success: boolean;
      duplicatePurchase: boolean;
      purchase: PurchaseRecord;
      autoCreatedGarments: Garment[];
      pendingReviewItems: {
        purchaseId: string;
        itemIndex: number;
        name: string;
        missingFields: string[];
      }[];
      skippedDuplicates: { itemIndex: number; name: string }[];
    }>('/api/purchases/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }),

  getPendingWardrobeImports: () =>
    requestJson<{
      success: boolean;
      count: number;
      pendingImports: PendingWardrobeImport[];
    }>('/api/purchases/imports/pending'),

  resolvePendingWardrobeImport: (
    purchaseId: string,
    itemIndex: number,
    payload: {
      action: 'confirm' | 'reject';
      overrides?: {
        name?: string;
        category?: string;
        color?: string;
        brand?: string;
        fabric?: string;
        size?: string;
        imageUrl?: string;
        purchasePrice?: number | null;
      };
    }
  ) =>
    requestJson<{
      success: boolean;
      status: 'confirmed' | 'rejected';
      garment: Garment | null;
      purchase: PurchaseRecord;
    }>(`/api/purchases/imports/${purchaseId}/items/${itemIndex}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      timeoutMs: 15000,
    }),
};


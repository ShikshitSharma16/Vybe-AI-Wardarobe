import { File } from 'expo-file-system';
import { Platform } from 'react-native';

import { API_URL } from '@/config/api';
import {
  AssistantResponse,
  CategoryPrediction,
  ConversationTurnResponse,
  Garment,
  OutfitRecommendation,
  SavedOutfit,
  ShoppingProductsRequest,
  ShoppingProductsResponse,
  StyleCheckEvaluation,
  StylingConversationState,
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
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } =
    options;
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

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      signal: controller.signal,
    });

    const data = await response.json().catch(() => null);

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
    requestJson<{ success: boolean; garment: Garment }>(`/api/garments/${id}`),

  createGarment: (payload: {
    name: string;
    category: string;
    color: string;
    brand?: string;
    style?: string;
    season?: string;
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
        'name' | 'category' | 'color' | 'brand' | 'style' | 'season' | 'notes'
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

  // Uploads & AI prediction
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

  transcribeAssistantAudio: async (
    audioUri: string,
    signal?: AbortSignal
  ): Promise<{ success: boolean; transcript: string }> => {
    const formData = new FormData();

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
};


import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import {
  OutfitRecommendationCard,
  OutfitWearFeedbackPayload,
} from '@/components/vybe/OutfitRecommendationCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ShoppingMissingItemRow } from '@/components/vybe/ShoppingMissingItemRow';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { StyleCheckModal } from '@/components/vybe/StyleCheckModal';
import {
  OCCASIONS,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import {
  AssistantResponse,
  OutfitRecommendation,
  SavedOutfit,
  StyleCheckEvaluation,
  StylingConversationState,
  WeatherContextSummary,
} from '@/types/vybe';
import {
  WeatherLocationFlowState,
  formatWeatherBannerSummary,
  getPublishedProfileLocationSnapshot,
  publishProfileDefaultLocation,
  resolveWeatherLocationFlow,
} from '@/utils/weatherLocation';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
} from '@/utils/todaysPick';
import {
  getAlternativeMissingItemLookupKey,
  getAlternativeOutfitKey,
  getSavedOutfitKey,
  mapSavedOutfitToRecommendation,
  resolveOutfitShoppingPresentation,
} from '@/utils/shopping';
import {
  DEFAULT_VOICE_VAD_CONFIG,
  MAX_CONSECUTIVE_PROVIDER_UNAVAILABLE_RECOVERIES,
  MAX_CONSECUTIVE_TIMEOUT_RECOVERIES,
  MAX_VOICE_RECORDING_MS,
  MIN_VOICE_RECORDING_MS,
  VOICE_PROVIDER_UNAVAILABLE_MESSAGE,
  VOICE_SILENCE_RECOVERY_MESSAGE,
  VOICE_TIMEOUT_RECOVERY_MESSAGE,
  VoiceActivityTracker,
  VoiceCaptureState,
  VoiceSessionState,
  advanceVoiceActivityTracker,
  createVoiceActivityTracker,
  formatRecordingDuration,
  getSafeConversationBadges,
  isProviderUnavailableError,
  isRequestAbortedError,
  isTranscriptionTimeoutError,
  isUnintelligibleSpeechError,
  runVoiceTranscriptionFlow,
  shouldAnnounceSilenceRecovery,
  speakStylistReply,
  waitForVoiceEchoGuard,
} from '@/utils/voiceAssistant';

const VOICE_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
  android: {
    ...RecordingPresets.HIGH_QUALITY.android,
    audioSource: 'voice_communication' as const,
  },
};

type StudioMode = 'generate' | 'assistant' | 'saved';

const ASSISTANT_PRESETS = [
  'What should I wear today?',
  'It is very cold outside. Suggest an outfit.',
  'I have a formal event tomorrow. Choose an outfit for me.',
  'Suggest a smart office outfit in dark colors.',
];

const FOLLOWUP_QUICK_CHIPS = [
  'Suggest another option',
  "What should I add to this outfit for today's weather?",
  'Will this outfit be comfortable in the afternoon?',
  'What am I missing for winter?',
  'Make it more formal',
  'Avoid black',
];

export default function OutfitsScreen() {
  const [mode, setMode] = useState<StudioMode>('generate');
  const [selectedOccasion, setSelectedOccasion] = useState<string>('Casual');
  const [selectedSeason, setSelectedSeason] =
    useState<TodaySeasonOption>('All-Season');
  const selectedSeasonRef = useRef<TodaySeasonOption>('All-Season');
  const hasHydratedProfileSeasonRef = useRef(false);
  const lastSavedProfileSeasonRef = useRef<TodaySeasonOption>('All-Season');
  const hasManualSeasonOverrideRef = useRef(false);

  const [engineMode, setEngineMode] = useState<string>('rule-based');
  const [recommendations, setRecommendations] = useState<OutfitRecommendation[]>(
    []
  );
  const [readinessMessage, setReadinessMessage] = useState<string | null>(null);

  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Assistant state (multi-turn persistent session)
  const [assistantPrompt, setAssistantPrompt] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [assistantResult, setAssistantResult] =
    useState<AssistantResponse | null>(null);
  const [weatherContext, setWeatherContext] =
    useState<WeatherContextSummary | null>(null);
  const [weatherLocationInput, setWeatherLocationInput] = useState('');
  const [weatherStatusNote, setWeatherStatusNote] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const weatherCoordsRef = useRef<{ lat: number | null; lon: number | null }>({
    lat: null,
    lon: null,
  });
  const weatherLocationRef = useRef('');
  const hasHydratedProfileLocationRef = useRef(false);
  const lastConsumedProfileLocVersionRef = useRef(0);
  const weatherLocationFlowRef = useRef<WeatherLocationFlowState>({
    activeLocation: '',
    savedDefaultLocation: '',
    coords: { lat: null, lon: null },
    manualCitySelected: false,
    permissionDenied: false,
    hasAttemptedStartupDetect: false,
  });

  const applyWeatherFlowState = useCallback(
    (nextState: WeatherLocationFlowState) => {
      weatherLocationFlowRef.current = nextState;
      weatherCoordsRef.current = nextState.coords;
      weatherLocationRef.current = nextState.activeLocation;
      setWeatherLocationInput(nextState.activeLocation);
    },
    []
  );
  const [selectedAlternativeIndex, setSelectedAlternativeIndex] = useState<
    number | null
  >(null);
  const [activeConversation, setActiveConversation] =
    useState<StylingConversationState | null>(null);
  const activeConversationIdRef = useRef<string | null>(null);
  const assistantSubmittingRef = useRef(false);
  const threadScrollRef = useRef<ScrollView | null>(null);
  const [failedThumbKeys, setFailedThumbKeys] = useState<
    Record<string, boolean>
  >({});

  // Tap-to-talk & continuous hands-free voice capture & spoken reply state (reuses existing Stylist flow)
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(audioRecorder, 120);
  const [voiceState, setVoiceState] = useState<VoiceCaptureState>('idle');
  const [voiceSessionState, setVoiceSessionState] =
    useState<VoiceSessionState>('idle');
  const [voiceChatActive, setVoiceChatActive] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSpeakingReply, setIsSpeakingReply] = useState(false);
  const recordingPhaseRef = useRef<
    'idle' | 'starting' | 'recording' | 'stopping' | 'transcribing'
  >('idle');
  const recordingStartedAtRef = useRef<number>(0);
  const maxDurationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const echoGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vadTrackerRef = useRef<VoiceActivityTracker | null>(null);
  const voiceChatActiveRef = useRef(false);
  const consecutiveVoiceErrorsRef = useRef(0);
  const voiceCancelledRef = useRef(false);
  const voiceIsRecordingRef = useRef(false);
  const silenceRecoverySpokenRef = useRef(false);
  const timeoutRecoverySpokenRef = useRef(false);
  const providerUnavailableSpokenRef = useRef(false);
  const consecutiveTimeoutErrorsRef = useRef(0);
  const consecutiveProviderUnavailableRef = useRef(0);
  const transcriptionAbortControllerRef = useRef<AbortController | null>(null);
  const inFlightTranscriptionRef = useRef(false);
  const voiceSessionIdRef = useRef<number>(0);
  const modeRef = useRef<StudioMode>(mode);

  useEffect(() => {
    voiceIsRecordingRef.current = voiceState === 'recording';
  }, [voiceState]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  // Style Check modal state (supports linked outfits and standalone photos)
  const [styleCheckVisible, setStyleCheckVisible] = useState(false);
  const [styleCheckOutfit, setStyleCheckOutfit] =
    useState<OutfitRecommendation | null>(null);
  const [styleCheckOccasion, setStyleCheckOccasion] = useState<string>('Casual');
  const [styleCheckPhoto, setStyleCheckPhoto] = useState<string | null>(null);
  const [photoConsentGranted, setPhotoConsentGranted] = useState(false);
  const [nonPersonalImageConfirmed, setNonPersonalImageConfirmed] =
    useState(false);
  const [styleCheckNotes, setStyleCheckNotes] = useState('');
  const [styleCheckLoading, setStyleCheckLoading] = useState(false);
  const [styleCheckError, setStyleCheckError] = useState<string | null>(null);
  const [styleEvaluation, setStyleEvaluation] =
    useState<StyleCheckEvaluation | null>(null);
  const styleCheckSubmittingRef = useRef(false);

  const loadRecommendations = useCallback(
    async (
      occasion: string,
      explicitSeason?: TodaySeasonOption,
      syncProfileSeason = true
    ) => {
      setLoading(true);
      setError(null);
      try {
        let activeSeason = explicitSeason ?? selectedSeasonRef.current;

        if (!explicitSeason && syncProfileSeason) {
          const publishedSnap = getPublishedProfileLocationSnapshot();
          if (
            publishedSnap.version > lastConsumedProfileLocVersionRef.current
          ) {
            lastConsumedProfileLocVersionRef.current = publishedSnap.version;
            const prevFlow = weatherLocationFlowRef.current;
            const nextSaved = publishedSnap.defaultLocation;
            const nextActive =
              !prevFlow.manualCitySelected && nextSaved
                ? nextSaved
                : prevFlow.activeLocation;
            applyWeatherFlowState({
              ...prevFlow,
              savedDefaultLocation: nextSaved,
              activeLocation: nextActive,
              coords: nextSaved !== prevFlow.savedDefaultLocation ? { lat: null, lon: null } : prevFlow.coords,
            });
          }

          try {
            const profileRes = await vybeApi.getProfile();
            const savedSeason = resolveInitialTodaySeason(
              profileRes.profile?.preferredSeason
            );
            const profileSeasonChanged =
              hasHydratedProfileSeasonRef.current &&
              savedSeason !== lastSavedProfileSeasonRef.current;

            if (!hasHydratedProfileSeasonRef.current) {
              if (!hasManualSeasonOverrideRef.current) {
                activeSeason = savedSeason;
                selectedSeasonRef.current = savedSeason;
                setSelectedSeason(savedSeason);
              }
              hasHydratedProfileSeasonRef.current = true;
            } else if (profileSeasonChanged) {
              activeSeason = savedSeason;
              hasManualSeasonOverrideRef.current = false;
              selectedSeasonRef.current = savedSeason;
              setSelectedSeason(savedSeason);
            }

            hasHydratedProfileLocationRef.current = true;
            const profileCity =
              profileRes.profile?.defaultLocation?.trim() || '';
            const prevFlow = weatherLocationFlowRef.current;
            if (
              profileCity !== prevFlow.savedDefaultLocation ||
              (!prevFlow.activeLocation && profileCity)
            ) {
              const nextActive =
                !prevFlow.manualCitySelected && profileCity
                  ? profileCity
                  : prevFlow.activeLocation;
              applyWeatherFlowState({
                ...prevFlow,
                savedDefaultLocation: profileCity,
                activeLocation: nextActive,
              });
            }
            lastSavedProfileSeasonRef.current = savedSeason;
          } catch {
            // Keep existing or default season if profile sync fails transiently
          }
        }

        const res = await vybeApi.recommendOutfits(
          occasion,
          6,
          resolveSeasonQueryParam(activeSeason),
          {
            lat: weatherCoordsRef.current.lat,
            lon: weatherCoordsRef.current.lon,
            location: weatherLocationRef.current || null,
          }
        );
        if (res.weather) {
          setWeatherContext(res.weather);
          setWeatherStatusNote(null);
        }
        setRecommendations(res.outfits);
        setEngineMode(res.engineMode);
        setReadinessMessage(res.message || null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to generate outfits.'
        );
      } finally {
        setLoading(false);
      }
    },
    [applyWeatherFlowState]
  );

  const loadSaved = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getSavedOutfits();
      setSavedOutfits(res.outfits);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load saved outfits.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadActiveConversation = useCallback(async () => {
    try {
      const targetId = activeConversationIdRef.current;
      let conv: StylingConversationState | null = null;
      let hydratedOutfit: OutfitRecommendation | null = null;
      let hydratedAlternatives: OutfitRecommendation[] | null = null;

      if (targetId) {
        try {
          const detail = await vybeApi.getConversation(targetId);
          conv = detail.conversation;
          hydratedOutfit = detail.recommendedOutfit;
          hydratedAlternatives = detail.alternatives ?? null;
        } catch {
          conv = null;
        }
      }

      if (!conv) {
        const list = await vybeApi.getConversations();
        const latest = list.conversations?.[0];
        if (latest?._id) {
          const detail = await vybeApi.getConversation(latest._id);
          conv = detail.conversation;
          hydratedOutfit = detail.recommendedOutfit;
          hydratedAlternatives = detail.alternatives ?? null;
        }
      }

      if (conv) {
        const convChanged = activeConversationIdRef.current !== conv._id;
        activeConversationIdRef.current = conv._id;
        setActiveConversation(conv);
        if (convChanged) {
          setSelectedAlternativeIndex(null);
        } else if (
          hydratedAlternatives &&
          hydratedAlternatives.length > 0
        ) {
          setSelectedAlternativeIndex((prevIdx) =>
            prevIdx !== null && prevIdx < hydratedAlternatives.length
              ? prevIdx
              : null
          );
        }
        const lastAssistantMsg = [...(conv.messages || [])]
          .reverse()
          .find((m) => m.role === 'assistant');
        setAssistantResult((prev) => ({
          success: true,
          mode: 'multi-turn-deterministic-assistant',
          intent: {
            occasion:
              typeof conv.currentOccasion === 'string'
                ? conv.currentOccasion
                : '',
            colorHint: conv.constraints?.preferredColors?.[0] || null,
            seasonHint: conv.currentSeason || null,
            timeContext: null,
          },
          reply: lastAssistantMsg?.text || prev?.reply || '',
          recommendedOutfit: hydratedOutfit ?? prev?.recommendedOutfit ?? null,
          alternatives: hydratedAlternatives ?? prev?.alternatives ?? [],
        }));
      }
    } catch {
      // Keep assistant usable even if conversation sync is offline
    }
  }, []);

  const refreshLiveWeather = useCallback(
    async ({
      manualCity,
      locationMode = 'refresh',
    }: {
      manualCity?: string;
      locationMode?: 'startup' | 'refresh' | 'redetect' | 'manual';
    } = {}) => {
      setWeatherLoading(true);
      setWeatherStatusNote(null);
      try {
        let currentFlow = {
          ...weatherLocationFlowRef.current,
          coords: { ...weatherLocationFlowRef.current.coords },
        };

        const publishedSnap = getPublishedProfileLocationSnapshot();
        if (publishedSnap.version > lastConsumedProfileLocVersionRef.current) {
          lastConsumedProfileLocVersionRef.current = publishedSnap.version;
          const nextSaved = publishedSnap.defaultLocation;
          currentFlow = {
            ...currentFlow,
            savedDefaultLocation: nextSaved,
            activeLocation:
              !currentFlow.manualCitySelected && nextSaved
                ? nextSaved
                : currentFlow.activeLocation,
          };
        }

        if (!hasHydratedProfileLocationRef.current) {
          const profileRes = await vybeApi.getProfile().catch(() => null);
          hasHydratedProfileLocationRef.current = true;
          const savedCity = profileRes?.profile?.defaultLocation?.trim() || '';
          if (savedCity) {
            currentFlow = {
              ...currentFlow,
              savedDefaultLocation: savedCity,
              activeLocation: currentFlow.activeLocation || savedCity,
            };
          }
        }

        const effectiveMode =
          manualCity !== undefined ? 'manual' : locationMode;

        const confirmOverwrite = (
          currentCity: string,
          detectedCity: string
        ): Promise<boolean> => {
          if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
            return Promise.resolve(
              globalThis.confirm(
                `Replace selected city "${currentCity}" with detected location "${detectedCity}"?`
              )
            );
          }
          return new Promise((resolve) => {
            Alert.alert(
              'Update Saved City?',
              `Replace your selected city "${currentCity}" with detected location "${detectedCity}"?`,
              [
                {
                  text: 'Keep Current',
                  style: 'cancel',
                  onPress: () => resolve(false),
                },
                {
                  text: 'Use Detected',
                  onPress: () => resolve(true),
                },
              ]
            );
          });
        };

        const outcome = await resolveWeatherLocationFlow({
          mode: effectiveMode,
          state: currentFlow,
          manualCity,
          fetchWeather: (params) => vybeApi.getCurrentWeather(params),
          saveDefaultLocation: async (city: string) => {
            await vybeApi.updateProfile({ defaultLocation: city });
            hasHydratedProfileLocationRef.current = true;
            publishProfileDefaultLocation(city);
            lastConsumedProfileLocVersionRef.current =
              getPublishedProfileLocationSnapshot().version;
          },
          confirmOverwrite,
        });

        applyWeatherFlowState(outcome.nextState);
        setWeatherContext(outcome.weather);
        setWeatherStatusNote(outcome.statusNote);
      } catch {
        setWeatherStatusNote(
          'Live weather unavailable right now. Wardrobe styling remains active.'
        );
      } finally {
        setWeatherLoading(false);
      }
    },
    [applyWeatherFlowState]
  );

  useFocusEffect(
    useCallback(() => {
      if (mode === 'generate') {
        void loadRecommendations(selectedOccasion);
      } else if (mode === 'saved') {
        void loadSaved();
      } else if (mode === 'assistant') {
        if (!voiceChatActiveRef.current) {
          void loadActiveConversation();
        }
        void refreshLiveWeather({ locationMode: 'startup' });
      }
    }, [
      mode,
      selectedOccasion,
      loadRecommendations,
      loadSaved,
      loadActiveConversation,
      refreshLiveWeather,
    ])
  );

  useEffect(() => {
    const count = activeConversation?.messages?.length ?? 0;
    if (mode === 'assistant' && count > 0) {
      const timer = setTimeout(() => {
        threadScrollRef.current?.scrollToEnd({ animated: true });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [mode, activeConversation?.messages?.length]);

  const handleOccasionChange = (occasion: string) => {
    setSelectedOccasion(occasion);
    if (mode === 'generate') {
      void loadRecommendations(occasion, selectedSeasonRef.current, false);
    }
  };

  const handleSeasonChange = (seasonValue: string) => {
    const nextSeason = resolveInitialTodaySeason(seasonValue);
    hasManualSeasonOverrideRef.current = true;
    selectedSeasonRef.current = nextSeason;
    setSelectedSeason(nextSeason);
    if (mode === 'generate') {
      void loadRecommendations(selectedOccasion, nextSeason, false);
    }
  };

  const handleSaveOutfit = async (
    outfit: OutfitRecommendation,
    key: string
  ) => {
    try {
      setBusyKey(`${key}-save`);
      await vybeApi.saveOutfit(outfit);
      Alert.alert('Saved', 'Look saved to your collection!');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not save outfit.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleMarkWorn = async (
    outfit: OutfitRecommendation,
    key: string,
    savedId?: string,
    wearFeedback?: OutfitWearFeedbackPayload
  ) => {
    try {
      setBusyKey(`${key}-wear`);
      const res = await vybeApi.markOutfitWorn({
        outfitId: savedId || null,
        outfitTitle: outfit.title,
        occasion: outfit.occasion,
        garmentIds: outfit.items.map((i) => i.garment._id),
        rating: wearFeedback?.rating ?? null,
        reasons: wearFeedback?.reasons ?? [],
      });
      Alert.alert(
        res.duplicatePrevented ? 'Already Logged' : 'Logged!',
        res.message
      );
      if (!res.duplicatePrevented) {
        if (mode === 'generate') {
          void loadRecommendations(
            selectedOccasion,
            selectedSeasonRef.current,
            false
          );
        } else if (mode === 'saved') {
          void loadSaved();
        }
      }
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not log worn outfit.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleFeedback = async (
    outfit: OutfitRecommendation,
    action: 'accepted' | 'rejected',
    key: string
  ) => {
    try {
      setBusyKey(`${key}-feedback`);
      const res = await vybeApi.submitOutfitFeedback({
        garmentIds: outfit.items.map((i) => i.garment._id),
        occasion: outfit.occasion,
        action,
        rating: action === 'accepted' ? 5 : 2,
      });
      Alert.alert('Preference Saved', res.message);
      if (action === 'rejected' && mode === 'generate') {
        void loadRecommendations(
          selectedOccasion,
          selectedSeasonRef.current,
          false
        );
      } else if (action === 'rejected' && mode === 'assistant') {
        void loadActiveConversation();
      }
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not record feedback.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRateFeedback = async (
    outfit: OutfitRecommendation,
    payload: { rating: number; reasons: string[] },
    key: string,
    outfitId?: string
  ): Promise<string> => {
    try {
      setBusyKey(`${key}-rate`);
      const res = await vybeApi.submitOutfitFeedback({
        outfitId: outfitId || null,
        garmentIds: outfit.items.map((i) => i.garment._id),
        occasion: outfit.occasion,
        action: 'rated',
        rating: payload.rating,
        reasons: payload.reasons,
      });
      return res.message;
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartNewConversation = async () => {
    const prevId = activeConversationIdRef.current || activeConversation?._id;
    voiceChatActiveRef.current = false;
    setVoiceChatActive(false);
    vadTrackerRef.current = null;
    voiceSessionIdRef.current += 1;
    void Speech.stop().catch(() => {});
    setIsSpeakingReply(false);
    setVoiceSessionState('idle');
    activeConversationIdRef.current = null;
    setActiveConversation(null);
    setAssistantResult(null);
    setSelectedAlternativeIndex(null);
    setAssistantError(null);
    setVoiceError(null);
    setAssistantPrompt('');
    if (prevId) {
      try {
        await vybeApi.deleteConversation(prevId);
      } catch {
        // Local reset still lets the user start a clean conversation
      }
    }
  };

  const askAssistantRef = useRef<
    (customPrompt?: string, explicitOccasion?: string) => Promise<string | null>
  >(async () => null);
  const stopAndTranscribeRef = useRef<() => Promise<void>>(async () => {});
  const discardSilentRecordingRef = useRef<() => Promise<void>>(async () => {});
  const startVoiceRecordingRef = useRef<
    (options?: { continuous?: boolean }) => Promise<void>
  >(async () => {});
  const handleScreenLeaveRef = useRef<() => Promise<void>>(async () => {});

  const clearRecordingTimer = useCallback(() => {
    if (maxDurationTimerRef.current) {
      clearTimeout(maxDurationTimerRef.current);
      maxDurationTimerRef.current = null;
    }
    if (echoGuardTimerRef.current) {
      clearTimeout(echoGuardTimerRef.current);
      echoGuardTimerRef.current = null;
    }
  }, []);

  const isSpeakingRef = useRef(false);

  const stopAssistantSpeech = useCallback(async () => {
    isSpeakingRef.current = false;
    await Speech.stop().catch(() => {});
    setIsSpeakingReply(false);
  }, []);

  const cleanupTempVoiceFile = useCallback(async (uri: string | null | undefined) => {
    const cleanUri = typeof uri === 'string' ? uri.trim() : '';
    if (!cleanUri || Platform.OS === 'web') return;
    try {
      const tempFile = new File(cleanUri);
      if (tempFile.exists) {
        tempFile.delete();
      }
    } catch {
      // Ignore cleanup errors on OS temp directory
    }
  }, []);

  const inspectTempVoiceFileSize = useCallback(async (uri: string): Promise<number> => {
    if (Platform.OS === 'web') {
      const blob = await fetch(uri).then((r) => r.blob());
      return blob.size;
    }
    const audioFile = new File(uri);
    return audioFile.exists ? audioFile.size : 0;
  }, []);

  const cancelVoiceRecording = useCallback(async () => {
    voiceSessionIdRef.current += 1;
    voiceCancelledRef.current = true;
    vadTrackerRef.current = null;
    clearRecordingTimer();
    transcriptionAbortControllerRef.current?.abort();
    transcriptionAbortControllerRef.current = null;
    await stopAssistantSpeech();

    const wasActive =
      recordingPhaseRef.current === 'recording' ||
      recordingPhaseRef.current === 'starting' ||
      voiceIsRecordingRef.current ||
      audioRecorder.isRecording;

    if (!wasActive) {
      if (recordingPhaseRef.current !== 'transcribing') {
        recordingPhaseRef.current = 'idle';
      }
      setVoiceState('idle');
      if (!voiceChatActiveRef.current) {
        setVoiceSessionState('idle');
      }
      setVoiceError(null);
      return;
    }

    recordingPhaseRef.current = 'stopping';
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      await cleanupTempVoiceFile(audioRecorder.uri);
      setVoiceState('idle');
      if (!voiceChatActiveRef.current) {
        setVoiceSessionState('idle');
      }
      setVoiceError(null);
    } catch {
      setVoiceState('idle');
    } finally {
      recordingStartedAtRef.current = 0;
      recordingPhaseRef.current = 'idle';
    }
  }, [audioRecorder, cleanupTempVoiceFile, clearRecordingTimer, stopAssistantSpeech]);

  const scheduleContinuousRearm = useCallback(async (sessionId: number) => {
    const canRearm = await waitForVoiceEchoGuard({
      durationMs: DEFAULT_VOICE_VAD_CONFIG.postSpeechEchoGuardMs,
      shouldAbort: () =>
        !voiceChatActiveRef.current ||
        voiceCancelledRef.current ||
        voiceSessionIdRef.current !== sessionId ||
        modeRef.current !== 'assistant',
    });
    if (
      canRearm &&
      recordingPhaseRef.current === 'idle' &&
      !assistantSubmittingRef.current &&
      !isSpeakingRef.current
    ) {
      void startVoiceRecordingRef.current({ continuous: true });
    }
  }, []);

  const recoverVoiceListeningPrompt = useCallback(
    async ({
      sessionId,
      message,
      spokenRef,
    }: {
      sessionId: number;
      message: string;
      spokenRef: { current: boolean };
    }) => {
      if (
        !voiceChatActiveRef.current ||
        voiceCancelledRef.current ||
        voiceSessionIdRef.current !== sessionId ||
        modeRef.current !== 'assistant'
      ) {
        return;
      }

      setVoiceState('idle');
      setVoiceError(message);

      if (
        !shouldAnnounceSilenceRecovery({
          alreadyAnnounced: spokenRef.current,
          sessionActive: voiceChatActiveRef.current,
        })
      ) {
        setVoiceSessionState('idle');
        await scheduleContinuousRearm(sessionId);
        return;
      }

      spokenRef.current = true;
      isSpeakingRef.current = true;
      setVoiceSessionState('speaking');

      await speakStylistReply({
        replyText: message,
        speechDriver: Speech,
        onSpeakingChange: (speaking) => {
          isSpeakingRef.current = speaking;
          setIsSpeakingReply(speaking);
        },
        onSpeechError: () => {
          isSpeakingRef.current = false;
          if (
            voiceChatActiveRef.current &&
            !voiceCancelledRef.current &&
            voiceSessionIdRef.current === sessionId &&
            modeRef.current === 'assistant'
          ) {
            setVoiceSessionState('idle');
            void scheduleContinuousRearm(sessionId);
          }
        },
        onComplete: (outcome) => {
          isSpeakingRef.current = false;
          if (
            outcome === 'done' &&
            voiceChatActiveRef.current &&
            !voiceCancelledRef.current &&
            voiceSessionIdRef.current === sessionId &&
            modeRef.current === 'assistant'
          ) {
            void scheduleContinuousRearm(sessionId);
          } else if (!voiceChatActiveRef.current && outcome !== 'error') {
            setVoiceSessionState((prev) =>
              prev === 'speaking' ? 'idle' : prev
            );
          }
        },
      });
    },
    [scheduleContinuousRearm]
  );

  const recoverFromSilenceOrUnintelligible = useCallback(
    async (sessionId: number) => {
      await recoverVoiceListeningPrompt({
        sessionId,
        message: VOICE_SILENCE_RECOVERY_MESSAGE,
        spokenRef: silenceRecoverySpokenRef,
      });
    },
    [recoverVoiceListeningPrompt]
  );

  const recoverFromTranscriptionTimeout = useCallback(
    async (sessionId: number) => {
      await recoverVoiceListeningPrompt({
        sessionId,
        message: VOICE_TIMEOUT_RECOVERY_MESSAGE,
        spokenRef: timeoutRecoverySpokenRef,
      });
    },
    [recoverVoiceListeningPrompt]
  );

  const recoverFromProviderUnavailable = useCallback(
    async (sessionId: number) => {
      await recoverVoiceListeningPrompt({
        sessionId,
        message: VOICE_PROVIDER_UNAVAILABLE_MESSAGE,
        spokenRef: providerUnavailableSpokenRef,
      });
    },
    [recoverVoiceListeningPrompt]
  );

  const discardSilentVoiceClip = useCallback(async () => {
    if (recordingPhaseRef.current !== 'recording') return;
    recordingPhaseRef.current = 'stopping';
    vadTrackerRef.current = null;
    clearRecordingTimer();

    const sessionId = voiceSessionIdRef.current;
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      await cleanupTempVoiceFile(audioRecorder.uri);
      setVoiceState('idle');
    } catch {
      setVoiceState('idle');
    } finally {
      recordingStartedAtRef.current = 0;
      recordingPhaseRef.current = 'idle';
    }

    await recoverFromSilenceOrUnintelligible(sessionId);
  }, [
    audioRecorder,
    cleanupTempVoiceFile,
    clearRecordingTimer,
    recoverFromSilenceOrUnintelligible,
  ]);

  const stopAndTranscribeVoice = useCallback(async () => {
    if (recordingPhaseRef.current !== 'recording' || inFlightTranscriptionRef.current) {
      return;
    }
    recordingPhaseRef.current = 'stopping';
    vadTrackerRef.current = null;
    clearRecordingTimer();

    const sessionId = voiceSessionIdRef.current;
    const elapsedMs =
      recordingStartedAtRef.current > 0
        ? Date.now() - recordingStartedAtRef.current
        : 0;

    let shouldRearmAfterStop = false;
    let shouldRecoverSilence = false;
    let shouldRecoverTimeout = false;
    let shouldRecoverProviderUnavailable = false;
    const abortController = new AbortController();

    try {
      await audioRecorder.stop();
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});

      const recordingUri = audioRecorder.uri;
      if (voiceCancelledRef.current || voiceSessionIdRef.current !== sessionId) {
        await cleanupTempVoiceFile(recordingUri);
        setVoiceState('idle');
        return;
      }

      if (elapsedMs < MIN_VOICE_RECORDING_MS) {
        await cleanupTempVoiceFile(recordingUri);
        if (voiceChatActiveRef.current) {
          setVoiceState('idle');
          shouldRearmAfterStop = true;
          return;
        }
        setVoiceState('error');
        setVoiceSessionState('error');
        setVoiceError(
          'Recording was too short. Please speak clearly and try again.'
        );
        return;
      }

      inFlightTranscriptionRef.current = true;
      transcriptionAbortControllerRef.current = abortController;
      recordingPhaseRef.current = 'transcribing';
      setVoiceSessionState('processing');
      await runVoiceTranscriptionFlow({
        uri: recordingUri,
        durationMillis: elapsedMs,
        inspectAudioFileSize: inspectTempVoiceFileSize,
        uploadAudio: (uri) =>
          vybeApi.transcribeAssistantAudio(uri, abortController.signal),
        onTranscriptReady: async (transcript) => {
          if (voiceCancelledRef.current || voiceSessionIdRef.current !== sessionId) {
            return;
          }
          consecutiveVoiceErrorsRef.current = 0;
          consecutiveTimeoutErrorsRef.current = 0;
          consecutiveProviderUnavailableRef.current = 0;
          silenceRecoverySpokenRef.current = false;
          timeoutRecoverySpokenRef.current = false;
          providerUnavailableSpokenRef.current = false;
          setVoiceError(null);
          setAssistantPrompt(transcript);
          const replyText = await askAssistantRef.current(transcript);
          if (
            replyText &&
            !voiceCancelledRef.current &&
            voiceSessionIdRef.current === sessionId &&
            modeRef.current === 'assistant'
          ) {
            isSpeakingRef.current = true;
            setVoiceSessionState('speaking');
            await speakStylistReply({
              replyText,
              speechDriver: Speech,
              onSpeakingChange: (speaking) => {
                isSpeakingRef.current = speaking;
                setIsSpeakingReply(speaking);
              },
              onSpeechError: () => {
                isSpeakingRef.current = false;
                voiceChatActiveRef.current = false;
                setVoiceChatActive(false);
                setVoiceSessionState('error');
                setVoiceError(
                  'Spoken playback failed on this device. Your text reply is above.'
                );
              },
              onComplete: (outcome) => {
                isSpeakingRef.current = false;
                if (
                  outcome === 'done' &&
                  voiceChatActiveRef.current &&
                  !voiceCancelledRef.current &&
                  voiceSessionIdRef.current === sessionId &&
                  modeRef.current === 'assistant'
                ) {
                  void waitForVoiceEchoGuard({
                    durationMs: DEFAULT_VOICE_VAD_CONFIG.postSpeechEchoGuardMs,
                    shouldAbort: () =>
                      !voiceChatActiveRef.current ||
                      voiceCancelledRef.current ||
                      voiceSessionIdRef.current !== sessionId ||
                      modeRef.current !== 'assistant',
                  }).then((shouldListen) => {
                    if (
                      shouldListen &&
                      recordingPhaseRef.current === 'idle' &&
                      !assistantSubmittingRef.current &&
                      !isSpeakingRef.current
                    ) {
                      void startVoiceRecordingRef.current({ continuous: true });
                    }
                  });
                } else if (!voiceChatActiveRef.current && outcome !== 'error') {
                  setVoiceSessionState((prev) =>
                    prev === 'speaking' ? 'idle' : prev
                  );
                }
              },
            });
          } else if (
            voiceChatActiveRef.current &&
            !voiceCancelledRef.current &&
            voiceSessionIdRef.current === sessionId &&
            modeRef.current === 'assistant'
          ) {
            setVoiceSessionState('idle');
            shouldRearmAfterStop = true;
          } else {
            setVoiceSessionState('idle');
          }
        },
        deleteTempFile: cleanupTempVoiceFile,
        onStateChange: setVoiceState,
      });
    } catch (err) {
      if (
        voiceCancelledRef.current ||
        voiceSessionIdRef.current !== sessionId ||
        isRequestAbortedError(err)
      ) {
        setVoiceState('idle');
        if (!voiceChatActiveRef.current) {
          setVoiceSessionState('idle');
        }
      } else if (
        voiceChatActiveRef.current &&
        modeRef.current === 'assistant' &&
        isUnintelligibleSpeechError(err)
      ) {
        shouldRecoverSilence = true;
      } else if (
        voiceChatActiveRef.current &&
        modeRef.current === 'assistant' &&
        isProviderUnavailableError(err) &&
        consecutiveProviderUnavailableRef.current <
          MAX_CONSECUTIVE_PROVIDER_UNAVAILABLE_RECOVERIES
      ) {
        consecutiveProviderUnavailableRef.current += 1;
        shouldRecoverProviderUnavailable = true;
      } else if (
        voiceChatActiveRef.current &&
        modeRef.current === 'assistant' &&
        isTranscriptionTimeoutError(err) &&
        consecutiveTimeoutErrorsRef.current < MAX_CONSECUTIVE_TIMEOUT_RECOVERIES
      ) {
        consecutiveTimeoutErrorsRef.current += 1;
        shouldRecoverTimeout = true;
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not transcribe voice note. Please try again or type below.';
        consecutiveVoiceErrorsRef.current += 1;
        voiceChatActiveRef.current = false;
        setVoiceChatActive(false);
        setVoiceState('error');
        setVoiceSessionState('error');
        setVoiceError(msg);
      }
    } finally {
      if (transcriptionAbortControllerRef.current === abortController) {
        transcriptionAbortControllerRef.current = null;
      }
      inFlightTranscriptionRef.current = false;
      recordingStartedAtRef.current = 0;
      recordingPhaseRef.current = 'idle';
    }

    if (shouldRecoverSilence) {
      await recoverFromSilenceOrUnintelligible(sessionId);
    } else if (shouldRecoverProviderUnavailable) {
      await recoverFromProviderUnavailable(sessionId);
    } else if (shouldRecoverTimeout) {
      await recoverFromTranscriptionTimeout(sessionId);
    } else if (shouldRearmAfterStop) {
      await scheduleContinuousRearm(sessionId);
    }
  }, [
    audioRecorder,
    cleanupTempVoiceFile,
    clearRecordingTimer,
    inspectTempVoiceFileSize,
    recoverFromProviderUnavailable,
    recoverFromSilenceOrUnintelligible,
    recoverFromTranscriptionTimeout,
    scheduleContinuousRearm,
  ]);

  const startVoiceRecording = useCallback(
    async ({ continuous = false }: { continuous?: boolean } = {}) => {
      if (
        recordingPhaseRef.current !== 'idle' ||
        assistantSubmittingRef.current ||
        isSpeakingRef.current
      ) {
        return;
      }
      if (continuous && (!voiceChatActiveRef.current || modeRef.current !== 'assistant')) {
        return;
      }

      const sessionId = ++voiceSessionIdRef.current;
      recordingPhaseRef.current = 'starting';
      voiceCancelledRef.current = false;
      vadTrackerRef.current = null;
      clearRecordingTimer();
      setVoiceError((prev) =>
        (silenceRecoverySpokenRef.current &&
          prev === VOICE_SILENCE_RECOVERY_MESSAGE) ||
        (providerUnavailableSpokenRef.current &&
          prev === VOICE_PROVIDER_UNAVAILABLE_MESSAGE) ||
        (timeoutRecoverySpokenRef.current &&
          prev === VOICE_TIMEOUT_RECOVERY_MESSAGE)
          ? prev
          : null
      );

      try {
        await stopAssistantSpeech();

        const permission = await requestRecordingPermissionsAsync();
        if (voiceCancelledRef.current || voiceSessionIdRef.current !== sessionId) {
          recordingPhaseRef.current = 'idle';
          setVoiceState('idle');
          return;
        }
        if (!permission?.granted) {
          voiceChatActiveRef.current = false;
          setVoiceChatActive(false);
          recordingPhaseRef.current = 'idle';
          setVoiceState('error');
          setVoiceSessionState('error');
          setVoiceError(
            'Microphone permission is required for voice input. Grant access in settings or type your request.'
          );
          return;
        }

        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        if (voiceCancelledRef.current || voiceSessionIdRef.current !== sessionId) {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          }).catch(() => {});
          recordingPhaseRef.current = 'idle';
          setVoiceState('idle');
          return;
        }

        await audioRecorder.prepareToRecordAsync();
        if (voiceCancelledRef.current || voiceSessionIdRef.current !== sessionId) {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          }).catch(() => {});
          recordingPhaseRef.current = 'idle';
          setVoiceState('idle');
          return;
        }

        const startedAtMs = Date.now();
        if (continuous) {
          vadTrackerRef.current = createVoiceActivityTracker(
            startedAtMs,
            DEFAULT_VOICE_VAD_CONFIG
          );
        }

        audioRecorder.record();
        recordingStartedAtRef.current = startedAtMs;
        recordingPhaseRef.current = 'recording';
        setVoiceState('recording');
        setVoiceSessionState('listening');

        maxDurationTimerRef.current = setTimeout(() => {
          if (recordingPhaseRef.current === 'recording') {
            void stopAndTranscribeRef.current();
          }
        }, MAX_VOICE_RECORDING_MS);
      } catch {
        clearRecordingTimer();
        vadTrackerRef.current = null;
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        }).catch(() => {});
        recordingStartedAtRef.current = 0;
        recordingPhaseRef.current = 'idle';
        voiceChatActiveRef.current = false;
        setVoiceChatActive(false);
        setVoiceState('error');
        setVoiceSessionState('error');
        setVoiceError(
          'Could not start microphone recording. Check device audio access or type below.'
        );
      }
    },
    [audioRecorder, clearRecordingTimer, stopAssistantSpeech]
  );

  const startVoiceChatSession = useCallback(async () => {
    if (
      recordingPhaseRef.current !== 'idle' ||
      assistantSubmittingRef.current ||
      assistantLoading
    ) {
      return;
    }
    await stopAssistantSpeech();
    consecutiveVoiceErrorsRef.current = 0;
    consecutiveTimeoutErrorsRef.current = 0;
    consecutiveProviderUnavailableRef.current = 0;
    silenceRecoverySpokenRef.current = false;
    timeoutRecoverySpokenRef.current = false;
    providerUnavailableSpokenRef.current = false;
    voiceCancelledRef.current = false;
    voiceChatActiveRef.current = true;
    setVoiceChatActive(true);
    setVoiceError(null);
    await startVoiceRecording({ continuous: true });
  }, [assistantLoading, startVoiceRecording, stopAssistantSpeech]);

  const interruptVoiceResponse = useCallback(async () => {
    const interruptSessionId = ++voiceSessionIdRef.current;
    silenceRecoverySpokenRef.current = false;
    timeoutRecoverySpokenRef.current = false;
    providerUnavailableSpokenRef.current = false;
    consecutiveTimeoutErrorsRef.current = 0;
    consecutiveProviderUnavailableRef.current = 0;
    voiceCancelledRef.current = false;
    clearRecordingTimer();
    transcriptionAbortControllerRef.current?.abort();
    transcriptionAbortControllerRef.current = null;
    await stopAssistantSpeech();

    if (
      recordingPhaseRef.current === 'recording' ||
      recordingPhaseRef.current === 'starting' ||
      audioRecorder.isRecording
    ) {
      recordingPhaseRef.current = 'stopping';
      try {
        await audioRecorder.stop();
        await setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
        }).catch(() => {});
        await cleanupTempVoiceFile(audioRecorder.uri);
      } catch {
        // Ignore cleanup failure during interrupt reset
      } finally {
        recordingStartedAtRef.current = 0;
        recordingPhaseRef.current = 'idle';
      }
    }

    voiceChatActiveRef.current = true;
    setVoiceChatActive(true);
    setVoiceError(null);

    const canListen = await waitForVoiceEchoGuard({
      durationMs: DEFAULT_VOICE_VAD_CONFIG.postSpeechEchoGuardMs,
      shouldAbort: () =>
        !voiceChatActiveRef.current ||
        voiceCancelledRef.current ||
        voiceSessionIdRef.current !== interruptSessionId ||
        modeRef.current !== 'assistant',
    });
    if (canListen && recordingPhaseRef.current === 'idle' && !isSpeakingRef.current) {
      void startVoiceRecordingRef.current({ continuous: true });
    }
  }, [audioRecorder, cleanupTempVoiceFile, clearRecordingTimer, stopAssistantSpeech]);

  const endVoiceChatSession = useCallback(async () => {
    voiceChatActiveRef.current = false;
    silenceRecoverySpokenRef.current = false;
    timeoutRecoverySpokenRef.current = false;
    providerUnavailableSpokenRef.current = false;
    consecutiveTimeoutErrorsRef.current = 0;
    consecutiveProviderUnavailableRef.current = 0;
    setVoiceChatActive(false);
    vadTrackerRef.current = null;
    await cancelVoiceRecording();
    setVoiceSessionState('stopped');
  }, [cancelVoiceRecording]);

  const toggleVoiceChatSession = useCallback(async () => {
    if (voiceChatActiveRef.current) {
      await endVoiceChatSession();
      return;
    }
    await startVoiceChatSession();
  }, [endVoiceChatSession, startVoiceChatSession]);

  useEffect(() => {
    stopAndTranscribeRef.current = stopAndTranscribeVoice;
  }, [stopAndTranscribeVoice]);

  useEffect(() => {
    discardSilentRecordingRef.current = discardSilentVoiceClip;
  }, [discardSilentVoiceClip]);

  useEffect(() => {
    startVoiceRecordingRef.current = startVoiceRecording;
  }, [startVoiceRecording]);

  useEffect(() => {
    if (
      !voiceChatActiveRef.current ||
      recordingPhaseRef.current !== 'recording' ||
      !recorderState.isRecording ||
      !vadTrackerRef.current
    ) {
      return;
    }

    const decision = advanceVoiceActivityTracker(
      vadTrackerRef.current,
      {
        meteringDb: recorderState.metering,
        nowMs: Date.now(),
      },
      DEFAULT_VOICE_VAD_CONFIG
    );
    vadTrackerRef.current = decision.tracker;

    if (decision.action === 'commit_utterance') {
      vadTrackerRef.current = null;
      void stopAndTranscribeRef.current();
    } else if (decision.action === 'discard_silent') {
      vadTrackerRef.current = null;
      void discardSilentRecordingRef.current();
    }
  }, [recorderState.isRecording, recorderState.metering, recorderState.durationMillis]);

  useEffect(() => {
    handleScreenLeaveRef.current = async () => {
      voiceChatActiveRef.current = false;
      setVoiceChatActive(false);
      vadTrackerRef.current = null;
      clearRecordingTimer();
      await stopAssistantSpeech();
      if (
        recordingPhaseRef.current === 'recording' ||
        recordingPhaseRef.current === 'starting' ||
        voiceIsRecordingRef.current
      ) {
        await cancelVoiceRecording();
      } else {
        voiceSessionIdRef.current += 1;
      }
      setVoiceSessionState('idle');
    };
  }, [cancelVoiceRecording, clearRecordingTimer, stopAssistantSpeech]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState !== 'active') {
        void handleScreenLeaveRef.current();
      }
    });
    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (mode !== 'assistant') {
      void handleScreenLeaveRef.current();
    }
  }, [mode]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        void handleScreenLeaveRef.current();
      };
    }, [])
  );

  const handleAskAssistant = async (
    customPrompt?: string,
    explicitOccasion?: string
  ): Promise<string | null> => {
    if (assistantSubmittingRef.current) return null;
    const query = (customPrompt ?? assistantPrompt).trim();
    if (!query && !explicitOccasion) {
      if (!voiceChatActiveRef.current) {
        Alert.alert(
          'Describe your event',
          'Tell VYBE what event or style you are dressing for.'
        );
      }
      return null;
    }

    try {
      void Speech.stop().catch(() => {});
      setIsSpeakingReply(false);
      assistantSubmittingRef.current = true;
      setAssistantLoading(true);
      setAssistantError(null);
      let res;
      const weatherPayload = {
        lat: weatherCoordsRef.current.lat,
        lon: weatherCoordsRef.current.lon,
        location:
          (
            weatherLocationRef.current ||
            weatherLocationFlowRef.current.savedDefaultLocation ||
            weatherLocationInput
          ).trim() || null,
      };
      const currentConvId =
        activeConversationIdRef.current || activeConversation?._id;
      if (currentConvId) {
        try {
          res = await vybeApi.sendConversationMessage(currentConvId, {
            prompt: query,
            occasion: explicitOccasion ?? null,
            ...weatherPayload,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('not found') || msg.includes('invalid conversation')) {
            activeConversationIdRef.current = null;
            setActiveConversation(null);
            res = await vybeApi.createConversation({
              prompt: query || explicitOccasion || '',
              occasion: explicitOccasion ?? null,
              ...weatherPayload,
            });
          } else {
            throw err;
          }
        }
      } else {
        res = await vybeApi.createConversation({
          prompt: query || explicitOccasion || '',
          occasion: explicitOccasion ?? null,
          ...weatherPayload,
        });
      }

      activeConversationIdRef.current = res.conversation?._id || null;
      setActiveConversation(res.conversation);
      setAssistantResult(res);
      if (res.weather) {
        setWeatherContext(res.weather);
        setWeatherStatusNote(null);
      } else if (res.weatherFallback?.message) {
        setWeatherStatusNote(res.weatherFallback.message);
      }
      setSelectedAlternativeIndex(null);
      setAssistantPrompt('');
      return typeof res.reply === 'string' && res.reply.trim()
        ? res.reply.trim()
        : null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setAssistantError(msg);
      if (!voiceChatActiveRef.current) {
        Alert.alert('Assistant unavailable', msg);
      }
      return null;
    } finally {
      assistantSubmittingRef.current = false;
      setAssistantLoading(false);
    }
  };

  useEffect(() => {
    askAssistantRef.current = handleAskAssistant;
  });

  const resetStyleCheckConfirmations = () => {
    setPhotoConsentGranted(false);
    setNonPersonalImageConfirmed(false);
  };

  const openStyleCheck = (outfit: OutfitRecommendation) => {
    setStyleCheckVisible(true);
    setStyleCheckOutfit(outfit);
    setStyleCheckOccasion(outfit.occasion || 'Casual');
    setStyleCheckPhoto(null);
    resetStyleCheckConfirmations();
    setStyleCheckNotes('');
    setStyleCheckError(null);
    setStyleEvaluation(null);
  };

  const openStandaloneStyleCheck = () => {
    setStyleCheckVisible(true);
    setStyleCheckOutfit(null);
    setStyleCheckOccasion(selectedOccasion || 'Casual');
    setStyleCheckPhoto(null);
    resetStyleCheckConfirmations();
    setStyleCheckNotes('');
    setStyleCheckError(null);
    setStyleEvaluation(null);
  };

  const closeStyleCheckModal = () => {
    setStyleCheckVisible(false);
    setStyleCheckOutfit(null);
    setStyleCheckPhoto(null);
    resetStyleCheckConfirmations();
    setStyleCheckNotes('');
    setStyleCheckError(null);
    setStyleEvaluation(null);
  };

  const pickStyleCheckPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.7,
      });
      if (!result.canceled && result.assets.length > 0) {
        setStyleCheckPhoto(result.assets[0].uri);
        resetStyleCheckConfirmations();
        setStyleCheckError(null);
        setStyleEvaluation(null);
      }
    } catch {
      setStyleCheckError(
        'Unable to open your photo library. Please check permissions and try again.'
      );
    }
  };

  const clearStyleCheckPhoto = () => {
    setStyleCheckPhoto(null);
    resetStyleCheckConfirmations();
    setStyleCheckError(null);
    setStyleEvaluation(null);
  };

  const runStyleCheck = async () => {
    if (styleCheckSubmittingRef.current || styleCheckLoading) return;
    if (!styleCheckVisible) return;

    if (!styleCheckOutfit && !styleCheckPhoto) {
      setStyleCheckError(
        'Select a clothing photo to analyze in standalone mode, or launch Style Check from a generated or saved outfit card.'
      );
      return;
    }

    try {
      styleCheckSubmittingRef.current = true;
      setStyleCheckLoading(true);
      setStyleCheckError(null);
      setStyleEvaluation(null);

      const res = await vybeApi.checkOutfitStyling({
        occasion: styleCheckOccasion || 'Casual',
        garmentIds: styleCheckOutfit
          ? styleCheckOutfit.items.map((i) => i.garment._id)
          : [],
        notes: styleCheckNotes,
        imageUri: styleCheckPhoto,
        photoConsentGranted: Boolean(
          styleCheckPhoto && photoConsentGranted === true
        ),
        nonPersonalImageConfirmed: Boolean(
          styleCheckPhoto && nonPersonalImageConfirmed === true
        ),
      });

      setStyleEvaluation(res.evaluation);
      if (styleCheckPhoto) {
        resetStyleCheckConfirmations();
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to evaluate outfit styling right now.';
      setStyleCheckError(msg);
    } finally {
      styleCheckSubmittingRef.current = false;
      setStyleCheckLoading(false);
    }
  };

  const deleteSaved = (id: string) => {
    Alert.alert('Remove saved look?', 'This removes the look from Saved Looks.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await vybeApi.deleteSavedOutfit(id);
            void loadSaved();
          } catch {
            Alert.alert('Error', 'Could not delete saved look.');
          }
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top']} contentContainerStyle={styles.scrollContent}>
        <EditorialHeader
          eyebrow="STYLING STUDIO"
          title="Outfits Studio"
          subtitle="Curate wardrobe-grounded looks, consult your AI styling concierge, or run a visual Style Check."
          rightSlot={
            mode === 'generate' && recommendations.length > 0 ? (
              <View style={styles.headerCountBadge}>
                <Text style={styles.headerCountText}>
                  {recommendations.length}{' '}
                  {recommendations.length === 1 ? 'LOOK' : 'LOOKS'}
                </Text>
              </View>
            ) : null
          }
        />

        {/* Atelier Segmented Switcher */}
        <View style={styles.modeTabs}>
          {(
            [
              { key: 'generate', label: 'Generate' },
              { key: 'assistant', label: 'AI Stylist' },
              { key: 'saved', label: 'Saved Looks' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.modeTab, active && styles.modeTabActive]}
                onPress={() => setMode(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.modeTabText, active && styles.modeTabTextActive]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Visual Style Check Entry Point */}
        {mode !== 'assistant' ? (
          <SectionCard
            variant="linen"
            padding={VybeSpacing.md}
            style={styles.standaloneCheckCard}
          >
            <View style={styles.standaloneTopRow}>
              <View style={styles.standaloneIconRing}>
                <AppIcon
                  name="photo_camera"
                  size={18}
                  color={VybeColors.champagneBronze}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.standaloneCheckEyebrow}>
                  VISUAL STYLE CHECK
                </Text>
                <Text style={styles.standaloneCheckTitle}>
                  Critique a Clothing Photograph
                </Text>
              </View>
            </View>
            <Text style={styles.standaloneCheckDesc}>
              Upload a non-personal flat-lay, mannequin, or garment photo for
              visual or metadata feedback without linking a saved outfit.
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.standaloneCheckBtn,
                pressed && styles.pressed,
              ]}
              onPress={openStandaloneStyleCheck}
              accessibilityRole="button"
              accessibilityLabel="Check a New Outfit Photo"
            >
              <AppIcon
                name="sparkles"
                size={15}
                color={VybeColors.champagneSoft}
              />
              <Text style={styles.standaloneCheckBtnText}>
                Check a New Outfit Photo
              </Text>
            </Pressable>
          </SectionCard>
        ) : null}

        {/* MODE 1: GENERATE */}
        {mode === 'generate' ? (
          <>
            <SectionCard
              variant="elevated"
              padding={VybeSpacing.md}
              style={styles.controlsCard}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.blockEyebrow}>OCCASION REGISTER</Text>
                <View style={styles.engineBadge}>
                  <Text style={styles.engineBadgeText}>
                    {engineMode === 'rule-based + personalized'
                      ? 'PERSONALIZED + RULES'
                      : 'RULE ENGINE'}
                  </Text>
                </View>
              </View>
              <ChipSelector
                options={OCCASIONS}
                selected={selectedOccasion}
                onSelect={handleOccasionChange}
                scrollable
              />

              <Text style={[styles.blockEyebrow, styles.seasonEyebrowGap]}>
                SEASON CONTEXT
              </Text>
              <ChipSelector
                options={TODAY_SEASONS}
                selected={selectedSeason}
                onSelect={handleSeasonChange}
                scrollable
              />

              {!loading &&
              selectedSeason !== 'All-Season' &&
              recommendations.length > 0 &&
              !recommendations.some((o) =>
                hasExactSeasonMatch(o, selectedSeason)
              ) ? (
                <Text style={styles.seasonFallbackNote}>
                  No {selectedSeason}-tagged items found yet; showing closest
                  available options for {selectedSeason}.
                </Text>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.generateBtn,
                  loading && styles.disabled,
                  pressed && !loading && styles.pressed,
                ]}
                onPress={() =>
                  void loadRecommendations(
                    selectedOccasion,
                    selectedSeasonRef.current,
                    false
                  )
                }
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="Generate outfits"
              >
                {loading ? (
                  <View style={styles.loadingBtnRow}>
                    <ActivityIndicator color={VybeColors.white} size="small" />
                    <Text style={styles.generateBtnText}>
                      Curating Ensembles...
                    </Text>
                  </View>
                ) : (
                  <View style={styles.loadingBtnRow}>
                    <AppIcon
                      name="sparkles"
                      size={16}
                      color={VybeColors.champagneSoft}
                    />
                    <Text style={styles.generateBtnText}>
                      Generate {selectedOccasion} Looks
                    </Text>
                  </View>
                )}
              </Pressable>
            </SectionCard>

            <StatusBanner
              loading={loading}
              loadingText={
                selectedSeason === 'All-Season'
                  ? `Curating ${selectedOccasion.toLowerCase()} ensembles...`
                  : `Curating ${selectedSeason.toLowerCase()} ${selectedOccasion.toLowerCase()} ensembles...`
              }
              error={error}
              onRetry={() =>
                loadRecommendations(
                  selectedOccasion,
                  selectedSeasonRef.current,
                  false
                )
              }
            />

            {!loading && !error && recommendations.length === 0 ? (
              <EmptyStateCard
                icon="hanger"
                title="Not enough items yet"
                description={
                  readinessMessage ||
                  'Add at least one top and one bottom before generating an outfit.'
                }
                actionLabel="Add Clothing"
                onAction={() => router.push('/(tabs)/add')}
              />
            ) : (
              recommendations.map((outfit, index) => {
                const key = outfit.combinationKey || `rec-${index}`;
                const actionPrefix = busyKey?.startsWith(key)
                  ? busyKey.split('-').pop()
                  : null;
                return (
                  <OutfitRecommendationCard
                    key={key}
                    outfit={outfit}
                    index={index}
                    busyAction={actionPrefix}
                    onSave={() => handleSaveOutfit(outfit, key)}
                    onWear={(wearFeedback) =>
                      handleMarkWorn(outfit, key, undefined, wearFeedback)
                    }
                    onFeedback={(action) => handleFeedback(outfit, action, key)}
                    onRateSubmit={(payload) =>
                      handleRateFeedback(outfit, payload, key)
                    }
                    onStyleCheck={() => openStyleCheck(outfit)}
                  />
                );
              })
            )}
          </>
        ) : null}

        {/* MODE 2: AI STYLIST CONCIERGE */}
        {mode === 'assistant' ? (
          <>
            <SectionCard
              variant="obsidian"
              padding={VybeSpacing.lg}
              style={styles.conciergeBanner}
            >
              <View style={styles.conciergeTopRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.conciergeEyebrow}>
                    FASHION CONCIERGE
                  </Text>
                  <Text style={styles.conciergeTitle}>Event &amp; AI Stylist</Text>
                </View>
                {activeConversation ? (
                  <Pressable
                    style={({ pressed }) => [
                      styles.newChatBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => void handleStartNewConversation()}
                    accessibilityRole="button"
                    accessibilityLabel="Start new stylist conversation"
                  >
                    <Text style={styles.newChatBtnText}>New Chat</Text>
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.conciergeHint}>
                {activeConversation
                  ? 'Refine occasion, season, colors, or garment constraints below — your thread remains synced.'
                  : 'Describe your event, dress code, or preferred palette. Every recommendation stays grounded in garments you own.'}
              </Text>

              {(() => {
                const badges = getSafeConversationBadges(activeConversation);
                if (!badges.hasAnyBadge) return null;
                return (
                  <View style={styles.contextBadgesRow}>
                    {badges.occasionBadge ? (
                      <View style={styles.contextBadge}>
                        <Text style={styles.contextBadgeText}>
                          {badges.occasionBadge}
                        </Text>
                      </View>
                    ) : null}
                    {badges.seasonBadge ? (
                      <View style={styles.contextBadge}>
                        <Text style={styles.contextBadgeText}>
                          {badges.seasonBadge}
                        </Text>
                      </View>
                    ) : null}
                    {badges.avoidBadges.map((colorToken) => (
                      <View
                        key={`avoid-${colorToken}`}
                        style={styles.contextBadgeWarn}
                      >
                        <Text style={styles.contextBadgeWarnText}>
                          AVOID · {colorToken}
                        </Text>
                      </View>
                    ))}
                    {badges.requiredBadges.map((catToken) => (
                      <View key={`req-${catToken}`} style={styles.contextBadge}>
                        <Text style={styles.contextBadgeText}>
                          INCLUDE · {catToken}
                        </Text>
                      </View>
                    ))}
                  </View>
                );
              })()}
            </SectionCard>

            {/* Live Weather Summary & Manual Location Fallback */}
            <SectionCard
              variant="elevated"
              padding={VybeSpacing.md}
              style={styles.weatherStripCard}
            >
              <View style={styles.weatherStripHeader}>
                <View style={styles.flexOne}>
                  <Text style={styles.weatherStripEyebrow}>
                    LIVE WEATHER CONTEXT
                  </Text>
                  <Text style={styles.weatherStripTitle}>
                    {weatherContext
                      ? `${weatherContext.location.label} · ${formatWeatherBannerSummary(
                          weatherContext
                        )}`
                      : 'Location needed for live forecast'}
                  </Text>
                </View>
                <View style={styles.weatherActionGroup}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.weatherRefreshBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={() =>
                      void refreshLiveWeather({ locationMode: 'redetect' })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Detect current GPS city"
                  >
                    <Text style={styles.weatherRefreshText}>
                      {weatherLoading ? '...' : 'Detect GPS'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.weatherRefreshBtn,
                      pressed && styles.pressed,
                    ]}
                    onPress={() =>
                      void refreshLiveWeather({ locationMode: 'refresh' })
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Refresh live weather"
                  >
                    <Text style={styles.weatherRefreshText}>Refresh</Text>
                  </Pressable>
                </View>
              </View>

              {weatherContext?.hourlySummary &&
              weatherContext.hourlySummary.length > 0 ? (
                <Text style={styles.weatherHourlyLine}>
                  {weatherContext.hourlySummary
                    .map(
                      (p) =>
                        `${p.period} ${Math.round(p.feelsLikeC ?? p.temperatureC ?? 0)}°C`
                    )
                    .join(' · ')}
                </Text>
              ) : null}

              {weatherStatusNote ? (
                <Text style={styles.weatherStatusNote}>{weatherStatusNote}</Text>
              ) : null}

              <View style={styles.weatherCityRow}>
                <TextInput
                  style={styles.weatherCityInput}
                  value={weatherLocationInput}
                  onChangeText={setWeatherLocationInput}
                  placeholder="City fallback (e.g. Bengaluru, London)"
                  placeholderTextColor={VybeColors.mutedStone}
                  accessibilityLabel="Weather city fallback"
                />
                <Pressable
                  style={({ pressed }) => [
                    styles.weatherApplyBtn,
                    pressed && styles.pressed,
                  ]}
                  onPress={() =>
                    void refreshLiveWeather({ manualCity: weatherLocationInput })
                  }
                  accessibilityRole="button"
                  accessibilityLabel="Check city weather"
                >
                  <Text style={styles.weatherApplyText}>Check City</Text>
                </Pressable>
              </View>

              <Text style={styles.weatherAttributionText}>
                {weatherContext?.attribution ||
                  'Weather data by Open-Meteo.com (CC BY 4.0)'}
              </Text>
            </SectionCard>

            {/* Conversational Timeline */}
            {activeConversation?.messages &&
            activeConversation.messages.length > 0 ? (
              <SectionCard
                variant="elevated"
                padding={VybeSpacing.md}
                style={styles.threadCard}
              >
                <ScrollView
                  ref={threadScrollRef}
                  nestedScrollEnabled
                  style={styles.threadScroll}
                  contentContainerStyle={styles.threadContainer}
                  showsVerticalScrollIndicator={false}
                >
                  {activeConversation.messages.map((msg, idx) => {
                    const isUser = msg.role === 'user';
                    return (
                      <Animated.View
                        key={`${msg.role}-${idx}`}
                        entering={FadeIn.duration(180).reduceMotion(
                          ReduceMotion.System
                        )}
                        style={
                          isUser ? styles.userMsgBubble : styles.assistantMsgBubble
                        }
                      >
                        <Text
                          style={
                            isUser ? styles.userMsgTag : styles.assistantMsgTag
                          }
                        >
                          {isUser
                            ? 'YOU'
                            : typeof msg.occasion === 'string' &&
                                msg.occasion.trim().length > 0
                              ? `VYBE · ${msg.occasion.trim().toUpperCase()}${
                                  typeof msg.season === 'string' &&
                                  msg.season.trim().length > 0
                                    ? ` · ${msg.season.trim().toUpperCase()}`
                                    : ''
                                }`
                              : 'VYBE STYLIST'}
                        </Text>
                        <Text
                          style={
                            isUser
                              ? styles.userMsgText
                              : styles.assistantMsgText
                          }
                        >
                          {msg.text}
                        </Text>
                      </Animated.View>
                    );
                  })}
                </ScrollView>

                {assistantResult?.clarificationRequired &&
                assistantResult.clarificationOptions &&
                assistantResult.clarificationOptions.length > 0 ? (
                  <View style={styles.clarifyBox}>
                    <Text style={styles.clarifyEyebrow}>
                      SELECT EVENT CONTEXT
                    </Text>
                    <ChipSelector
                      options={assistantResult.clarificationOptions}
                      selected=""
                      onSelect={(option) => void handleAskAssistant('', option)}
                      scrollable
                    />
                  </View>
                ) : null}
              </SectionCard>
            ) : null}

            {/* Concierge Composer & Prompts */}
            <SectionCard
              variant="elevated"
              padding={VybeSpacing.md}
              style={styles.composerCard}
            >
              <Text style={styles.composerEyebrow}>
                {activeConversation ? 'FOLLOW-UP MESSAGE' : 'START CONSULTATION'}
              </Text>
              <TextInput
                style={styles.promptInput}
                placeholder={
                  activeConversation
                    ? 'e.g. "Avoid black", "Keep same shoes", "Use my blazer"...'
                    : 'e.g. "I have a formal evening reception tomorrow"'
                }
                placeholderTextColor={VybeColors.mutedStone}
                value={assistantPrompt}
                onChangeText={setAssistantPrompt}
                multiline
                editable={
                  voiceState !== 'recording' && voiceState !== 'transcribing'
                }
                accessibilityLabel="Styling prompt input"
              />

              {/* Continuous Hands-Free Voice Chat Control */}
              <View style={styles.voiceActionRow}>
                {voiceChatActive ? (
                  <View style={styles.voiceSessionWrap}>
                    <View style={styles.voiceSessionStatusRow}>
                      {voiceSessionState === 'processing' ? (
                        <ActivityIndicator size="small" color={VybeColors.atelierOlive} />
                      ) : (
                        <AppIcon
                          name={
                            voiceSessionState === 'speaking' || isSpeakingReply
                              ? 'speaker'
                              : 'mic'
                          }
                          size={16}
                          active
                          color={
                            voiceSessionState === 'listening'
                              ? VybeColors.error
                              : VybeColors.atelierOlive
                          }
                        />
                      )}
                      <Text style={styles.voiceSessionStatusText}>
                        {voiceSessionState === 'listening'
                          ? `Listening · ${formatRecordingDuration(recorderState.durationMillis)}`
                          : voiceSessionState === 'processing'
                            ? 'Processing...'
                            : voiceSessionState === 'speaking' || isSpeakingReply
                              ? 'Speaking...'
                              : 'Listening...'}
                      </Text>
                    </View>

                    <View style={styles.voiceSessionButtons}>
                      <Pressable
                        style={({ pressed }) => [
                          styles.voiceChatStopBtn,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => void toggleVoiceChatSession()}
                        accessibilityRole="button"
                        accessibilityLabel="Stop Voice Chat"
                      >
                        <AppIcon
                          name="stop.circle"
                          size={15}
                          active
                          color={VybeColors.ink}
                        />
                        <Text style={styles.voiceChatStopText}>
                          Stop Voice Chat
                        </Text>
                      </Pressable>

                      {voiceSessionState === 'speaking' || isSpeakingReply ? (
                        <Pressable
                          style={({ pressed }) => [
                            styles.voiceInterruptBtn,
                            pressed && styles.pressed,
                          ]}
                          onPress={() => void interruptVoiceResponse()}
                          accessibilityRole="button"
                          accessibilityLabel="Interrupt / Speak Now"
                        >
                          <AppIcon
                            name="mic"
                            size={14}
                            active
                            color={VybeColors.white}
                          />
                          <Text style={styles.voiceInterruptText}>
                            Interrupt / Speak Now
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={styles.voiceIdleButtons}>
                      <Pressable
                        style={({ pressed }) => [
                          styles.voiceChatStartBtn,
                          (assistantLoading || voiceState === 'transcribing' || voiceState === 'recording') &&
                            styles.disabled,
                          pressed &&
                            !assistantLoading &&
                            voiceState !== 'transcribing' &&
                            voiceState !== 'recording' &&
                            styles.pressed,
                        ]}
                        onPress={() => void toggleVoiceChatSession()}
                        disabled={
                          assistantLoading ||
                          voiceState === 'transcribing' ||
                          voiceState === 'recording'
                        }
                        accessibilityRole="button"
                        accessibilityLabel="Start Voice Chat"
                      >
                        <AppIcon
                          name="sparkles"
                          size={15}
                          active
                          color={VybeColors.white}
                        />
                        <Text style={styles.voiceChatStartText}>
                          Start Voice Chat
                        </Text>
                      </Pressable>
                    </View>

                    {isSpeakingReply ? (
                      <Pressable
                        style={({ pressed }) => [
                          styles.speakingStopBtn,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => void stopAssistantSpeech()}
                        accessibilityRole="button"
                        accessibilityLabel="Stop spoken stylist reply"
                      >
                        <AppIcon
                          name="speaker"
                          size={14}
                          active
                          color={VybeColors.atelierOlive}
                        />
                        <Text style={styles.speakingStopText}>Speaking · Stop</Text>
                      </Pressable>
                    ) : voiceSessionState === 'stopped' ? (
                      <Text style={styles.voiceHintText}>Voice chat stopped</Text>
                    ) : (
                      <Text style={styles.voiceHintText}>
                        {voiceState === 'transcribing'
                          ? 'Processing speech...'
                          : 'Hands-free voice chat'}
                      </Text>
                    )}
                  </>
                )}
              </View>

              {voiceError ? (
                <View style={styles.voiceErrorBanner}>
                  <AppIcon
                    name="warning"
                    size={15}
                    color={VybeColors.error}
                  />
                  <Text style={styles.voiceErrorText}>{voiceError}</Text>
                  <Pressable
                    onPress={() => {
                      setVoiceError(null);
                      if (voiceState === 'error') {
                        setVoiceState('idle');
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss voice error"
                  >
                    <Text style={styles.voiceErrorDismiss}>Dismiss</Text>
                  </Pressable>
                </View>
              ) : null}

              <Pressable
                style={({ pressed }) => [
                  styles.askBtn,
                  (assistantLoading ||
                    voiceState === 'recording' ||
                    voiceState === 'transcribing') &&
                    styles.disabled,
                  pressed &&
                    !assistantLoading &&
                    voiceState !== 'recording' &&
                    voiceState !== 'transcribing' &&
                    styles.pressed,
                ]}
                onPress={() => void handleAskAssistant()}
                disabled={
                  assistantLoading ||
                  voiceState === 'recording' ||
                  voiceState === 'transcribing'
                }
                accessibilityRole="button"
                accessibilityLabel={
                  activeConversation
                    ? 'Send styling follow-up'
                    : 'Get styling advice'
                }
              >
                {assistantLoading ? (
                  <View style={styles.loadingBtnRow}>
                    <ActivityIndicator color={VybeColors.white} size="small" />
                    <Text style={styles.askBtnText}>Consulting Wardrobe...</Text>
                  </View>
                ) : (
                  <View style={styles.loadingBtnRow}>
                    <AppIcon
                      name="sparkles"
                      size={16}
                      color={VybeColors.champagneSoft}
                    />
                    <Text style={styles.askBtnText}>
                      {activeConversation
                        ? 'Send Follow-up'
                        : 'Get Styling Advice'}
                    </Text>
                  </View>
                )}
              </Pressable>

              <Text style={styles.presetHeader}>
                {activeConversation ? 'QUICK REFINEMENTS' : 'SUGGESTED PROMPTS'}
              </Text>
              <View style={styles.presetList}>
                {(activeConversation
                  ? FOLLOWUP_QUICK_CHIPS
                  : ASSISTANT_PRESETS
                ).map((preset) => (
                  <Pressable
                    key={preset}
                    style={({ pressed }) => [
                      styles.presetPill,
                      pressed && styles.pressed,
                    ]}
                    onPress={() => {
                      void handleAskAssistant(preset);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={preset}
                  >
                    <Text style={styles.presetText}>{preset}</Text>
                  </Pressable>
                ))}
              </View>
            </SectionCard>

            <StatusBanner
              loading={assistantLoading}
              loadingText="Styling look from your wardrobe..."
              error={assistantError}
              onRetry={() => setAssistantError(null)}
            />

            {(() => {
              const alternativesList = assistantResult?.alternatives || [];
              const viewingAlternative =
                selectedAlternativeIndex !== null &&
                alternativesList[selectedAlternativeIndex]
                  ? alternativesList[selectedAlternativeIndex]
                  : null;
              const inspectedOutfit =
                viewingAlternative || assistantResult?.recommendedOutfit || null;
              const inspectKey = viewingAlternative
                ? `assistant-alt-${selectedAlternativeIndex}`
                : 'assistant-primary';

              if (inspectedOutfit) {
                return (
                  <View style={styles.inspectedWrap}>
                    {viewingAlternative && selectedAlternativeIndex !== null ? (
                      <View style={styles.altInspectBanner}>
                        <Text style={styles.altInspectBannerText}>
                          Viewing Alternative Option{' '}
                          {selectedAlternativeIndex + 1}
                        </Text>
                        <Pressable
                          style={styles.altResetBtn}
                          onPress={() => setSelectedAlternativeIndex(null)}
                          accessibilityRole="button"
                          accessibilityLabel="Back to Top Pick"
                        >
                          <Text style={styles.altResetBtnText}>
                            Back to Top Pick
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}

                    <OutfitRecommendationCard
                      key={inspectKey}
                      outfit={inspectedOutfit}
                      busyAction={
                        busyKey?.startsWith(inspectKey)
                          ? busyKey.split('-').pop()
                          : null
                      }
                      onSave={() => handleSaveOutfit(inspectedOutfit, inspectKey)}
                      onWear={(wearFeedback) =>
                        handleMarkWorn(
                          inspectedOutfit,
                          inspectKey,
                          undefined,
                          wearFeedback
                        )
                      }
                      onFeedback={(action) =>
                        handleFeedback(inspectedOutfit, action, inspectKey)
                      }
                      onRateSubmit={(payload) =>
                        handleRateFeedback(inspectedOutfit, payload, inspectKey)
                      }
                      onStyleCheck={() => openStyleCheck(inspectedOutfit)}
                    />

                    {alternativesList.length > 0 &&
                    !assistantResult?.clarificationRequired ? (
                      <View style={styles.alternativesSection}>
                        <Text style={styles.alternativesEyebrow}>
                          ALTERNATIVE OPTIONS ({alternativesList.length})
                        </Text>
                        <Text style={styles.alternativesHint}>
                          Tap an option to inspect or save it, or tap
                          &quot;Suggest another option&quot; to continue this
                          session.
                        </Text>

                        {alternativesList.map((alt, altIdx) => {
                          const isSelected = selectedAlternativeIndex === altIdx;
                          const safeAltScore = Number.isFinite(alt.score)
                            ? Math.max(0, Math.min(100, Math.round(alt.score)))
                            : 0;
                          const altMissing =
                            resolveOutfitShoppingPresentation(alt).displayMissingItems;
                          const toggleInspect = () =>
                            setSelectedAlternativeIndex(
                              isSelected ? null : altIdx
                            );
                          return (
                            <View
                              key={alt.combinationKey || `alt-card-${altIdx}`}
                              style={[
                                styles.altOptionCard,
                                isSelected && styles.altOptionCardActive,
                              ]}
                            >
                              <Pressable
                                style={({ pressed }) => [
                                  styles.altOptionTopRow,
                                  pressed && styles.pressed,
                                ]}
                                onPress={toggleInspect}
                                accessibilityRole="button"
                                accessibilityLabel={`Inspect alternative option ${altIdx + 1}: ${alt.title}`}
                              >
                                <View style={styles.altOptionTitleWrap}>
                                  <Text style={styles.altOptionBadge}>
                                    {isSelected
                                      ? `VIEWING ALTERNATIVE ${altIdx + 1}`
                                      : `OPTION ${altIdx + 1}`}
                                  </Text>
                                  <Text
                                    style={styles.altOptionTitle}
                                    numberOfLines={1}
                                  >
                                    {alt.title}
                                  </Text>
                                </View>
                                <View style={styles.altScorePill}>
                                  <Text style={styles.altScoreText}>
                                    Match {safeAltScore}/100
                                  </Text>
                                </View>
                              </Pressable>

                              <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.altThumbsRow}
                              >
                                {(alt.items || []).map((slotItem) => {
                                  const uri =
                                    typeof slotItem.garment.imageUrl === 'string'
                                      ? slotItem.garment.imageUrl.trim()
                                      : '';
                                  const thumbKey = `alt-${altIdx}-${slotItem.slot}-${slotItem.garment._id}`;
                                  const isBroken =
                                    !uri || Boolean(failedThumbKeys[thumbKey]);
                                  return (
                                    <View
                                      key={`${slotItem.slot}-${slotItem.garment._id}`}
                                      style={styles.altThumbWrap}
                                    >
                                      <View style={styles.altThumbFrame}>
                                        {isBroken ? (
                                          <View style={styles.altThumbFallback}>
                                            <AppIcon
                                              name="hanger"
                                              size={16}
                                              color={VybeColors.champagneBronze}
                                            />
                                          </View>
                                        ) : (
                                          <Image
                                            source={{ uri }}
                                            style={StyleSheet.absoluteFill}
                                            contentFit="cover"
                                            transition={150}
                                            onError={() =>
                                              setFailedThumbKeys((prev) => ({
                                                ...prev,
                                                [thumbKey]: true,
                                              }))
                                            }
                                          />
                                        )}
                                      </View>
                                      <Text
                                        style={styles.altThumbName}
                                        numberOfLines={1}
                                      >
                                        {slotItem.garment.name}
                                      </Text>
                                    </View>
                                  );
                                })}
                              </ScrollView>

                              {altMissing.length > 0 ? (
                                <View style={styles.altMissingSection}>
                                  <Text style={styles.altMissingEyebrow}>
                                    SUGGESTED MISSING ITEMS
                                  </Text>
                                  {altMissing.map((missing, missingIdx) => (
                                    <ShoppingMissingItemRow
                                      key={getAlternativeMissingItemLookupKey({
                                        outfit: alt,
                                        alternativeIndex: altIdx,
                                        sessionKey:
                                          activeConversation?._id || 'session',
                                        slot: missing.slot,
                                        label: missing.label,
                                        occasion: alt.occasion,
                                        itemIndex: missingIdx,
                                      })}
                                      missing={missing}
                                      occasion={alt.occasion}
                                      outfitKey={getAlternativeOutfitKey(
                                        alt,
                                        altIdx,
                                        activeConversation?._id || 'session'
                                      )}
                                      outfitItems={alt.items}
                                      showDivider={missingIdx > 0}
                                    />
                                  ))}
                                </View>
                              ) : null}

                              <Pressable
                                style={({ pressed }) => [
                                  styles.altFooterRow,
                                  pressed && styles.pressed,
                                ]}
                                onPress={toggleInspect}
                                accessibilityRole="button"
                                accessibilityLabel={`${
                                  isSelected ? 'Close inspection of' : 'Inspect'
                                } alternative option ${altIdx + 1}: ${alt.title}`}
                              >
                                <Text style={styles.altFooterMeta}>
                                  {altMissing.length
                                    ? `${altMissing.length} missing piece${
                                        altMissing.length === 1 ? '' : 's'
                                      }`
                                    : 'Complete look from closet'}
                                </Text>
                                <Text style={styles.altSelectLabel}>
                                  {isSelected ? 'Selected' : 'Inspect Look →'}
                                </Text>
                              </Pressable>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              }

              if (
                !assistantLoading &&
                !assistantError &&
                assistantResult &&
                !assistantResult.clarificationRequired
              ) {
                return (
                  <View style={styles.emptyAssistantWrap}>
                    <EmptyStateCard
                      icon="hanger"
                      title="Not enough items yet"
                      description="Add at least one top and one bottom (or traditional piece) so the Styling Assistant can assemble outfits for this session."
                      actionLabel="Add Clothing"
                      onAction={() => router.push('/(tabs)/add')}
                    />
                  </View>
                );
              }

              return null;
            })()}
          </>
        ) : null}

        {/* MODE 3: SAVED LOOKS ARCHIVE */}
        {mode === 'saved' ? (
          <>
            <StatusBanner
              loading={loading}
              loadingText="Loading saved looks..."
              error={error}
              onRetry={loadSaved}
            />

            {!loading && !error && savedOutfits.length === 0 ? (
              <EmptyStateCard
                icon="sparkles"
                title="No saved looks yet"
                description="Generate an ensemble or ask the AI Stylist, then tap Save Look to build your curated collection."
                actionLabel="Generate Outfits"
                onAction={() => setMode('generate')}
              />
            ) : (
              savedOutfits.map((saved) => {
                const asRec: OutfitRecommendation =
                  mapSavedOutfitToRecommendation(saved);
                const key = getSavedOutfitKey(saved._id);
                return (
                  <View key={saved._id} style={styles.savedItemWrap}>
                    <OutfitRecommendationCard
                      outfit={asRec}
                      busyAction={
                        busyKey?.startsWith(key)
                          ? busyKey.split('-').pop()
                          : null
                      }
                      onWear={(wearFeedback) =>
                        handleMarkWorn(asRec, key, saved._id, wearFeedback)
                      }
                      onRateSubmit={(payload) =>
                        handleRateFeedback(asRec, payload, key, saved._id)
                      }
                      onStyleCheck={() => openStyleCheck(asRec)}
                    />
                    <Pressable
                      style={({ pressed }) => [
                        styles.removeSavedBtn,
                        pressed && styles.pressed,
                      ]}
                      onPress={() => deleteSaved(saved._id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${saved.title} from Saved Looks`}
                    >
                      <Text style={styles.removeSavedText}>
                        Remove from Saved Looks
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        ) : null}
      </ScreenContainer>

      <StyleCheckModal
        visible={styleCheckVisible}
        onClose={closeStyleCheckModal}
        styleCheckOutfit={styleCheckOutfit}
        styleCheckOccasion={styleCheckOccasion}
        onOccasionChange={(occ) => {
          setStyleCheckOccasion(occ);
          setStyleEvaluation(null);
          setStyleCheckError(null);
        }}
        styleCheckPhoto={styleCheckPhoto}
        onPickPhoto={() => void pickStyleCheckPhoto()}
        onClearPhoto={clearStyleCheckPhoto}
        photoConsentGranted={photoConsentGranted}
        onTogglePhotoConsent={() => setPhotoConsentGranted((prev) => !prev)}
        nonPersonalImageConfirmed={nonPersonalImageConfirmed}
        onToggleNonPersonalConfirmed={() =>
          setNonPersonalImageConfirmed((prev) => !prev)
        }
        styleCheckNotes={styleCheckNotes}
        onNotesChange={setStyleCheckNotes}
        styleCheckLoading={styleCheckLoading}
        styleCheckError={styleCheckError}
        styleEvaluation={styleEvaluation}
        onRunStyleCheck={() => void runStyleCheck()}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.62,
  },
  headerCountBadge: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 2,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.white,
  },
  headerCountText: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.2,
    color: VybeColors.slateInk,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  modeTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.xs,
  },
  modeTabActive: {
    backgroundColor: VybeColors.obsidian,
  },
  modeTabText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.slateInk,
  },
  modeTabTextActive: {
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.white,
  },
  standaloneCheckCard: {
    marginBottom: VybeSpacing.md,
    borderColor: 'rgba(154, 123, 79, 0.25)',
  },
  standaloneTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.xs,
  },
  standaloneIconRing: {
    width: 38,
    height: 38,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  standaloneCheckEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    letterSpacing: 1.3,
    color: VybeColors.champagneBronze,
  },
  standaloneCheckTitle: {
    ...VybeTypeScale.lookTitle,
    fontSize: 19,
    lineHeight: 23,
    color: VybeColors.ink,
    marginTop: 1,
  },
  standaloneCheckDesc: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.sm,
  },
  standaloneCheckBtn: {
    minHeight: 44,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.md,
  },
  standaloneCheckBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13,
    color: VybeColors.white,
  },
  controlsCard: {
    marginBottom: VybeSpacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.xs,
  },
  blockEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
  },
  seasonEyebrowGap: {
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  engineBadge: {
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.xs + 2,
    paddingVertical: 3,
  },
  engineBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: VybeColors.atelierOlive,
  },
  seasonFallbackNote: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.xs,
  },
  generateBtn: {
    minHeight: 48,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: VybeSpacing.md,
    paddingHorizontal: VybeSpacing.lg,
  },
  loadingBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  generateBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13.5,
    color: VybeColors.white,
  },
  conciergeBanner: {
    marginBottom: VybeSpacing.md,
  },
  conciergeTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  conciergeEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.4,
    color: VybeColors.champagneSoft,
  },
  conciergeTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 26,
    lineHeight: 30,
    color: VybeColors.white,
    marginTop: 2,
  },
  newChatBtn: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  newChatBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.white,
  },
  conciergeHint: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: 'rgba(255, 255, 255, 0.78)',
    marginTop: VybeSpacing.xs,
  },
  contextBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: VybeSpacing.md,
  },
  contextBadge: {
    paddingHorizontal: VybeSpacing.xs + 2,
    paddingVertical: 4,
    borderRadius: VybeRadii.pill,
    backgroundColor: 'rgba(243, 236, 225, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(243, 236, 225, 0.3)',
  },
  contextBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: VybeColors.champagneSoft,
  },
  contextBadgeWarn: {
    paddingHorizontal: VybeSpacing.xs + 2,
    paddingVertical: 4,
    borderRadius: VybeRadii.pill,
    backgroundColor: 'rgba(166, 38, 27, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(252, 235, 234, 0.35)',
  },
  contextBadgeWarnText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: '#FCEBEA',
  },
  threadCard: {
    marginBottom: VybeSpacing.md,
  },
  threadScroll: {
    maxHeight: 340,
  },
  threadContainer: {
    gap: VybeSpacing.sm,
    paddingBottom: VybeSpacing.xxs,
  },
  userMsgBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.md,
    borderBottomRightRadius: 4,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm,
  },
  userMsgTag: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9,
    letterSpacing: 1.2,
    color: VybeColors.champagneSoft,
    marginBottom: 3,
  },
  userMsgText: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 20,
    color: VybeColors.white,
  },
  assistantMsgBubble: {
    alignSelf: 'flex-start',
    width: '94%',
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    borderLeftWidth: 3,
    borderLeftColor: VybeColors.champagneBronze,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm,
  },
  assistantMsgTag: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 1.1,
    color: VybeColors.atelierOlive,
    marginBottom: 4,
  },
  assistantMsgText: {
    ...VybeTypeScale.body,
    lineHeight: 21,
    color: VybeColors.ink,
  },
  clarifyBox: {
    marginTop: VybeSpacing.md,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
    gap: VybeSpacing.xs,
  },
  clarifyEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
  },
  composerCard: {
    marginBottom: VybeSpacing.md,
  },
  composerEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
    marginBottom: VybeSpacing.xs,
  },
  promptInput: {
    minHeight: 74,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.sm,
    ...VybeTypeScale.body,
    color: VybeColors.ink,
    textAlignVertical: 'top',
    marginBottom: VybeSpacing.sm,
  },
  askBtn: {
    minHeight: 48,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.lg,
  },
  askBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13.5,
    color: VybeColors.white,
  },
  presetHeader: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  presetList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  presetPill: {
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 7,
  },
  presetText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.ink,
  },
  inspectedWrap: {
    marginTop: VybeSpacing.xxs,
  },
  altInspectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: VybeColors.sageMist,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  altInspectBannerText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
    flex: 1,
  },
  altResetBtn: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  altResetBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11,
    color: VybeColors.atelierOlive,
  },
  alternativesSection: {
    marginTop: VybeSpacing.xxs,
    marginBottom: VybeSpacing.md,
  },
  alternativesEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
  },
  alternativesHint: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: 3,
    marginBottom: VybeSpacing.sm,
  },
  altOptionCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.sm,
  },
  altOptionCardActive: {
    borderColor: VybeColors.atelierOlive,
    backgroundColor: VybeColors.sageMist,
  },
  altOptionTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  altOptionTitleWrap: {
    flex: 1,
  },
  altOptionBadge: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
  },
  altOptionTitle: {
    ...VybeTypeScale.lookTitle,
    fontSize: 18,
    lineHeight: 22,
    color: VybeColors.ink,
    marginTop: 1,
  },
  altScorePill: {
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.xs + 2,
    paddingVertical: 4,
  },
  altScoreText: {
    ...VybeTypeScale.telemetry,
    fontSize: 10,
    color: VybeColors.champagneSoft,
  },
  altThumbsRow: {
    gap: VybeSpacing.xs,
    paddingTop: VybeSpacing.sm,
    paddingBottom: VybeSpacing.xxs,
  },
  altThumbWrap: {
    width: 68,
  },
  altThumbFrame: {
    width: 68,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    position: 'relative',
  },
  altThumbFallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altThumbName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.ink,
    marginTop: 4,
  },
  altFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.xs,
    paddingTop: VybeSpacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  altMissingSection: {
    marginTop: VybeSpacing.sm,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  altMissingEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    marginBottom: VybeSpacing.xxs,
  },
  altFooterMeta: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  altSelectLabel: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  emptyAssistantWrap: {
    marginTop: VybeSpacing.sm,
  },
  savedItemWrap: {
    marginBottom: VybeSpacing.sm,
  },
  removeSavedBtn: {
    minHeight: 44,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -VybeSpacing.xs,
    marginBottom: VybeSpacing.md,
  },
  removeSavedText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.error,
  },
  voiceActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.sm,
  },
  voiceIdleButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: VybeSpacing.xs + 2,
  },
  voiceChatStartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.atelierOlive,
  },
  voiceChatStartText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.white,
  },
  voiceChatStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.white,
  },
  voiceChatStopText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.ink,
  },
  voiceSessionWrap: {
    flex: 1,
    gap: VybeSpacing.xs + 2,
    padding: VybeSpacing.sm,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  voiceSessionStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  voiceSessionStatusText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  voiceSessionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: VybeSpacing.xs + 2,
  },
  voiceInterruptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
  },
  voiceInterruptText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.white,
  },
  speakingStopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: VybeSpacing.sm + 2,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    backgroundColor: VybeColors.sageMist,
  },
  speakingStopText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.atelierOlive,
  },
  voiceHintText: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 10.5,
    color: VybeColors.mutedStone,
  },
  voiceErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    backgroundColor: VybeColors.errorBg,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs + 2,
    marginBottom: VybeSpacing.sm,
  },
  voiceErrorText: {
    ...VybeTypeScale.caption,
    color: VybeColors.error,
    flex: 1,
  },
  voiceErrorDismiss: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.error,
  },
  weatherStripCard: {
    marginBottom: VybeSpacing.md,
  },
  weatherStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  weatherStripEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
    letterSpacing: 1.1,
  },
  weatherStripTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.ink,
    marginTop: 2,
  },
  weatherActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weatherRefreshBtn: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
  },
  weatherRefreshText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
    color: VybeColors.atelierOlive,
  },
  weatherHourlyLine: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
    marginTop: 4,
  },
  weatherStatusNote: {
    ...VybeTypeScale.caption,
    color: VybeColors.warning,
    marginTop: 4,
  },
  weatherCityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  weatherCityInput: {
    flex: 1,
    height: 38,
    paddingHorizontal: VybeSpacing.sm,
    borderRadius: VybeRadii.sm,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.canvas,
    color: VybeColors.ink,
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12.5,
  },
  weatherApplyBtn: {
    height: 38,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.atelierOlive,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weatherApplyText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.white,
  },
  weatherAttributionText: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
    marginTop: 6,
  },
});

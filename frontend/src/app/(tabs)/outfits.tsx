import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { BottomSheetModal } from '@/components/vybe/BottomSheetModal';
import { ChatHistoryDrawer } from '@/components/vybe/ChatHistoryDrawer';
import { ConfirmationDialog } from '@/components/vybe/ConfirmationDialog';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { OutfitWearFeedbackPayload } from '@/components/vybe/OutfitRecommendationCard';
import {
  OutfitsAssistantComposer,
  STYLIST_STARTER_PROMPTS,
} from '@/components/vybe/OutfitsAssistantComposer';
import { OutfitsAssistantThread } from '@/components/vybe/OutfitsAssistantThread';
import { OutfitsGenerateSection } from '@/components/vybe/OutfitsGenerateSection';
import { OutfitsModeTabs, StudioMode } from '@/components/vybe/OutfitsModeTabs';
import { OutfitsSavedSection } from '@/components/vybe/OutfitsSavedSection';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { StyleCheckModal } from '@/components/vybe/StyleCheckModal';
import { ToastBanner, ToastBannerVariant } from '@/components/vybe/ToastBanner';
import { WeatherContextStrip } from '@/components/vybe/WeatherContextStrip';
import {
  VybeColors,
  VybeFonts,
  VybeMotion,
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
  TodaySeasonOption,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
} from '@/utils/todaysPick';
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
import {
  AvailableSpeechVoice,
  resolveAvailableTtsVoice,
} from '@/utils/languages';
import {
  WeatherLocationFlowState,
  getPublishedProfileLocationSnapshot,
  publishProfileDefaultLocation,
  resolveWeatherLocationFlow,
} from '@/utils/weatherLocation';
import { setPendingTryOnSeed } from '@/utils/tryOn';

const VOICE_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
  android: {
    ...RecordingPresets.HIGH_QUALITY.android,
    audioSource: 'voice_communication' as const,
  },
};

type StudioToast = {
  variant: ToastBannerVariant;
  title?: string;
  message: string;
} | null;

type PendingCityOverwrite = {
  currentCity: string;
  detectedCity: string;
  resolve: (accepted: boolean) => void;
} | null;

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
  const [studioToast, setStudioToast] = useState<StudioToast>(null);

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
  const [pendingCityOverwrite, setPendingCityOverwrite] =
    useState<PendingCityOverwrite>(null);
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
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [historyConversations, setHistoryConversations] = useState<
    StylingConversationState[]
  >([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [weatherSheetOpen, setWeatherSheetOpen] = useState(false);
  const activeConversationIdRef = useRef<string | null>(null);
  const assistantSubmittingRef = useRef(false);

  const openHistoryDrawer = useCallback(async () => {
    setHistoryDrawerOpen(true);
    setHistoryLoading(true);
    try {
      const res = await vybeApi.getConversations();
      setHistoryConversations(res.conversations || []);
    } catch {
      // Keep previously loaded list on transient error
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const handleSelectHistoryConversation = useCallback(
    async (conversationId: string) => {
      try {
        const res = await vybeApi.getConversation(conversationId);
        if (res.conversation) {
          setActiveConversation(res.conversation);
          activeConversationIdRef.current = res.conversation._id;
          setAssistantError(null);
          setSelectedAlternativeIndex(null);
        }
      } catch {
        setAssistantError('Could not load that chat.');
      }
    },
    []
  );

  const handleDeleteHistoryConversation = useCallback(
    async (conversationId: string) => {
      try {
        await vybeApi.deleteConversation(conversationId);
        setHistoryConversations((prev) =>
          prev.filter((c) => c._id !== conversationId)
        );
        if (activeConversationIdRef.current === conversationId) {
          setActiveConversation(null);
          activeConversationIdRef.current = null;
          setAssistantResult(null);
        }
      } catch {
        // Ignore transient failure
      }
    },
    []
  );

  // Continuous hands-free voice capture & spoken reply state (reuses existing Stylist flow)
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(audioRecorder, 120);
  const [voiceState, setVoiceState] = useState<VoiceCaptureState>('idle');
  const [voiceSessionState, setVoiceSessionState] =
    useState<VoiceSessionState>('idle');
  const [voiceChatActive, setVoiceChatActive] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSpeakingReply, setIsSpeakingReply] = useState(false);
  const detectedLanguageRef = useRef<string>('en');
  const availableSpeechVoicesRef = useRef<AvailableSpeechVoice[]>([]);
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

  useEffect(() => {
    let active = true;
    Speech.getAvailableVoicesAsync()
      .then((voices) => {
        if (!active || !Array.isArray(voices)) return;
        availableSpeechVoicesRef.current = voices;
      })
      .catch(() => {
        // Leave empty array so capability check fails honestly without crashing
      });
    return () => {
      active = false;
    };
  }, []);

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
  const [deleteSavedTargetId, setDeleteSavedTargetId] = useState<string | null>(
    null
  );
  const [deletingSaved, setDeletingSaved] = useState(false);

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
              coords:
                nextSaved !== prevFlow.savedDefaultLocation
                  ? { lat: null, lon: null }
                  : prevFlow.coords,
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
        } else if (hydratedAlternatives && hydratedAlternatives.length > 0) {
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
        ): Promise<boolean> =>
          new Promise((resolve) => {
            setPendingCityOverwrite({
              currentCity,
              detectedCity,
              resolve,
            });
          });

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
      setStudioToast({
        variant: 'success',
        title: 'Saved to Collection',
        message: `"${outfit.title}" was added to Saved Looks.`,
      });
    } catch (err) {
      setStudioToast({
        variant: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Could not save outfit.',
      });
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
      setStudioToast({
        variant: res.duplicatePrevented ? 'info' : 'success',
        title: res.duplicatePrevented ? 'Already Logged Today' : 'Wear Logged',
        message: res.message,
      });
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
      setStudioToast({
        variant: 'error',
        title: 'Could Not Log Wear',
        message:
          err instanceof Error ? err.message : 'Could not log worn outfit.',
      });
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
      setStudioToast({
        variant: 'success',
        title: 'Preference Saved',
        message: res.message,
      });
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
      setStudioToast({
        variant: 'error',
        title: 'Feedback Failed',
        message:
          err instanceof Error ? err.message : 'Could not record feedback.',
      });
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

  const cleanupTempVoiceFile = useCallback(
    async (uri: string | null | undefined) => {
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
    },
    []
  );

  const inspectTempVoiceFileSize = useCallback(
    async (uri: string): Promise<number> => {
      if (Platform.OS === 'web') {
        const blob = await fetch(uri).then((r) => r.blob());
        return blob.size;
      }
      const audioFile = new File(uri);
      return audioFile.exists ? audioFile.size : 0;
    },
    []
  );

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
    if (
      recordingPhaseRef.current !== 'recording' ||
      inFlightTranscriptionRef.current
    ) {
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
      if (
        voiceCancelledRef.current ||
        voiceSessionIdRef.current !== sessionId
      ) {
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
          vybeApi.transcribeAssistantAudio(uri, abortController.signal, 'auto'),
        onTranscriptReady: async (transcript) => {
          if (
            voiceCancelledRef.current ||
            voiceSessionIdRef.current !== sessionId
          ) {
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
            const targetLangForTts = detectedLanguageRef.current || 'en';
            const ttsCapability = resolveAvailableTtsVoice(
              targetLangForTts,
              availableSpeechVoicesRef.current
            );
            if (!ttsCapability.supported && targetLangForTts !== 'en') {
              // Honestly skip TTS when native voice (e.g. Dogri) is unavailable; keep written reply & re-arm
              isSpeakingRef.current = false;
              setVoiceSessionState('idle');
              if (
                voiceChatActiveRef.current &&
                !voiceCancelledRef.current &&
                voiceSessionIdRef.current === sessionId &&
                modeRef.current === 'assistant'
              ) {
                void scheduleContinuousRearm(sessionId);
              }
              return;
            }
            isSpeakingRef.current = true;
            setVoiceSessionState('speaking');
            await speakStylistReply({
              replyText,
              speechDriver: Speech,
              language: ttsCapability.locale,
              voice: ttsCapability.voiceIdentifier,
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
      if (
        continuous &&
        (!voiceChatActiveRef.current || modeRef.current !== 'assistant')
      ) {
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
        if (
          voiceCancelledRef.current ||
          voiceSessionIdRef.current !== sessionId
        ) {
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
        if (
          voiceCancelledRef.current ||
          voiceSessionIdRef.current !== sessionId
        ) {
          await setAudioModeAsync({
            allowsRecording: false,
            playsInSilentMode: true,
          }).catch(() => {});
          recordingPhaseRef.current = 'idle';
          setVoiceState('idle');
          return;
        }

        await audioRecorder.prepareToRecordAsync();
        if (
          voiceCancelledRef.current ||
          voiceSessionIdRef.current !== sessionId
        ) {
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
    if (
      canListen &&
      recordingPhaseRef.current === 'idle' &&
      !isSpeakingRef.current
    ) {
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
        setStudioToast({
          variant: 'warning',
          title: 'Describe Your Event',
          message: 'Tell VYBE what event or style you are dressing for.',
        });
      }
      return null;
    }

    try {
      void Speech.stop().catch(() => {});
      setIsSpeakingReply(false);
      assistantSubmittingRef.current = true;
      setAssistantLoading(true);
      setAssistantError(null);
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
      const effectivePrompt = query || explicitOccasion || '';
      const orchestrated = await vybeApi.orchestrateMultiAgent({
        prompt: effectivePrompt,
        occasion: explicitOccasion ?? null,
        conversationId: currentConvId ?? null,
        preferredLanguage: 'auto',
        previousLanguage: detectedLanguageRef.current,
        ...weatherPayload,
      });

      if (orchestrated.detectedLanguage || orchestrated.replyLanguage) {
        detectedLanguageRef.current =
          orchestrated.replyLanguage || orchestrated.detectedLanguage || 'en';
      }

      const resolvedConvId =
        orchestrated.conversationId || currentConvId || 'local-multi-agent';
      activeConversationIdRef.current = orchestrated.conversationId || null;

      const resolvedOccasion =
        orchestrated.outfit?.occasion ||
        explicitOccasion ||
        activeConversation?.currentOccasion ||
        '';
      const nowIso = new Date().toISOString();
      const garmentIds = (orchestrated.outfit?.items || [])
        .map((item) => item?.garment?._id)
        .filter((id): id is string => Boolean(id));

      setActiveConversation((prev) => {
        const prevMessages = prev?.messages || [];
        return {
          _id: resolvedConvId,
          userId: prev?.userId || '',
          title: prev?.title || effectivePrompt.slice(0, 60),
          status: 'active',
          currentOccasion: resolvedOccasion,
          currentSeason: prev?.currentSeason || null,
          constraints: prev?.constraints || {
            avoidColors: [],
            preferredColors: [],
            requiredCategories: [],
          },
          messages: [
            ...prevMessages,
            {
              role: 'user',
              text: effectivePrompt,
              occasion: resolvedOccasion,
              season: prev?.currentSeason || null,
              createdAt: nowIso,
            },
            {
              role: 'assistant',
              text: orchestrated.reply,
              occasion: resolvedOccasion,
              season: prev?.currentSeason || null,
              combinationKey: orchestrated.outfit?.combinationKey || null,
              garmentIds,
              createdAt: nowIso,
            },
          ],
        };
      });

      setAssistantResult({
        success: orchestrated.success,
        mode: orchestrated.executionMode,
        intent: orchestrated.intent || {
          occasion: resolvedOccasion,
          colorHint: null,
          seasonHint: null,
          timeContext: null,
        },
        reply: orchestrated.reply,
        recommendedOutfit: orchestrated.outfit,
        alternatives: orchestrated.alternatives || [],
        clarificationRequired: orchestrated.clarificationRequired,
        clarificationOptions: orchestrated.clarificationOptions,
        weather: orchestrated.weather ?? null,
        weatherFallback: orchestrated.weatherFallback ?? null,
      });
      if (orchestrated.weather) {
        setWeatherContext(orchestrated.weather);
        setWeatherStatusNote(null);
      } else if (orchestrated.weatherFallback?.message) {
        setWeatherStatusNote(orchestrated.weatherFallback.message);
      }
      setSelectedAlternativeIndex(null);
      setAssistantPrompt('');
      return typeof orchestrated.reply === 'string' && orchestrated.reply.trim()
        ? orchestrated.reply.trim()
        : null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setAssistantError(msg);
      if (!voiceChatActiveRef.current) {
        setStudioToast({
          variant: 'error',
          title: 'Assistant Unavailable',
          message: msg,
        });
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

  const openTryOnStudio = useCallback((outfit: OutfitRecommendation) => {
    setPendingTryOnSeed(
      outfit,
      weatherLocationRef.current || weatherLocationInput.trim() || null
    );
    router.push('/tryon');
  }, [weatherLocationInput]);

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
    setDeleteSavedTargetId(id);
  };

  const confirmDeleteSaved = async () => {
    if (!deleteSavedTargetId) return;
    try {
      setDeletingSaved(true);
      await vybeApi.deleteSavedOutfit(deleteSavedTargetId);
      setDeleteSavedTargetId(null);
      setStudioToast({
        variant: 'info',
        title: 'Removed',
        message: 'Saved look removed from your collection.',
      });
      void loadSaved();
    } catch {
      setDeleteSavedTargetId(null);
      setStudioToast({
        variant: 'error',
        title: 'Could Not Remove',
        message: 'Could not delete saved look. Please try again.',
      });
    } finally {
      setDeletingSaved(false);
    }
  };

  const _conversationBadges = getSafeConversationBadges(activeConversation);
  void _conversationBadges;

  const studioHeaderBlock = (
    <>
      <View style={styles.studioHeaderWrap}>
        <Pressable
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/(tabs)')
          }
          hitSlop={8}
          style={({ pressed }) => [
            styles.studioBackBtn,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
        </Pressable>
        <View style={styles.flexOne}>
          <EditorialHeader
            eyebrow="FASHION LOOKBOOK"
            title="Outfit Studio"
            style={styles.studioEditorialHeader}
            rightSlot={
              mode === 'generate' && recommendations.length > 0 ? (
                <View style={styles.headerCountBadge}>
                  <Text style={styles.headerCountText} numberOfLines={1}>
                    {recommendations.length}{' '}
                    {recommendations.length === 1 ? 'LOOK' : 'LOOKS'}
                  </Text>
                </View>
              ) : mode === 'saved' && savedOutfits.length > 0 ? (
                <View style={styles.headerCountBadge}>
                  <Text style={styles.headerCountText} numberOfLines={1}>
                    {savedOutfits.length} SAVED
                  </Text>
                </View>
              ) : null
            }
          />
        </View>
      </View>

      <OutfitsModeTabs
        mode={mode}
        onSelectMode={setMode}
        showStyleCheckBar={mode !== 'assistant'}
        onOpenStyleCheck={openStandaloneStyleCheck}
      />

      {studioToast ? (
        <ToastBanner
          variant={studioToast.variant}
          title={studioToast.title}
          message={studioToast.message}
          onDismiss={() => setStudioToast(null)}
          style={styles.toastSpacing}
        />
      ) : null}
    </>
  );

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {mode === 'saved' ? (
        <ScreenContainer scrollable={false} edges={['top']}>
          <OutfitsSavedSection
            headerComponent={studioHeaderBlock}
            savedOutfits={savedOutfits}
            loading={loading}
            error={error}
            busyKey={busyKey}
            onRetry={() => void loadSaved()}
            onGenerateOutfits={() => setMode('generate')}
            onWearOutfit={(asRec, key, savedId, wearFeedback) =>
              void handleMarkWorn(asRec, key, savedId, wearFeedback)
            }
            onRateOutfit={(asRec, payload, key, savedId) =>
              handleRateFeedback(asRec, payload, key, savedId)
            }
            onStyleCheck={openStyleCheck}
            onTryOn={openTryOnStudio}
            onDeleteSaved={deleteSaved}
          />
        </ScreenContainer>
      ) : mode === 'assistant' ? (
        <ScreenContainer
          scrollable={false}
          edges={['top']}
          backgroundColor={VybeColors.canvas}
        >
          {/* Minimal ChatGPT-style Top Header */}
          <View style={styles.chatTopBar}>
            <View style={styles.chatTopBarLeft}>
              <Pressable
                onPress={() => setMode('generate')}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.chatHeaderIconBtn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Back to Outfits"
              >
                <AppIcon
                  name="chevron.left"
                  size={19}
                  color={VybeColors.inkStrong}
                />
              </Pressable>

              <Pressable
                onPress={() => void openHistoryDrawer()}
                hitSlop={8}
                style={({ pressed }) => [
                  styles.chatHeaderIconBtn,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Open chat history"
              >
                <AppIcon name="menu" size={20} color={VybeColors.inkStrong} />
              </Pressable>
            </View>

            <Text style={styles.chatHeaderTitle} numberOfLines={1}>
              AI Stylist
            </Text>

            <Pressable
              onPress={() => void handleStartNewConversation()}
              hitSlop={8}
              style={({ pressed }) => [
                styles.chatHeaderIconBtn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Start new chat"
            >
              <AppIcon name="plus" size={20} color={VybeColors.inkStrong} />
            </Pressable>
          </View>

          {/* Compact single-line collapsible weather pill */}
          <View style={styles.weatherPillRow}>
            <Pressable
              onPress={() => setWeatherSheetOpen(true)}
              hitSlop={6}
              style={({ pressed }) => [
                styles.compactWeatherPill,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Change weather location"
            >
              <AppIcon
                name="location"
                size={13}
                color={VybeColors.accent}
              />
              <Text style={styles.compactWeatherPillText} numberOfLines={1}>
                {weatherContext
                  ? `${(weatherContext.location.city || weatherContext.location.label.split(',')[0]).trim()} · ${Math.round(weatherContext.temperatureC)}°C`
                  : weatherLocationInput.trim()
                    ? weatherLocationInput.split(',')[0].trim()
                    : 'Set city'}
              </Text>
              <AppIcon
                name="chevron_down"
                size={13}
                color={VybeColors.mutedStone}
              />
            </Pressable>

            <Pressable
              onPress={() => setMode('generate')}
              hitSlop={6}
              style={styles.modeSwitchChip}
              accessibilityRole="button"
              accessibilityLabel="Switch to outfit generator"
            >
              <Text style={styles.modeSwitchChipText} numberOfLines={1}>
                Looks
              </Text>
            </Pressable>
          </View>

          {/* Main scrollable chat area */}
          <ScrollView
            style={styles.flexOne}
            contentContainerStyle={
              !activeConversation || activeConversation.messages.length === 0
                ? styles.chatEmptyScrollContent
                : styles.chatActiveScrollContent
            }
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <StatusBanner
              loading={assistantLoading}
              loadingText="Styling look from your wardrobe..."
              error={assistantError}
              onRetry={() => setAssistantError(null)}
            />

            {!activeConversation || activeConversation.messages.length === 0 ? (
              <View style={styles.chatWelcomeBlock}>
                <Text style={styles.chatWelcomeTitle} numberOfLines={1}>
                  What are we wearing?
                </Text>
                <View style={styles.starterChipsGrid}>
                  {STYLIST_STARTER_PROMPTS.map((starter) => {
                    const dynamicStarter = starter.includes('13°C')
                      ? weatherContext
                        ? `Smart casual for ${Math.round(weatherContext.temperatureC)}°C`
                        : 'Smart casual look'
                      : starter;
                    return (
                      <Pressable
                        key={starter}
                        onPress={() => void handleAskAssistant(dynamicStarter)}
                        style={({ pressed }) => [
                          styles.starterChip,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={dynamicStarter}
                      >
                        <Text style={styles.starterChipText} numberOfLines={1}>
                          {dynamicStarter}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : (
              <OutfitsAssistantThread
                activeConversation={activeConversation}
                assistantResult={assistantResult}
                assistantLoading={assistantLoading}
                assistantError={assistantError}
                selectedAlternativeIndex={selectedAlternativeIndex}
                busyKey={busyKey}
                onSelectClarification={(option) =>
                  void handleAskAssistant('', option)
                }
                onSelectAlternative={setSelectedAlternativeIndex}
                onSaveOutfit={(outfit, key) =>
                  void handleSaveOutfit(outfit, key)
                }
                onWearOutfit={(outfit, key, wearFeedback) =>
                  void handleMarkWorn(outfit, key, undefined, wearFeedback)
                }
                onFeedbackOutfit={(outfit, action, key) =>
                  void handleFeedback(outfit, action, key)
                }
                onRateOutfit={(outfit, payload, key) =>
                  handleRateFeedback(outfit, payload, key)
                }
                onStyleCheck={openStyleCheck}
                onTryOn={openTryOnStudio}
              />
            )}
          </ScrollView>

          {/* Pinned bottom ChatGPT-style pill input bar */}
          <View style={styles.chatComposerDock}>
            <OutfitsAssistantComposer
              hasActiveConversation={Boolean(
                activeConversation && activeConversation.messages.length > 0
              )}
              assistantPrompt={assistantPrompt}
              assistantLoading={assistantLoading}
              voiceChatActive={voiceChatActive}
              voiceState={voiceState}
              voiceSessionState={voiceSessionState}
              isSpeakingReply={isSpeakingReply}
              recordingDurationMillis={recorderState.durationMillis}
              voiceError={voiceError}
              onChangePrompt={setAssistantPrompt}
              onSubmitPrompt={(preset) => void handleAskAssistant(preset)}
              onToggleVoiceChat={() => void toggleVoiceChatSession()}
              onInterruptVoice={() => void interruptVoiceResponse()}
              onStopOneOffSpeech={() => void stopAssistantSpeech()}
              onDismissVoiceError={() => {
                setVoiceError(null);
                if (voiceState === 'error') {
                  setVoiceState('idle');
                }
              }}
            />
          </View>
        </ScreenContainer>
      ) : (
        <ScreenContainer edges={['top']} contentContainerStyle={styles.scrollContent}>
          {studioHeaderBlock}

          {mode === 'generate' ? (
            <OutfitsGenerateSection
              selectedOccasion={selectedOccasion}
              selectedSeason={selectedSeason}
              engineMode={engineMode}
              recommendations={recommendations}
              loading={loading}
              error={error}
              readinessMessage={readinessMessage}
              busyKey={busyKey}
              onSelectOccasion={handleOccasionChange}
              onSelectSeason={handleSeasonChange}
              onGenerate={() =>
                void loadRecommendations(
                  selectedOccasion,
                  selectedSeasonRef.current,
                  false
                )
              }
              onSaveOutfit={(outfit, key) => void handleSaveOutfit(outfit, key)}
              onWearOutfit={(outfit, key, wearFeedback) =>
                void handleMarkWorn(outfit, key, undefined, wearFeedback)
              }
              onFeedbackOutfit={(outfit, action, key) =>
                void handleFeedback(outfit, action, key)
              }
              onRateOutfit={(outfit, payload, key) =>
                handleRateFeedback(outfit, payload, key)
              }
              onStyleCheck={openStyleCheck}
              onTryOn={openTryOnStudio}
            />
          ) : null}
        </ScreenContainer>
      )}

      <ChatHistoryDrawer
        visible={historyDrawerOpen}
        conversations={historyConversations}
        activeConversationId={activeConversation?._id}
        loading={historyLoading}
        onClose={() => setHistoryDrawerOpen(false)}
        onSelectConversation={(id) => void handleSelectHistoryConversation(id)}
        onDeleteConversation={(id) => void handleDeleteHistoryConversation(id)}
        onNewChat={() => void handleStartNewConversation()}
      />

      <BottomSheetModal
        visible={weatherSheetOpen}
        title="Weather Location"
        onClose={() => setWeatherSheetOpen(false)}
        maxHeightRatio={0.65}
      >
        <WeatherContextStrip
          weatherContext={weatherContext}
          weatherLoading={weatherLoading}
          weatherStatusNote={weatherStatusNote}
          weatherLocationInput={weatherLocationInput}
          attributionText={
            weatherContext?.attribution ||
            'Weather data by Open-Meteo.com (CC BY 4.0)'
          }
          onLocationInputChange={setWeatherLocationInput}
          onDetectGps={() =>
            void refreshLiveWeather({ locationMode: 'redetect' })
          }
          onRefreshWeather={() =>
            void refreshLiveWeather({ locationMode: 'refresh' })
          }
          onApplyManualCity={() => {
            void refreshLiveWeather({ manualCity: weatherLocationInput });
            setWeatherSheetOpen(false);
          }}
        />
      </BottomSheetModal>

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

      <ConfirmationDialog
        visible={Boolean(deleteSavedTargetId)}
        eyebrow="SAVED"
        title="Remove saved look?"
        message="This removes the look from your Saved Looks collection."
        confirmLabel="Remove"
        cancelLabel="Keep Look"
        destructive
        busy={deletingSaved}
        onConfirm={() => void confirmDeleteSaved()}
        onCancel={() => setDeleteSavedTargetId(null)}
      />

      <ConfirmationDialog
        visible={Boolean(pendingCityOverwrite)}
        eyebrow="WEATHER LOCATION"
        title="Update Saved City?"
        message={
          pendingCityOverwrite
            ? `Replace your selected city "${pendingCityOverwrite.currentCity}" with detected location "${pendingCityOverwrite.detectedCity}"?`
            : ''
        }
        confirmLabel="Use Detected"
        cancelLabel="Keep Current"
        onConfirm={() => {
          const resolver = pendingCityOverwrite?.resolve;
          setPendingCityOverwrite(null);
          resolver?.(true);
        }}
        onCancel={() => {
          const resolver = pendingCityOverwrite?.resolve;
          setPendingCityOverwrite(null);
          resolver?.(false);
        }}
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
    transform: [{ scale: VybeMotion.pressScale }],
  },
  toastSpacing: {
    marginBottom: VybeSpacing.md,
  },
  studioHeaderWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
  },
  studioBackBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioEditorialHeader: {
    marginBottom: 0,
  },
  headerCountBadge: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.white,
  },
  headerCountText: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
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
    letterSpacing: 0.3,
    color: VybeColors.atelierOlive,
  },
  conciergeTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 24,
    lineHeight: 28,
    color: VybeColors.ink,
    marginTop: 2,
  },
  newChatBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvasWarm,
  },
  newChatBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  contextBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: VybeSpacing.sm,
  },
  contextBadge: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.sageMist,
  },
  contextBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.8,
    color: VybeColors.atelierOlive,
  },
  contextBadgeWarn: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.errorBg,
  },
  contextBadgeWarnText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.8,
    color: VybeColors.error,
  },
  agentSummaryCard: {
    marginBottom: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  agentBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  agentModeBadge: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvasWarm,
  },
  agentModeBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.8,
    color: VybeColors.slateInk,
  },
  agentDegradedBox: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.errorBg,
  },
  agentDegradedText: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.error,
  },
  agentSectionBlock: {
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
    gap: 2,
  },
  agentSectionLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
  },
  agentSectionText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  agentSectionSubtext: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
  agentDealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  agentDealTitle: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  agentDealMeta: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  chatTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    marginBottom: VybeSpacing.xs,
  },
  chatTopBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chatHeaderIconBtn: {
    width: 38,
    height: 38,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatHeaderTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    color: VybeColors.inkStrong,
  },
  weatherPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
  },
  compactWeatherPill: {
    maxWidth: '78%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  compactWeatherPillText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.slateInk,
    flexShrink: 1,
  },
  modeSwitchChip: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.accentTint,
  },
  modeSwitchChipText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.accent,
  },
  chatEmptyScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: VybeSpacing.lg,
  },
  chatActiveScrollContent: {
    paddingBottom: VybeSpacing.md,
  },
  chatWelcomeBlock: {
    alignItems: 'center',
    gap: VybeSpacing.md,
  },
  chatWelcomeTitle: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 26,
    color: VybeColors.inkStrong,
    textAlign: 'center',
  },
  starterChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
  },
  starterChip: {
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: 10,
  },
  starterChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 13,
    color: VybeColors.ink,
  },
  chatComposerDock: {
    paddingTop: VybeSpacing.xs,
    paddingBottom: VybeSpacing.sm,
  },
});

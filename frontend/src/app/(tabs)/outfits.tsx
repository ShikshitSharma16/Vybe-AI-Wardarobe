import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
} from '@/types/vybe';
import {
  TODAY_SEASONS,
  TodaySeasonOption,
  hasExactSeasonMatch,
  resolveInitialTodaySeason,
  resolveSeasonQueryParam,
} from '@/utils/todaysPick';
import {
  getAlternativeMissingItemLookupKey,
  getSavedOutfitKey,
  mapSavedOutfitToRecommendation,
} from '@/utils/shopping';

type StudioMode = 'generate' | 'assistant' | 'saved';

const ASSISTANT_PRESETS = [
  'I have a formal event tomorrow. Choose an outfit for me.',
  'I have a wedding this weekend.',
  'Suggest a smart office outfit in dark colors.',
  'Casual college outfit for today.',
];

const FOLLOWUP_QUICK_CHIPS = [
  'Suggest another option',
  'Make it more formal',
  'Avoid black',
  'Use my jacket',
  'Make it suitable for winter',
  'Show me something casual instead',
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

            lastSavedProfileSeasonRef.current = savedSeason;
          } catch {
            // Keep existing or default season if profile sync fails transiently
          }
        }

        const res = await vybeApi.recommendOutfits(
          occasion,
          6,
          resolveSeasonQueryParam(activeSeason)
        );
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
    []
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
            occasion: conv.currentOccasion || 'Casual',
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

  useFocusEffect(
    useCallback(() => {
      if (mode === 'generate') {
        void loadRecommendations(selectedOccasion);
      } else if (mode === 'saved') {
        void loadSaved();
      } else if (mode === 'assistant') {
        void loadActiveConversation();
      }
    }, [
      mode,
      selectedOccasion,
      loadRecommendations,
      loadSaved,
      loadActiveConversation,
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
    activeConversationIdRef.current = null;
    setActiveConversation(null);
    setAssistantResult(null);
    setSelectedAlternativeIndex(null);
    setAssistantError(null);
    setAssistantPrompt('');
    if (prevId) {
      try {
        await vybeApi.deleteConversation(prevId);
      } catch {
        // Local reset still lets the user start a clean conversation
      }
    }
  };

  const handleAskAssistant = async (
    customPrompt?: string,
    explicitOccasion?: string
  ) => {
    if (assistantSubmittingRef.current) return;
    const query = (customPrompt ?? assistantPrompt).trim();
    if (!query && !explicitOccasion) {
      Alert.alert(
        'Describe your event',
        'Tell VYBE what event or style you are dressing for.'
      );
      return;
    }

    try {
      assistantSubmittingRef.current = true;
      setAssistantLoading(true);
      setAssistantError(null);
      let res;
      const currentConvId =
        activeConversationIdRef.current || activeConversation?._id;
      if (currentConvId) {
        try {
          res = await vybeApi.sendConversationMessage(currentConvId, {
            prompt: query,
            occasion: explicitOccasion ?? null,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (msg.includes('not found') || msg.includes('invalid conversation')) {
            activeConversationIdRef.current = null;
            setActiveConversation(null);
            res = await vybeApi.createConversation({
              prompt: query || explicitOccasion || '',
              occasion: explicitOccasion ?? null,
            });
          } else {
            throw err;
          }
        }
      } else {
        res = await vybeApi.createConversation({
          prompt: query || explicitOccasion || '',
          occasion: explicitOccasion ?? null,
        });
      }

      activeConversationIdRef.current = res.conversation?._id || null;
      setActiveConversation(res.conversation);
      setAssistantResult(res);
      setSelectedAlternativeIndex(null);
      setAssistantPrompt('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please try again.';
      setAssistantError(msg);
      Alert.alert('Assistant unavailable', msg);
    } finally {
      assistantSubmittingRef.current = false;
      setAssistantLoading(false);
    }
  };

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

              {activeConversation ? (
                <View style={styles.contextBadgesRow}>
                  <View style={styles.contextBadge}>
                    <Text style={styles.contextBadgeText}>
                      OCCASION · {activeConversation.currentOccasion.toUpperCase()}
                    </Text>
                  </View>
                  {activeConversation.currentSeason ? (
                    <View style={styles.contextBadge}>
                      <Text style={styles.contextBadgeText}>
                        SEASON · {activeConversation.currentSeason.toUpperCase()}
                      </Text>
                    </View>
                  ) : null}
                  {(activeConversation.constraints?.avoidColors || []).map(
                    (c) => (
                      <View key={`avoid-${c}`} style={styles.contextBadgeWarn}>
                        <Text style={styles.contextBadgeWarnText}>
                          AVOID · {c.toUpperCase()}
                        </Text>
                      </View>
                    )
                  )}
                  {(activeConversation.constraints?.requiredCategories || []).map(
                    (cat) => (
                      <View key={`req-${cat}`} style={styles.contextBadge}>
                        <Text style={styles.contextBadgeText}>
                          INCLUDE · {cat.toUpperCase()}
                        </Text>
                      </View>
                    )
                  )}
                </View>
              ) : null}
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
                            : msg.occasion
                              ? `VYBE · ${msg.occasion.toUpperCase()}${
                                  msg.season ? ` · ${msg.season.toUpperCase()}` : ''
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
                accessibilityLabel="Styling prompt input"
              />

              <Pressable
                style={({ pressed }) => [
                  styles.askBtn,
                  assistantLoading && styles.disabled,
                  pressed && !assistantLoading && styles.pressed,
                ]}
                onPress={() => void handleAskAssistant()}
                disabled={assistantLoading}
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
                          const altMissing = Array.isArray(alt.missingItems)
                            ? alt.missingItems
                            : [];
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
});

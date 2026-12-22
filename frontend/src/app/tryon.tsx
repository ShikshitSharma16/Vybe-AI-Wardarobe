import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image as RNImage,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon } from '@/components/vybe/AppIcon';
import { BottomSheetModal } from '@/components/vybe/BottomSheetModal';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { EmptyStateCard } from '@/components/vybe/EmptyStateCard';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { TryOnCompletionPanel } from '@/components/vybe/TryOnCompletionPanel';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  VybeAlpha,
  VybeBreakpoints,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import type {
  OutfitRecommendation,
  TryOnConfigResponse,
  TryOnEvaluateResponse,
  TryOnJob,
  TryOnModelType,
  TryOnUnownedItem,
  VerifiedDealItem,
} from '@/types/vybe';
import { mapSavedOutfitToRecommendation } from '@/utils/shopping';
import {
  BUILTIN_STUDIO_MODELS,
  TRYON_EXPERIMENT_CATEGORIES,
  TryOnOutfitSeed,
  buildTryOnContextKey,
  consumePendingTryOnSeed,
  getTryOnSession,
  isCategorySupportedByWearo,
  isValidHttpsProductUrl,
  mapTryOnErrorMessage,
  patchTryOnSession,
  resetTryOnSession,
  validatePersonalTryOnSelection,
} from '@/utils/tryOn';

const BUILTIN_MODEL_ASSETS: Record<'studio-woman' | 'studio-man', number> = {
  'studio-woman': require('../../assets/tryon-models/model-woman-studio.jpg'),
  'studio-man': require('../../assets/tryon-models/model-man-studio.jpg'),
};

export default function VirtualTryOnScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isWideLayout = width >= VybeBreakpoints.tablet;

  const initialSession = getTryOnSession();
  const [config, setConfig] = useState<TryOnConfigResponse | null>(null);
  const [modelType, setModelType] = useState<TryOnModelType>(initialSession.modelType);
  const [builtinModelId, setBuiltinModelId] = useState<'studio-woman' | 'studio-man'>(
    initialSession.builtinModelId
  );
  const [personalPhotoUri, setPersonalPhotoUri] = useState<string | null>(
    initialSession.personalPhotoUri
  );
  const [photoConsentGranted, setPhotoConsentGranted] = useState(
    initialSession.photoConsentGranted
  );
  const [fitDisclaimerAccepted, setFitDisclaimerAccepted] = useState(
    initialSession.fitDisclaimerAccepted
  );

  const [outfitTitle, setOutfitTitle] = useState(initialSession.outfitTitle);
  const [occasion, setOccasion] = useState(initialSession.occasion);
  const [outfitId, setOutfitId] = useState<string | null>(initialSession.outfitId);
  const [selectedGarmentIds, setSelectedGarmentIds] = useState<string[]>(
    initialSession.selectedGarmentIds
  );
  const [unownedItems, setUnownedItems] = useState<TryOnUnownedItem[]>(
    initialSession.unownedItems
  );
  const [wishlistTempIds, setWishlistTempIds] = useState<string[]>(
    initialSession.wishlistTempIds
  );
  const [weatherLocation, setWeatherLocation] = useState<string | null>(
    initialSession.weatherLocation
  );

  const [evaluation, setEvaluation] = useState<TryOnEvaluateResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  const [activeJob, setActiveJob] = useState<TryOnJob | null>(
    initialSession.latestResultJob
  );
  const [generating, setGenerating] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(
    initialSession.latestResultUri
  );
  const [previewContextKey, setPreviewContextKey] = useState<string | null>(
    initialSession.latestResultContextKey
  );
  const [viewMode, setViewMode] = useState<'result' | 'original'>(
    initialSession.viewMode
  );
  const [statusFeedback, setStatusFeedback] = useState<{
    variant: 'error' | 'warning' | 'success' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const [outfitPickerOpen, setOutfitPickerOpen] = useState(false);
  const [availableOutfits, setAvailableOutfits] = useState<OutfitRecommendation[]>([]);
  const [loadingOutfits, setLoadingOutfits] = useState(false);

  // Add unowned temporary item modal state
  const [unownedSheetOpen, setUnownedSheetOpen] = useState(false);
  const [unownedTab, setUnownedTab] = useState<'shopping' | 'upload' | 'url'>('shopping');
  const [shopQuery, setShopQuery] = useState('');
  const [shopLoading, setShopLoading] = useState(false);
  const [shopResults, setShopResults] = useState<VerifiedDealItem[]>([]);
  const [draftName, setDraftName] = useState('');
  const [draftCategory, setDraftCategory] = useState<string>('Shirt');
  const [draftColor, setDraftColor] = useState('Black');
  const [draftImageUrl, setDraftImageUrl] = useState('');
  const [uploadingTempPhoto, setUploadingTempPhoto] = useState(false);

  const evalAbortRef = useRef<AbortController | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);
  const generatingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      evalAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    patchTryOnSession({
      modelType,
      builtinModelId,
      personalPhotoUri,
      photoConsentGranted,
      fitDisclaimerAccepted,
      outfitId,
      outfitTitle,
      occasion,
      weatherLocation,
      selectedGarmentIds,
      unownedItems,
      latestResultUri: previewUri,
      latestResultContextKey: previewContextKey,
      latestResultJob: activeJob,
      viewMode,
      wishlistTempIds,
    });
  }, [
    activeJob,
    builtinModelId,
    fitDisclaimerAccepted,
    modelType,
    occasion,
    outfitId,
    outfitTitle,
    personalPhotoUri,
    photoConsentGranted,
    previewContextKey,
    previewUri,
    selectedGarmentIds,
    unownedItems,
    viewMode,
    weatherLocation,
    wishlistTempIds,
  ]);

  const currentContextKey = useMemo(
    () =>
      buildTryOnContextKey({
        modelType,
        builtinModelId,
        personalPhotoUri,
        garmentIds: selectedGarmentIds,
        unownedItemIds: unownedItems.map((it) => it.tempId),
      }),
    [builtinModelId, modelType, personalPhotoUri, selectedGarmentIds, unownedItems]
  );

  // Persistent session: keep latest successful result visible while generating another outfit or after errors
  const hasGeneratedResult = Boolean(previewUri);
  const validPreviewUri =
    previewUri && viewMode === 'result' ? previewUri : null;

  const runCompletenessEvaluation = useCallback(
    async (
      garmentIds: string[],
      meta: { occasion: string; title: string; location: string | null }
    ) => {
      if (garmentIds.length === 0) {
        setEvaluation(null);
        return;
      }

      evalAbortRef.current?.abort();
      const controller = new AbortController();
      evalAbortRef.current = controller;
      setEvaluating(true);

      try {
        const res = await vybeApi.evaluateTryOnOutfit(
          {
            garmentIds,
            occasion: meta.occasion,
            title: meta.title,
            location: meta.location,
          },
          controller.signal
        );
        if (!mountedRef.current || controller.signal.aborted) return;
        setEvaluation(res);
      } catch (err) {
        if (controller.signal.aborted || !mountedRef.current) return;
        setStatusFeedback({
          variant: 'warning',
          title: 'Completeness Sync Warning',
          message: mapTryOnErrorMessage(
            err,
            'Could not refresh completeness details.'
          ),
        });
      } finally {
        if (mountedRef.current && evalAbortRef.current === controller) {
          setEvaluating(false);
        }
      }
    },
    []
  );

  const applyOutfitSeed = useCallback(
    (seed: TryOnOutfitSeed) => {
      // Preserve persistent base photo/model and latest successful preview until user generates a new one
      requestSeqRef.current += 1;
      setGenerating(false);
      setStatusFeedback(null);

      setOutfitId(seed.outfitId || null);
      setOutfitTitle(seed.title);
      setOccasion(seed.occasion);
      setSelectedGarmentIds(seed.garmentIds);
      if (seed.location !== undefined) {
        setWeatherLocation(seed.location || null);
      }

      void runCompletenessEvaluation(seed.garmentIds, {
        occasion: seed.occasion,
        title: seed.title,
        location: seed.location ?? weatherLocation,
      });
    },
    [runCompletenessEvaluation, weatherLocation]
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const initStudio = async () => {
        try {
          const cfg = await vybeApi.getTryOnConfig();
          if (!cancelled && mountedRef.current) {
            setConfig(cfg);
          }
        } catch {
          // Non-blocking config read
        }

        const seed = consumePendingTryOnSeed();
        if (seed && seed.garmentIds.length > 0) {
          applyOutfitSeed(seed);
          return;
        }

        if (selectedGarmentIds.length === 0) {
          try {
            const recRes = await vybeApi.recommendOutfits('auto', 5);
            if (!cancelled && mountedRef.current && recRes.outfits.length > 0) {
              const first = recRes.outfits[0];
              applyOutfitSeed({
                outfitId: first.combinationKey || null,
                title: first.title || 'Featured Look',
                occasion: first.occasion || 'Casual',
                garmentIds: (first.items || [])
                  .map((i) => i.garment?._id)
                  .filter(Boolean),
              });
            }
          } catch {
            // User can pick from Saved Looks or Wardrobe via Switch Outfit
          }
        }
      };

      void initStudio();
      return () => {
        cancelled = true;
      };
    }, [applyOutfitSeed, selectedGarmentIds.length])
  );

  const handleOpenOutfitPicker = async () => {
    setOutfitPickerOpen(true);
    setLoadingOutfits(true);
    try {
      const [recRes, savedRes] = await Promise.all([
        vybeApi.recommendOutfits('auto', 5),
        vybeApi.getSavedOutfits(),
      ]);
      const savedMapped = (savedRes.outfits || []).map(
        mapSavedOutfitToRecommendation
      );
      setAvailableOutfits([...recRes.outfits, ...savedMapped]);
    } catch {
      // Keep any previously loaded outfits
    } finally {
      if (mountedRef.current) setLoadingOutfits(false);
    }
  };

  const handlePickPersonalPhoto = async (source: 'library' | 'camera') => {
    setStatusFeedback(null);
    const perm =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      setStatusFeedback({
        variant: 'warning',
        title: 'Permission Required',
        message: 'Allow photo access to upload a full-body portrait.',
      });
      return;
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.85,
          });

    if (result.canceled || !result.assets?.[0]) return;
    const picked = result.assets[0];
    const check = validatePersonalTryOnSelection(picked);
    if (!check.ok) {
      setStatusFeedback({
        variant: 'error',
        title: 'Unsupported Photograph',
        message: check.reason || 'Please select a valid full-body image.',
      });
      return;
    }

    requestSeqRef.current += 1;
    setModelType('personal');
    setPersonalPhotoUri(picked.uri);
    setViewMode('original');
    setGenerating(false);
  };

  const handleDeletePersonalPhoto = () => {
    requestSeqRef.current += 1;
    setPersonalPhotoUri(null);
    setPhotoConsentGranted(false);
    setFitDisclaimerAccepted(false);
    setPreviewUri(null);
    setPreviewContextKey(null);
    setActiveJob(null);
    setGenerating(false);
    setModelType('builtin');
  };

  const handleDeletePreviewOrJob = async () => {
    requestSeqRef.current += 1;
    const jobIdToDelete = activeJob?._id || activeJobIdRef.current;
    activeJobIdRef.current = null;
    resetTryOnSession();
    setGenerating(false);
    setPreviewUri(null);
    setPreviewContextKey(null);
    setActiveJob(null);
    setUnownedItems([]);
    setWishlistTempIds([]);
    setPersonalPhotoUri(null);
    setPhotoConsentGranted(false);
    setFitDisclaimerAccepted(false);
    setModelType('builtin');
    setViewMode('original');

    if (jobIdToDelete) {
      try {
        await vybeApi.deleteTryOnJob(jobIdToDelete);
      } catch {
        // Best-effort server purge
      }
    }
  };

  const handleAddGarment = (garmentId: string) => {
    if (selectedGarmentIds.includes(garmentId)) return;
    const nextIds = [...selectedGarmentIds, garmentId];
    requestSeqRef.current += 1;
    setSelectedGarmentIds(nextIds);
    void runCompletenessEvaluation(nextIds, {
      occasion,
      title: outfitTitle,
      location: weatherLocation,
    });
  };

  const handleRemoveGarment = (garmentId: string) => {
    if (selectedGarmentIds.length + unownedItems.length <= 1) return;
    const nextIds = selectedGarmentIds.filter((id) => id !== garmentId);
    requestSeqRef.current += 1;
    setSelectedGarmentIds(nextIds);
    void runCompletenessEvaluation(nextIds, {
      occasion,
      title: outfitTitle,
      location: weatherLocation,
    });
  };

  const handleRemoveUnownedItem = (tempId: string) => {
    setUnownedItems((prev) => prev.filter((it) => it.tempId !== tempId));
  };

  const handleToggleWishlistTempItem = (tempId: string) => {
    setWishlistTempIds((prev) =>
      prev.includes(tempId) ? prev.filter((id) => id !== tempId) : [...prev, tempId]
    );
    setStatusFeedback({
      variant: 'success',
      title: 'Wishlist Updated',
      message: 'Saved for shopping consideration only — not added to wardrobe or purchases.',
    });
  };

  const handleSearchShoppingForTryOn = async () => {
    const q = shopQuery.trim();
    if (!q) return;
    setShopLoading(true);
    try {
      const res = await vybeApi.searchBudgetAwareSales({
        query: q,
        category: 'All',
      });
      setShopResults((res.deals || []).filter((d) => isValidHttpsProductUrl(d.imageUrl)));
    } catch {
      setShopResults([]);
    } finally {
      if (mountedRef.current) setShopLoading(false);
    }
  };

  const handlePickTempUnownedImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStatusFeedback({
        variant: 'warning',
        title: 'Permission Required',
        message: 'Allow photo access to experiment with a temporary item image.',
      });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const picked = result.assets[0];
    setUploadingTempPhoto(true);
    try {
      const uploadedUrl = await vybeApi.uploadImage(picked.uri);
      setDraftImageUrl(uploadedUrl);
      if (!draftName.trim()) {
        setDraftName(`Temp ${draftCategory}`);
      }
    } catch (err) {
      setStatusFeedback({
        variant: 'error',
        title: 'Upload Failed',
        message: err instanceof Error ? err.message : 'Could not upload temporary item image.',
      });
    } finally {
      if (mountedRef.current) setUploadingTempPhoto(false);
    }
  };

  const handleAddDraftUnownedItem = () => {
    const name = draftName.trim();
    const imageUrl = draftImageUrl.trim();
    if (!name || !isValidHttpsProductUrl(imageUrl)) {
      setStatusFeedback({
        variant: 'warning',
        title: 'Details Required',
        message: 'Provide an item name and a valid https:// image URL.',
      });
      return;
    }
    const nextItem: TryOnUnownedItem = {
      tempId: `temp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name,
      category: draftCategory,
      color: draftColor.trim() || 'Neutral',
      imageUrl,
      ownership: 'unowned',
      source: unownedTab === 'upload' ? 'upload' : 'url',
    };
    setUnownedItems((prev) => [...prev, nextItem]);
    setDraftName('');
    setDraftImageUrl('');
    setUnownedSheetOpen(false);
  };

  const handleGenerateTryOn = async () => {
    if (generating || generatingRef.current) return;
    setStatusFeedback(null);

    if (selectedGarmentIds.length === 0 && unownedItems.length === 0) {
      setStatusFeedback({
        variant: 'warning',
        title: 'Select an Outfit',
        message: 'Choose an owned or temporary item before generating a Virtual Try-On preview.',
      });
      return;
    }

    if (modelType === 'personal') {
      if (!personalPhotoUri) {
        setStatusFeedback({
          variant: 'warning',
          title: 'Personal Photo Missing',
          message: 'Upload a full-body photograph or select a Studio Model.',
        });
        return;
      }
      if (!photoConsentGranted || !fitDisclaimerAccepted) {
        setStatusFeedback({
          variant: 'warning',
          title: 'Consent Required',
          message:
            'Confirm both the temporary photo processing consent and AI fit disclaimer below.',
        });
        return;
      }
    }

    if (evaluation && !evaluation.tryOnCompatibility.canGenerate) {
      setStatusFeedback({
        variant: 'warning',
        title: 'Unsupported Categories',
        message:
          'Selected pieces are footwear/accessories only. Add a top, bottom, or outerwear layer for Try-On synthesis.',
      });
      return;
    }

    const requestSeq = ++requestSeqRef.current;
    const targetContextKey = currentContextKey;
    generatingRef.current = true;
    setGenerating(true);

    try {
      const selectedBuiltin =
        BUILTIN_STUDIO_MODELS.find((m) => m.id === builtinModelId) ||
        BUILTIN_STUDIO_MODELS[0];
      const resolvedPersonUri =
        modelType === 'personal'
          ? (personalPhotoUri as string)
          : RNImage.resolveAssetSource(BUILTIN_MODEL_ASSETS[selectedBuiltin.id]).uri;

      const createRes = await vybeApi.createTryOnJob({
        modelType,
        builtinModelId: modelType === 'builtin' ? builtinModelId : null,
        personImageUri: resolvedPersonUri,
        outfitId,
        outfitTitle,
        occasion,
        selectedGarmentIds,
        unownedItems,
        photoConsentGranted:
          modelType === 'personal' ? photoConsentGranted : true,
        fitDisclaimerAccepted:
          modelType === 'personal' ? fitDisclaimerAccepted : true,
      });

      if (!mountedRef.current || requestSeq !== requestSeqRef.current) {
        void vybeApi.deleteTryOnJob(createRes.job._id).catch(() => {});
        return;
      }

      activeJobIdRef.current = createRes.job._id;
      setActiveJob(createRes.job);

      // Poll until completed / failed / cancelled / superseded (Wearo can take >60s; 160s provider timeout)
      const deadline = Date.now() + 210_000;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) {
          return;
        }

        const statusRes = await vybeApi.getTryOnJobStatus(createRes.job._id);
        if (!mountedRef.current || requestSeq !== requestSeqRef.current) {
          return;
        }

        setActiveJob(statusRes.job);

        if (statusRes.job.status === 'completed') {
          const imgUrl = vybeApi.resolveProtectedTryOnImageUrl(
            statusRes.job.resultImagePath
          );
          if (!imgUrl) {
            throw new Error('Try-On completed without an image URL.');
          }
          setPreviewUri(`${imgUrl}?t=${Date.now()}`);
          setPreviewContextKey(targetContextKey);
          setViewMode('result');
          generatingRef.current = false;
          setGenerating(false);
          return;
        }

        if (
          statusRes.job.status === 'failed' ||
          statusRes.job.status === 'cancelled'
        ) {
          const jobErr = new Error(
            statusRes.job.errorMessage || 'Virtual Try-On generation failed.'
          ) as Error & { code?: string };
          if (statusRes.job.errorCode) {
            jobErr.code = statusRes.job.errorCode;
          }
          throw jobErr;
        }
      }

      const timeoutErr = new Error(
        'Virtual Try-On timed out. Please retry.'
      ) as Error & { code?: string };
      timeoutErr.code = 'TRYON_TIMEOUT';
      throw timeoutErr;
    } catch (err) {
      if (!mountedRef.current || requestSeq !== requestSeqRef.current) return;
      generatingRef.current = false;
      setGenerating(false);
      setStatusFeedback({
        variant: 'error',
        title: 'Try-On Unavailable',
        message: mapTryOnErrorMessage(err),
      });
    } finally {
      if (requestSeq === requestSeqRef.current) {
        generatingRef.current = false;
      }
    }
  };

  const selectedBuiltin =
    BUILTIN_STUDIO_MODELS.find((m) => m.id === builtinModelId) ||
    BUILTIN_STUDIO_MODELS[0];

  const modelPreviewSource = validPreviewUri
    ? { uri: validPreviewUri, headers: vybeApi.getAuthHeaders() }
    : modelType === 'personal' && personalPhotoUri
      ? { uri: personalPhotoUri }
      : BUILTIN_MODEL_ASSETS[selectedBuiltin.id];

  const unsupportedItems = evaluation?.tryOnCompatibility.unsupportedItems || [];

  const renderModelPreviewStage = () => (
    <View style={styles.stageColumn}>
      <View style={styles.previewCard}>
        <View style={styles.previewFrame}>
          <Image
            source={modelPreviewSource}
            style={styles.previewImage}
            contentFit="contain"
            transition={200}
            cachePolicy="none"
          />

          {/* Honest Preview Provenance Tag */}
          <View style={styles.previewTopBar}>
            <View
              style={[
                styles.provenanceBadge,
                validPreviewUri && styles.provenanceBadgeAi,
              ]}
            >
              <AppIcon
                name={validPreviewUri ? 'sparkles' : 'person'}
                size={12}
                color={validPreviewUri ? VybeColors.softGold : VybeColors.white}
                active
              />
              <Text style={styles.provenanceText}>
                {validPreviewUri
                  ? 'AI VIRTUAL TRY-ON PREVIEW'
                  : modelType === 'personal'
                    ? personalPhotoUri
                      ? 'PERSONAL MODEL'
                      : 'SELECT PHOTO'
                    : selectedBuiltin.label.toUpperCase()}
              </Text>
            </View>

            {validPreviewUri ? (
              <Pressable
                onPress={() => void handleDeletePreviewOrJob()}
                style={styles.deleteIconBtn}
                accessibilityRole="button"
                accessibilityLabel="Delete generated preview"
              >
                <AppIcon name="trash" size={16} color={VybeColors.white} />
              </Pressable>
            ) : null}
          </View>

          {generating ? (
            <View style={styles.generatingOverlay}>
              <ActivityIndicator size="large" color={VybeColors.softGold} />
              <Text style={styles.generatingTitle}>
                {activeJob?.progress?.totalSteps
                  ? `Layer ${activeJob.progress.currentStep} of ${activeJob.progress.totalSteps}`
                  : 'Preparing Try-On…'}
              </Text>
              {activeJob?.progress?.activeLayer ? (
                <Text style={styles.generatingSub}>
                  {activeJob.progress.activeLayer}
                </Text>
              ) : null}
              <VybeButton
                label="Cancel"
                variant="secondary"
                size="compact"
                onPress={() => void handleDeletePreviewOrJob()}
                style={styles.cancelOverlayBtn}
              />
            </View>
          ) : null}
        </View>

        {/* Outfit Header & Switcher */}
        <View style={styles.outfitHeaderBar}>
          <View style={styles.flexOne}>
            <Text style={styles.outfitEyebrow}>{occasion.toUpperCase()}</Text>
            <Text style={styles.outfitTitle} numberOfLines={1}>
              {outfitTitle}
            </Text>
          </View>
          <VybeButton
            label="Switch Look"
            variant="secondary"
            size="compact"
            onPress={() => void handleOpenOutfitPicker()}
            accessibilityLabel="Switch outfit for Try-On"
          />
        </View>

        {/* Model Selector (Built-in vs Personal Upload) */}
        <View style={styles.modelSelectorRow}>
          {BUILTIN_STUDIO_MODELS.map((m) => {
            const active = modelType === 'builtin' && builtinModelId === m.id;
            return (
              <Pressable
                key={m.id}
                onPress={() => {
                  requestSeqRef.current += 1;
                  setModelType('builtin');
                  setBuiltinModelId(m.id);
                  setPreviewUri(null);
                  setPreviewContextKey(null);
                }}
                style={({ pressed }) => [
                  styles.modelOptionCard,
                  active && styles.modelOptionCardActive,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Select ${m.label}`}
              >
                <Image
                  source={BUILTIN_MODEL_ASSETS[m.id]}
                  style={styles.modelOptionThumb}
                  contentFit="contain"
                />
                <Text
                  style={[
                    styles.modelOptionLabel,
                    active && styles.modelOptionLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {m.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => {
              requestSeqRef.current += 1;
              setModelType('personal');
              setPreviewUri(null);
              setPreviewContextKey(null);
            }}
            style={({ pressed }) => [
              styles.modelOptionCard,
              modelType === 'personal' && styles.modelOptionCardActive,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: modelType === 'personal' }}
            accessibilityLabel="Use personal full-body photograph"
          >
            <View style={styles.personalIconThumb}>
              {personalPhotoUri ? (
                <Image
                  source={{ uri: personalPhotoUri }}
                  style={styles.modelOptionThumbImg}
                  contentFit="contain"
                />
              ) : (
                <AppIcon
                  name="photo_camera"
                  size={20}
                  color={
                    modelType === 'personal'
                      ? VybeColors.white
                      : VybeColors.atelierOlive
                  }
                />
              )}
            </View>
            <Text
              style={[
                styles.modelOptionLabel,
                modelType === 'personal' && styles.modelOptionLabelActive,
              ]}
              numberOfLines={1}
            >
              My Photo
            </Text>
          </Pressable>
        </View>

        {/* Personal Upload + Explicit Privacy Consent Controls */}
        {modelType === 'personal' ? (
          <View style={styles.personalConsentBox}>
            <View style={styles.personalBtnRow}>
              <VybeButton
                label={personalPhotoUri ? 'Replace Photo' : 'Gallery'}
                icon="photo_library"
                variant="secondary"
                size="compact"
                onPress={() => void handlePickPersonalPhoto('library')}
                style={styles.flexOne}
              />
              <VybeButton
                label="Camera"
                icon="photo_camera"
                variant="secondary"
                size="compact"
                onPress={() => void handlePickPersonalPhoto('camera')}
                style={styles.flexOne}
              />
              {personalPhotoUri ? (
                <VybeButton
                  label="Delete"
                  variant="destructive"
                  size="compact"
                  onPress={handleDeletePersonalPhoto}
                />
              ) : null}
            </View>

            <Text style={styles.guidelineText}>
              Full-body standing pose · Head to feet visible · JPEG/PNG/WebP ≤ 5 MB · No public URLs · 30-min auto-delete.
            </Text>

            <Pressable
              onPress={() => setPhotoConsentGranted((p) => !p)}
              style={styles.consentRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: photoConsentGranted }}
            >
              <View
                style={[
                  styles.checkbox,
                  photoConsentGranted && styles.checkboxChecked,
                ]}
              >
                {photoConsentGranted ? (
                  <AppIcon name="checkmark" size={12} color={VybeColors.white} />
                ) : null}
              </View>
              <Text style={styles.consentText}>
                Consent to transient try-on processing (sent securely; expires in 30 mins; never used to train VYBE).
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setFitDisclaimerAccepted((p) => !p)}
              style={styles.consentRow}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: fitDisclaimerAccepted }}
            >
              <View
                style={[
                  styles.checkbox,
                  fitDisclaimerAccepted && styles.checkboxChecked,
                ]}
              >
                {fitDisclaimerAccepted ? (
                  <AppIcon name="checkmark" size={12} color={VybeColors.white} />
                ) : null}
              </View>
              <Text style={styles.consentText}>
                I understand the preview is AI-generated and may not reproduce exact real-world fit or fabric drape.
              </Text>
            </Pressable>
          </View>
        ) : null}

        {unsupportedItems.length > 0 ? (
          <View style={styles.unsupportedNotice}>
            <AppIcon name="info" size={14} color={VybeColors.warning} />
            <Text style={styles.unsupportedNoticeText}>
              Not synthesized on model:{' '}
              {unsupportedItems.map((u) => `${u.name} (${u.category})`).join(', ')}
            </Text>
          </View>
        ) : null}

        {config && !config.configured ? (
          <ToastBanner
            variant="warning"
            title="Provider Key Required for Live Synthesis"
            message="Server FASHN_API_KEY is unset. Completeness, wardrobe customization & SerpApi shopping remain active."
          />
        ) : null}

        {statusFeedback ? (
          <ToastBanner
            variant={statusFeedback.variant}
            title={statusFeedback.title}
            message={statusFeedback.message}
            onDismiss={() => setStatusFeedback(null)}
          />
        ) : null}

        <VybeButton
          label={hasGeneratedResult ? 'Regenerate Try-On' : 'Generate Try-On Preview'}
          loadingLabel="Synthesizing Look…"
          icon="sparkles"
          variant="primary"
          loading={generating}
          disabled={generating || (selectedGarmentIds.length === 0 && unownedItems.length === 0)}
          onPress={() => void handleGenerateTryOn()}
          accessibilityLabel="Generate Virtual Try-On Preview"
        />

        {hasGeneratedResult ? (
          <View style={styles.viewToggleRow}>
            <Pressable
              style={[
                styles.viewToggleBtn,
                viewMode === 'result' && styles.viewToggleBtnActive,
              ]}
              onPress={() => setViewMode('result')}
              accessibilityRole="button"
              accessibilityLabel="View latest try-on result"
            >
              <Text
                style={[
                  styles.viewToggleText,
                  viewMode === 'result' && styles.viewToggleTextActive,
                ]}
              >
                Try-On Result
              </Text>
            </Pressable>
            <Pressable
              style={[
                styles.viewToggleBtn,
                viewMode === 'original' && styles.viewToggleBtnActive,
              ]}
              onPress={() => setViewMode('original')}
              accessibilityRole="button"
              accessibilityLabel="View original selected model or photo"
            >
              <Text
                style={[
                  styles.viewToggleText,
                  viewMode === 'original' && styles.viewToggleTextActive,
                ]}
              >
                Original Photo
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.experimentSection}>
          <View style={styles.experimentHeaderRow}>
            <Text style={styles.experimentEyebrow}>
              EXPERIMENT ITEMS ({selectedGarmentIds.length} OWNED · {unownedItems.length} NEW)
            </Text>
            <Pressable
              onPress={() => setUnownedSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Add unowned item to Try-On"
            >
              <Text style={styles.experimentAddLink}>+ Add Unowned Item</Text>
            </Pressable>
          </View>

          {unownedItems.map((item) => {
            const supported = isCategorySupportedByWearo(item.category);
            const inWishlist = wishlistTempIds.includes(item.tempId);
            return (
              <View key={item.tempId} style={styles.unownedRow}>
                <Image
                  source={{ uri: item.imageUrl }}
                  style={styles.unownedThumb}
                  contentFit="cover"
                />
                <View style={styles.unownedInfo}>
                  <Text style={styles.unownedName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.unownedBadgeLine}>
                    NOT IN WARDROBE · {item.category}
                    {supported ? '' : ' · Preview unavailable'}
                  </Text>
                  <View style={styles.unownedActionsRow}>
                    <Pressable
                      onPress={() => handleToggleWishlistTempItem(item.tempId)}
                      hitSlop={6}
                    >
                      <Text style={styles.unownedActionText}>
                        {inWishlist ? 'In Wishlist' : 'Save Wishlist'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push('/shopping-intelligence')}
                      hitSlop={6}
                    >
                      <Text style={styles.unownedActionText}>Find Similar</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleRemoveUnownedItem(item.tempId)}
                      hitSlop={6}
                    >
                      <Text style={styles.unownedRemoveText}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.screenRoot}>
      <View
        style={[
          styles.fixedTopBar,
          {
            paddingTop: insets.top + VybeSpacing.sm,
            paddingLeft: Math.max(insets.left, VybeSpacing.md),
            paddingRight: Math.max(insets.right, VybeSpacing.md),
          },
        ]}
      >
        <View style={styles.topNavRow}>
          <VybeButton
            label="Back"
            icon="arrow_back"
            variant="ghost"
            size="compact"
            onPress={() => router.back()}
            accessibilityLabel="Back to previous screen"
          />
          <VybeButton
            label="Clear Session"
            variant="ghost"
            size="compact"
            onPress={() => void handleDeletePreviewOrJob()}
            accessibilityLabel="Clear Try-On temporary session"
          />
        </View>
      </View>

      <ScreenContainer
        edges={['bottom']}
        contentContainerStyle={styles.scrollContent}
      >
        <EditorialHeader
          eyebrow="VIRTUAL FITTING ROOM"
          title="Try-On Studio"
          showDivider
        />

      {selectedGarmentIds.length === 0 && !evaluating ? (
        <EmptyStateCard
          icon="hanger"
          title="No outfit selected"
          description="Select a generated look or saved outfit to start."
          actionLabel="Choose Outfit"
          onAction={() => void handleOpenOutfitPicker()}
        />
      ) : (
        <View style={isWideLayout ? styles.splitLayout : styles.stackedLayout}>
          {renderModelPreviewStage()}

          <View style={isWideLayout ? styles.panelColumnWide : styles.panelColumn}>
            <TryOnCompletionPanel
              evaluation={evaluation}
              evaluating={evaluating}
              outfitKey={outfitId || currentContextKey}
              occasion={occasion}
              onAddGarment={handleAddGarment}
              onRemoveGarment={handleRemoveGarment}
            />
          </View>
        </View>
      )}

      <BottomSheetModal
        visible={unownedSheetOpen}
        eyebrow="EXPERIMENT"
        title="Add Unowned Item"
        onClose={() => setUnownedSheetOpen(false)}
      >
        <View style={styles.sheetTabRow}>
          {(['shopping', 'upload', 'url'] as const).map((tab) => (
            <Pressable
              key={tab}
              style={[
                styles.sheetTabBtn,
                unownedTab === tab && styles.sheetTabBtnActive,
              ]}
              onPress={() => setUnownedTab(tab)}
            >
              <Text
                style={[
                  styles.sheetTabText,
                  unownedTab === tab && styles.sheetTabTextActive,
                ]}
              >
                {tab === 'shopping' ? 'Shopping' : tab === 'upload' ? 'Upload' : 'URL'}
              </Text>
            </Pressable>
          ))}
        </View>

        <ChipSelector
          options={[...TRYON_EXPERIMENT_CATEGORIES]}
          selected={draftCategory}
          onSelect={setDraftCategory}
          scrollable
        />

        {unownedTab === 'shopping' ? (
          <View style={styles.unownedSheetBody}>
            <VybeTextInput
              label="SEARCH PRODUCTS"
              placeholder="Black blazer, white sneakers, silk tie..."
              value={shopQuery}
              onChangeText={setShopQuery}
            />
            <VybeButton
              label="Search Shopping"
              variant="secondary"
              size="compact"
              loading={shopLoading}
              onPress={() => void handleSearchShoppingForTryOn()}
            />
            {shopResults.slice(0, 5).map((deal) => (
              <Pressable
                key={deal.id}
                style={styles.shopResultRow}
                onPress={() => {
                  const imgUrl = deal.imageUrl;
                  if (!imgUrl) return;
                  setUnownedItems((prev) => [
                    ...prev,
                    {
                      tempId: `shop-${deal.id}-${Date.now()}`,
                      name: deal.title,
                      category: draftCategory,
                      color: 'Neutral',
                      imageUrl: imgUrl,
                      ownership: 'unowned',
                      retailer: deal.retailer,
                      priceInr: deal.priceInr,
                      productUrl: deal.url || null,
                      source: 'shopping',
                    },
                  ]);
                  setUnownedSheetOpen(false);
                }}
              >
                {deal.imageUrl ? (
                  <Image
                    source={{ uri: deal.imageUrl }}
                    style={styles.unownedThumb}
                    contentFit="cover"
                  />
                ) : null}
                <View style={styles.unownedInfo}>
                  <Text style={styles.unownedName} numberOfLines={1}>
                    {deal.title}
                  </Text>
                  <Text style={styles.unownedBadgeLine}>
                    {deal.retailer}
                    {deal.priceInr !== null ? ` · ₹${Math.round(deal.priceInr)}` : ''}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.unownedSheetBody}>
            <VybeTextInput
              label="ITEM NAME"
              placeholder="Navy Wool Blazer"
              value={draftName}
              onChangeText={setDraftName}
            />
            <VybeTextInput
              label="COLOR"
              placeholder="Navy"
              value={draftColor}
              onChangeText={setDraftColor}
            />
            {unownedTab === 'upload' ? (
              <VybeButton
                label={draftImageUrl ? 'Replace Temp Photo' : 'Pick Temporary Photo'}
                variant="secondary"
                size="compact"
                loading={uploadingTempPhoto}
                onPress={() => void handlePickTempUnownedImage()}
              />
            ) : (
              <VybeTextInput
                label="HTTPS IMAGE URL"
                placeholder="https://example.com/product.jpg"
                value={draftImageUrl}
                onChangeText={setDraftImageUrl}
                autoCapitalize="none"
              />
            )}
            <VybeButton
              label="Add as NOT IN WARDROBE"
              variant="primary"
              onPress={handleAddDraftUnownedItem}
            />
          </View>
        )}
      </BottomSheetModal>

      <BottomSheetModal
        visible={outfitPickerOpen}
        eyebrow="SELECT LOOK"
        title="Switch Outfit"
        onClose={() => setOutfitPickerOpen(false)}
      >
        {loadingOutfits ? (
          <View style={styles.sheetLoading}>
            <ActivityIndicator size="small" color={VybeColors.atelierOlive} />
            <Text style={styles.sheetLoadingText}>Loading your looks…</Text>
          </View>
        ) : availableOutfits.length === 0 ? (
          <Text style={styles.sheetLoadingText}>
            No generated or saved looks found yet.
          </Text>
        ) : (
          <View style={styles.outfitPickerList}>
            {availableOutfits.map((item, idx) => (
              <Pressable
                key={item.combinationKey || `${item.title}-${idx}`}
                style={({ pressed }) => [
                  styles.outfitOptionRow,
                  pressed && styles.pressed,
                ]}
                onPress={() => {
                  setOutfitPickerOpen(false);
                  applyOutfitSeed({
                    outfitId: item.combinationKey || null,
                    title: item.title,
                    occasion: item.occasion,
                    garmentIds: (item.items || [])
                      .map((g) => g.garment?._id)
                      .filter(Boolean),
                  });
                }}
                accessibilityRole="button"
                accessibilityLabel={`Try on ${item.title}`}
              >
                <View style={styles.flexOne}>
                  <Text style={styles.outfitOptionOcc}>
                    {(item.occasion || 'Casual').toUpperCase()} ·{' '}
                    {(item.items || []).length} PIECES
                  </Text>
                  <Text style={styles.outfitOptionName} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>
                <AppIcon
                  name="chevron_right"
                  size={16}
                  color={VybeColors.champagneBronze}
                />
              </Pressable>
            ))}
          </View>
        )}
      </BottomSheetModal>
      </ScreenContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: VybeColors.canvas,
  },
  fixedTopBar: {
    backgroundColor: VybeColors.canvas,
    paddingBottom: VybeSpacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  flexOne: {
    flex: 1,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: VybeLayout.touchTargetMin,
  },
  splitLayout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.lg,
  },
  stackedLayout: {
    gap: VybeSpacing.lg,
  },
  stageColumn: {
    flex: 1.05,
  },
  panelColumnWide: {
    flex: 0.95,
  },
  panelColumn: {
    width: '100%',
  },
  previewCard: {
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    padding: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    gap: VybeSpacing.sm,
    ...VybeElevation.subtleCard,
  },
  previewFrame: {
    width: '100%',
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.md,
    backgroundColor: VybeColors.linen,
    overflow: 'hidden',
    position: 'relative',
    padding: VybeSpacing.xs,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewTopBar: {
    position: 'absolute',
    top: VybeSpacing.sm,
    left: VybeSpacing.sm,
    right: VybeSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  provenanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: VybeAlpha.champagneBorder30,
  },
  provenanceBadgeAi: {
    borderColor: VybeColors.softGold,
  },
  provenanceText: {
    ...VybeTypeScale.telemetry,
    fontSize: 9.5,
    color: VybeColors.white,
  },
  deleteIconBtn: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  generatingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    padding: VybeSpacing.lg,
  },
  generatingTitle: {
    ...VybeTypeScale.cardTitle,
    color: VybeColors.white,
  },
  generatingSub: {
    ...VybeTypeScale.caption,
    color: VybeColors.champagne,
  },
  cancelOverlayBtn: {
    marginTop: VybeSpacing.xs,
  },
  outfitHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    paddingTop: VybeSpacing.xxs,
  },
  outfitEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.champagneBronze,
  },
  outfitTitle: {
    ...VybeTypeScale.lookTitle,
    fontSize: 20,
    color: VybeColors.ink,
  },
  modelSelectorRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
  },
  modelOptionCard: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.xs,
    gap: 4,
  },
  modelOptionCardActive: {
    backgroundColor: VybeColors.obsidian,
    borderColor: VybeColors.obsidian,
  },
  modelOptionThumb: {
    width: 44,
    height: 56,
    borderRadius: VybeRadii.xs,
  },
  personalIconThumb: {
    width: 44,
    height: 56,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.linen,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  modelOptionThumbImg: {
    width: '100%',
    height: '100%',
  },
  modelOptionLabel: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.ink,
  },
  modelOptionLabelActive: {
    color: VybeColors.white,
  },
  personalConsentBox: {
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.sm,
    gap: VybeSpacing.xs,
  },
  personalBtnRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
  },
  guidelineText: {
    ...VybeTypeScale.caption,
    fontSize: 11,
    color: VybeColors.slateInk,
  },
  consentRow: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.xs,
    paddingVertical: 4,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: VybeRadii.xs,
    borderWidth: 1.5,
    borderColor: VybeColors.obsidian,
    backgroundColor: VybeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  consentText: {
    flex: 1,
    ...VybeTypeScale.caption,
    lineHeight: 16,
    color: VybeColors.ink,
  },
  unsupportedNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: VybeColors.warningBg,
    borderRadius: VybeRadii.sm,
    padding: VybeSpacing.xs + 2,
  },
  unsupportedNoticeText: {
    flex: 1,
    ...VybeTypeScale.caption,
    color: VybeColors.warning,
  },
  sheetLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    paddingVertical: VybeSpacing.md,
  },
  sheetLoadingText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  outfitPickerList: {
    gap: VybeSpacing.xs,
  },
  outfitOptionRow: {
    minHeight: VybeLayout.touchTargetMin + 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm,
  },
  outfitOptionOcc: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9,
    color: VybeColors.champagneBronze,
  },
  outfitOptionName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
    marginTop: 2,
  },
  viewToggleRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.xs,
  },
  viewToggleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    backgroundColor: VybeColors.canvas,
  },
  viewToggleBtnActive: {
    backgroundColor: VybeColors.ink,
    borderColor: VybeColors.ink,
  },
  viewToggleText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  viewToggleTextActive: {
    color: VybeColors.white,
  },
  experimentSection: {
    marginTop: VybeSpacing.sm,
    gap: VybeSpacing.xs,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  experimentHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  experimentEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.slateInk,
  },
  experimentAddLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.atelierOlive,
  },
  unownedRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs + 2,
    padding: VybeSpacing.xs + 2,
    borderRadius: VybeRadii.sm,
    backgroundColor: VybeColors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  unownedThumb: {
    width: 48,
    height: 48,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.canvasWarm,
  },
  unownedInfo: {
    flex: 1,
    gap: 2,
  },
  unownedName: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  unownedBadgeLine: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
  },
  unownedActionsRow: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    marginTop: 2,
  },
  unownedActionText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.atelierOlive,
  },
  unownedRemoveText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.error,
  },
  sheetTabRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: VybeSpacing.sm,
  },
  sheetTabBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    backgroundColor: VybeColors.canvasWarm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  sheetTabBtnActive: {
    backgroundColor: VybeColors.ink,
    borderColor: VybeColors.ink,
  },
  sheetTabText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.charcoal,
  },
  sheetTabTextActive: {
    color: VybeColors.white,
  },
  unownedSheetBody: {
    gap: VybeSpacing.xs + 2,
    marginTop: VybeSpacing.sm,
  },
  shopResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs + 2,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
});

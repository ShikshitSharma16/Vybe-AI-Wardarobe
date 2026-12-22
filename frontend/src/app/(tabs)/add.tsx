import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { BottomSheetModal } from '@/components/vybe/BottomSheetModal';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  AI_CONFIDENCE_THRESHOLD,
  AI_PREDICTION_TIMEOUT_MS,
  COMMON_COLORS,
  GARMENT_COLOR_SWATCHES,
  GARMENT_FABRICS,
  SEASONS,
  STYLES,
  SUPPORTED_AI_CATEGORIES,
  VybeAlpha,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';

const COLOR_SWATCH_MAP = GARMENT_COLOR_SWATCHES;
const QUICK_CATEGORIES = ['Shirt', 'T-shirt', 'Trousers', 'Jeans', 'Jacket', 'Shoes'] as const;

const formatSuggestedCategory = (raw: string) => {
  const match = WARDROBE_CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.toLowerCase()
  );
  return match || raw;
};

type BannerFeedback = {
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message: string;
  showViewWardrobe?: boolean;
};

export default function AddClothingScreen() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState('Casual');
  const [season, setSeason] = useState('All-Season');
  const [fabric, setFabric] = useState('');
  const [fabricHintNote, setFabricHintNote] = useState<string | null>(null);
  const [suggestingFabric, setSuggestingFabric] = useState(false);
  const [notes, setNotes] = useState('');

  const [predictingCategory, setPredictingCategory] = useState(false);
  const [predictionMessage, setPredictionMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'saving'>('idle');
  const [feedback, setFeedback] = useState<BannerFeedback | null>(null);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);

  const categoryEditedSincePhoto = useRef(false);
  const predictionRequestId = useRef(0);
  const predictionAbortController = useRef<AbortController | null>(null);

  useFocusEffect(
    useCallback(() => {
      return () => {
        predictionRequestId.current += 1;
        predictionAbortController.current?.abort();
        predictionAbortController.current = null;
        setPredictingCategory(false);
      };
    }, [])
  );

  const requestCategorySuggestion = async (imageUri: string) => {
    const requestId = predictionRequestId.current + 1;
    predictionRequestId.current = requestId;
    predictionAbortController.current?.abort();

    const controller = new AbortController();
    predictionAbortController.current = controller;

    setPredictingCategory(true);
    setPredictionMessage('Checking AI category suggestion...');

    try {
      const result = await vybeApi.predictCategory(
        imageUri,
        controller.signal,
        AI_PREDICTION_TIMEOUT_MS
      );

      if (requestId !== predictionRequestId.current) return;

      const suggested = result.suggested_vybe_category?.trim().toLowerCase() ?? '';
      const isSupported =
        suggested.length > 0 && SUPPORTED_AI_CATEGORIES.includes(suggested);
      const hasValidConfidence = Number.isFinite(result.confidence);

      if (!isSupported) {
        setPredictionMessage(
          'No match found. Pick a category below.'
        );
      } else if (
        !hasValidConfidence ||
        result.confidence < AI_CONFIDENCE_THRESHOLD
      ) {
        setPredictionMessage(
          'Unsure match. Pick a category.'
        );
      } else if (result.manual_selection_required) {
        const formatted = formatSuggestedCategory(suggested);
        setPredictionMessage(
          `AI detected a ${formatted}-style item (${Math.round(
            result.confidence * 100
          )}%). Please confirm or choose the category manually.`
        );
      } else if (categoryEditedSincePhoto.current) {
        setPredictionMessage(
          `AI suggests ${formatSuggestedCategory(suggested)}; your choice was kept.`
        );
      } else {
        const formatted = formatSuggestedCategory(suggested);
        setCategory(formatted);
        setPredictionMessage(
          `AI suggests ${formatted} (${Math.round(
            result.confidence * 100
          )}%). Verify before saving.`
        );
      }
    } catch {
      if (requestId !== predictionRequestId.current) return;
      setPredictionMessage(
        controller.signal.aborted
          ? 'Suggestion timed out. Pick one below.'
          : 'Offline. Pick a category below.'
      );
    } finally {
      if (requestId === predictionRequestId.current) {
        predictionAbortController.current = null;
        setPredictingCategory(false);
      }
    }
  };

  const handlePickedImage = (imageUri: string) => {
    predictionRequestId.current += 1;
    predictionAbortController.current?.abort();
    predictionAbortController.current = null;
    categoryEditedSincePhoto.current = false;
    setPredictingCategory(false);
    setFeedback(null);
    setSelectedImage(imageUri);
    void requestCategorySuggestion(imageUri);
  };

  const openGallery = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFeedback({
        variant: 'warning',
        title: 'Photo Access Needed',
        message:
          'Allow photo access to pick a garment.',
      });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      handlePickedImage(result.assets[0].uri);
    }
  };

  const openCamera = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setFeedback({
        variant: 'warning',
        title: 'Camera Access Needed',
        message:
          'Allow camera access to shoot a garment.',
      });
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets.length > 0) {
      handlePickedImage(result.assets[0].uri);
    }
  };

  const resetForm = () => {
    predictionRequestId.current += 1;
    predictionAbortController.current?.abort();
    predictionAbortController.current = null;
    categoryEditedSincePhoto.current = false;
    setSelectedImage(null);
    setName('');
    setCategory('');
    setColor('');
    setBrand('');
    setStyle('Casual');
    setSeason('All-Season');
    setNotes('');
    setPredictionMessage('');
    setUploadStage('idle');
  };

  const handleSave = async () => {
    if (!selectedImage) {
      setFeedback({
        variant: 'warning',
        title: 'Photo Required',
        message:
          'Add a garment photo first.',
      });
      return;
    }
    if (!name.trim() || !category.trim() || !color.trim()) {
      setFeedback({
        variant: 'warning',
        title: 'Missing Details',
        message:
          'Add name, category, and color.',
      });
      return;
    }
    if (saving) return;

    const savedTitle = name.trim();

    try {
      setFeedback(null);
      setSaving(true);
      setUploadStage('uploading');
      const imageUrl = await vybeApi.uploadImage(selectedImage);

      setUploadStage('saving');
      await vybeApi.createGarment({
        name: savedTitle,
        category: category.trim(),
        color: color.trim(),
        brand: brand.trim(),
        style,
        season,
        fabric: fabric.trim(),
        notes: notes.trim(),
        imageUrl,
      });

      resetForm();
      setFeedback({
        variant: 'success',
        title: 'Cataloged in Wardrobe',
        message: `${savedTitle} was uploaded and saved to your digital wardrobe.`,
        showViewWardrobe: true,
      });
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Check your connection and retry.';
      setFeedback({
        variant: 'error',
        title: 'Could Not Save Item',
        message: errorMessage,
      });
    } finally {
      setSaving(false);
      setUploadStage('idle');
    }
  };

  const activeColorSwatch = COLOR_SWATCH_MAP[color.trim()] || null;
  const hasAnyDraft = Boolean(
    selectedImage ||
      name.trim() ||
      category.trim() ||
      color.trim() ||
      brand.trim() ||
      notes.trim()
  );
  const stepPhotoDone = Boolean(selectedImage);
  const stepDetailsDone = Boolean(
    name.trim() && category.trim() && color.trim()
  );

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top']} contentContainerStyle={styles.scrollContent}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace('/(tabs)')
            }
            hitSlop={8}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <AppIcon name="chevron.left" size={18} color={VybeColors.ink} />
          </Pressable>
          <EditorialHeader
            eyebrow="WARDROBE"
            title="Add Garment"
            style={styles.headerTitleFlex}
            rightSlot={
              hasAnyDraft && !saving ? (
                <VybeButton
                  label="Clear"
                  variant="ghost"
                  size="compact"
                  onPress={() => {
                    resetForm();
                    setFeedback(null);
                  }}
                  accessibilityLabel="Clear garment draft"
                />
              ) : null
            }
          />
        </View>

        {/* Compact Progress Strip */}
        <View style={styles.progressStrip}>
          <View
            style={[
              styles.stepPill,
              stepPhotoDone && styles.stepPillDone,
            ]}
          >
            <Text
              style={[
                styles.stepText,
                stepPhotoDone && styles.stepTextDone,
              ]}
            >
              Photo {stepPhotoDone ? '✓' : ''}
            </Text>
          </View>
          <View
            style={[
              styles.stepPill,
              stepDetailsDone && styles.stepPillDone,
            ]}
          >
            <Text
              style={[
                styles.stepText,
                stepDetailsDone && styles.stepTextDone,
              ]}
            >
              Details {stepDetailsDone ? '✓' : ''}
            </Text>
          </View>
          <View
            style={[
              styles.stepPill,
              stepPhotoDone && stepDetailsDone && styles.stepPillReady,
            ]}
          >
            <Text
              style={[
                styles.stepText,
                stepPhotoDone && stepDetailsDone && styles.stepTextDone,
              ]}
            >
              Save
            </Text>
          </View>
        </View>

        {feedback ? (
          <View style={styles.bannerWrap}>
            <ToastBanner
              variant={feedback.variant}
              title={feedback.title}
              message={feedback.message}
              onDismiss={() => setFeedback(null)}
            />
            {feedback.showViewWardrobe ? (
              <VybeButton
                label="See Wardrobe"
                rightIcon="chevron_right"
                variant="olive"
                size="compact"
                onPress={() => router.push('/(tabs)/wardrobe')}
                accessibilityLabel="Open updated wardrobe"
              />
            ) : null}
          </View>
        ) : null}

        {/* Studio Capture / Portrait Preview */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionIndex}>PHOTO</Text>
            {selectedImage ? (
              <Pressable
                hitSlop={8}
                onPress={resetForm}
                style={styles.removeTouch}
                accessibilityRole="button"
                accessibilityLabel="Remove selected photo"
              >
                <Text style={styles.removeInlineText}>Remove Photo</Text>
              </Pressable>
            ) : null}
          </View>

          {selectedImage ? (
            <View style={styles.previewFrame}>
              <Image
                source={{ uri: selectedImage }}
                style={styles.previewImage}
                contentFit="contain"
                transition={200}
              />

              <View style={styles.telemetryOverlayTop}>
                <View style={styles.telemetryPill}>
                  {predictingCategory ? (
                    <ActivityIndicator
                      size="small"
                      color={VybeColors.champagneSoft}
                    />
                  ) : (
                    <View style={styles.telemetryDot} />
                  )}
                  <Text style={styles.telemetryPillText}>
                    {predictingCategory
                      ? 'Detecting category...'
                      : category.trim()
                        ? category.trim()
                        : 'Photo ready'}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <SectionCard
              variant="linen"
              padding={VybeSpacing.xl}
              style={styles.emptyStudioFrame}
            >
              <View style={styles.reticleTopLeft} />
              <View style={styles.reticleTopRight} />
              <View style={styles.reticleBottomLeft} />
              <View style={styles.reticleBottomRight} />

              <View style={styles.studioIconRing}>
                <AppIcon
                  name="photo_camera"
                  size={24}
                  color={VybeColors.atelierOlive}
                />
              </View>
              <Text style={styles.studioEmptyTitle}>Studio Frame</Text>
            </SectionCard>
          )}

          <View style={styles.pickerRow}>
            <VybeButton
              label={selectedImage ? 'Replace Gallery' : 'Choose from Gallery'}
              icon="photo_library"
              variant="primary"
              size="compact"
              onPress={() => void openGallery()}
              accessibilityLabel="Choose garment photo from gallery"
              style={styles.galleryPickerFlex}
            />
            <VybeButton
              label="Camera"
              icon="photo_camera"
              variant="secondary"
              size="compact"
              onPress={() => void openCamera()}
              accessibilityLabel="Photograph garment with camera"
              style={styles.cameraPickerFlex}
            />
          </View>
        </View>

        {/* AI Classification Readout */}
        {predictingCategory || predictionMessage !== '' ? (
          <SectionCard
            variant="obsidian"
            padding={VybeSpacing.md}
            style={styles.aiReadoutCard}
          >
            <View style={styles.aiReadoutHeader}>
              <View style={styles.aiBadgeRow}>
                <AppIcon
                  name="scan"
                  size={15}
                  color={VybeColors.champagneSoft}
                />
                <Text style={styles.aiReadoutEyebrow}>
                  AI GARMENT CLASSIFIER
                </Text>
              </View>
              {predictingCategory ? (
                <ActivityIndicator
                  size="small"
                  color={VybeColors.champagneSoft}
                />
              ) : null}
            </View>
            <Text style={styles.aiReadoutBody}>{predictionMessage}</Text>
          </SectionCard>
        ) : null}

        {/* Section 02: Identity & Category Sheet */}
        <SectionCard
          variant="elevated"
          padding={VybeSpacing.lg}
          style={styles.formSection}
        >
          <Text style={styles.sectionIndex}>Details</Text>

          <VybeTextInput
            label="ITEM NAME *"
            placeholder="e.g. Olive Oxford Shirt"
            value={name}
            onChangeText={setName}
            onClear={() => setName('')}
            accessibilityLabel="Item name"
            containerStyle={styles.fieldGapTop}
          />

          <View style={styles.categoryHeaderRow}>
            <Text style={styles.fieldLabelNoMargin}>CATEGORY *</Text>
            <Pressable
              onPress={() => setCategorySheetOpen(true)}
              style={styles.allCatsHit}
              accessibilityRole="button"
              accessibilityLabel="Browse all garment categories"
            >
              <Text style={styles.expandLink}>
                All Categories ({WARDROBE_CATEGORIES.length})
              </Text>
              <AppIcon
                name="chevron_right"
                size={14}
                color={VybeColors.champagneBronze}
              />
            </Pressable>
          </View>

          <Pressable
            onPress={() => setCategorySheetOpen(true)}
            style={({ pressed }) => [
              styles.categoryPickerField,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              category ? `Selected category: ${category}. Tap to change.` : 'Select garment category'
            }
          >
            <AppIcon
              name="hanger"
              size={17}
              color={category ? VybeColors.atelierOlive : VybeColors.mutedStone}
              active={Boolean(category)}
            />
            <Text
              style={[
                styles.categoryPickerText,
                !category && styles.categoryPickerPlaceholder,
              ]}
            >
              {category || 'Choose a category'}
            </Text>
            <AppIcon
              name="chevron_right"
              size={16}
              color={VybeColors.champagneBronze}
            />
          </Pressable>

          <ChipSelector
            options={QUICK_CATEGORIES}
            selected={category}
            scrollable
            onSelect={(val) => {
              categoryEditedSincePhoto.current = true;
              setCategory(val);
            }}
          />

          <VybeTextInput
            placeholder="Custom category…"
            value={category}
            onChangeText={(val) => {
              categoryEditedSincePhoto.current = true;
              setCategory(val);
            }}
            onClear={() => setCategory('')}
            accessibilityLabel="Custom category"
            containerStyle={styles.followInput}
          />
        </SectionCard>

        {/* Section 03: Palette & Seasonality */}
        <SectionCard
          variant="elevated"
          padding={VybeSpacing.lg}
          style={styles.formSection}
        >
          <Text style={styles.sectionIndex}>Color &amp; Season</Text>

          <View style={styles.colorHeaderRow}>
            <Text style={styles.fieldLabelNoMargin}>PRIMARY COLOR *</Text>
            {activeColorSwatch ? (
              <View style={styles.swatchPreviewRow}>
                <View
                  style={[
                    styles.swatchDot,
                    { backgroundColor: activeColorSwatch },
                  ]}
                />
                <Text style={styles.swatchLabel}>{color.trim()}</Text>
              </View>
            ) : null}
          </View>
          <ChipSelector
            options={COMMON_COLORS}
            selected={color}
            scrollable
            onSelect={setColor}
          />
          <VybeTextInput
            placeholder="Or type a color…"
            value={color}
            onChangeText={setColor}
            onClear={() => setColor('')}
            accessibilityLabel="Custom primary color"
            containerStyle={styles.followInput}
          />

          <Text style={styles.fieldLabel}>STYLE REGISTER</Text>
          <ChipSelector
            options={STYLES}
            selected={style}
            scrollable
            onSelect={setStyle}
          />

          <Text style={styles.fieldLabel}>SEASONAL ROTATION</Text>
          <ChipSelector
            options={SEASONS}
            selected={season}
            scrollable
            onSelect={setSeason}
          />

          <View style={styles.colorHeaderRow}>
            <Text style={styles.fieldLabelNoMargin}>FABRIC (OPTIONAL)</Text>
            <VybeButton
              label={suggestingFabric ? 'Estimating…' : 'Suggest Fabric'}
              variant="ghost"
              size="compact"
              disabled={suggestingFabric}
              onPress={() => {
                setSuggestingFabric(true);
                void vybeApi
                  .suggestGarmentFabric({ name, category, season, notes })
                  .then((res) => {
                    if (res.suggestedFabric) {
                      setFabric(res.suggestedFabric);
                    }
                    setFabricHintNote(res.note);
                  })
                  .catch(() => {
                    setFabricHintNote(
                      'Pick fabric or leave Unknown.'
                    );
                  })
                  .finally(() => setSuggestingFabric(false));
              }}
              accessibilityLabel="Suggest fabric from garment cues"
            />
          </View>
          <ChipSelector
            options={GARMENT_FABRICS}
            selected={fabric || 'Unknown'}
            scrollable
            onSelect={(val) => {
              setFabric(val);
              setFabricHintNote(null);
            }}
          />
          {fabricHintNote ? (
            <Text style={styles.swatchLabel}>{fabricHintNote}</Text>
          ) : null}
        </SectionCard>

        {/* Section 04: Provenance & Notes */}
        <SectionCard
          variant="elevated"
          padding={VybeSpacing.lg}
          style={styles.formSection}
        >
          <Text style={styles.sectionIndex}>Notes</Text>

          <VybeTextInput
            label="Brand (optional)"
            placeholder="e.g. Uniqlo, Zara"
            value={brand}
            onChangeText={setBrand}
            onClear={() => setBrand('')}
            accessibilityLabel="Brand"
            containerStyle={styles.fieldGapTop}
          />

          <VybeTextInput
            label="Notes (optional)"
            placeholder="Fit, weight, or styling notes…"
            value={notes}
            onChangeText={setNotes}
            onClear={() => setNotes('')}
            multiline
            accessibilityLabel="Styling notes"
            containerStyle={styles.fieldGapTop}
          />
        </SectionCard>

        {/* Upload & Save CTA */}
        <View style={styles.ctaWrap}>
          {saving ? (
            <ToastBanner
              variant="info"
              title={
                uploadStage === 'uploading'
                  ? 'Uploading photo...'
                  : 'Adding to wardrobe...'
              }
              message={
                uploadStage === 'uploading'
                  ? 'Saving your photo...'
                  : 'Finishing up your item details...'
              }
              style={styles.progressToast}
            />
          ) : null}

          <VybeButton
            label="Save to Wardrobe"
            loadingLabel={
              uploadStage === 'uploading'
                ? 'Uploading Photo...'
                : 'Saving to Wardrobe...'
            }
            icon="checkmark.circle"
            variant="primary"
            loading={saving}
            disabled={saving}
            onPress={() => void handleSave()}
            accessibilityLabel="Save garment to wardrobe"
          />
        </View>
      </ScreenContainer>

      <BottomSheetModal
        visible={categorySheetOpen}
        eyebrow="GARMENT TAXONOMY"
        title="Select Category"
        onClose={() => setCategorySheetOpen(false)}
      >
        <Text style={styles.sheetHint}>
          Choose the closet category that best fits this silhouette.
        </Text>
        <ChipSelector
          options={WARDROBE_CATEGORIES}
          selected={category}
          onSelect={(val) => {
            categoryEditedSincePhoto.current = true;
            setCategory(val);
            setCategorySheetOpen(false);
          }}
        />
      </BottomSheetModal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  scrollContent: {
    paddingBottom: VybeSpacing.xxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.sm,
  },
  headerTitleFlex: {
    flex: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  progressStrip: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.md,
  },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: VybeSpacing.xs,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
  },
  stepPillDone: {
    backgroundColor: VybeColors.sageMist,
    borderColor: VybeColors.sageBorder,
  },
  stepPillReady: {
    backgroundColor: VybeColors.champagneSoft,
    borderColor: VybeColors.softGold,
  },
  stepText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.9,
    color: VybeColors.mutedStone,
  },
  stepTextDone: {
    color: VybeColors.atelierOlive,
  },
  bannerWrap: {
    marginBottom: VybeSpacing.lg,
    gap: VybeSpacing.xs,
  },
  sectionBlock: {
    marginBottom: VybeSpacing.lg,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.xs,
  },
  sectionIndex: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.atelierOlive,
    marginBottom: VybeSpacing.xxs,
  },
  removeTouch: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
  },
  removeInlineText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.error,
  },
  emptyStudioFrame: {
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderStyle: 'dashed',
    borderColor: VybeColors.inputBorder,
  },
  reticleTopLeft: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 14,
    height: 14,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: VybeColors.champagneBronze,
  },
  reticleTopRight: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 14,
    height: 14,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: VybeColors.champagneBronze,
  },
  reticleBottomLeft: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    width: 14,
    height: 14,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: VybeColors.champagneBronze,
  },
  reticleBottomRight: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    width: 14,
    height: 14,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: VybeColors.champagneBronze,
  },
  studioIconRing: {
    width: 52,
    height: 52,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: VybeSpacing.sm,
  },
  studioEmptyTitle: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  previewFrame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    padding: VybeSpacing.md,
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  telemetryOverlayTop: {
    position: 'absolute',
    top: VybeSpacing.sm,
    left: VybeSpacing.sm,
    right: VybeSpacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  telemetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    borderRadius: VybeRadii.pill,
  },
  telemetryDot: {
    width: 6,
    height: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.champagneSoft,
  },
  telemetryPillText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: VybeColors.white,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  galleryPickerFlex: {
    flex: 1.4,
  },
  cameraPickerFlex: {
    flex: 1,
  },
  aiReadoutCard: {
    marginBottom: VybeSpacing.lg,
  },
  aiReadoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.xxs,
  },
  aiBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  aiReadoutEyebrow: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: VybeColors.champagneSoft,
  },
  aiReadoutBody: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: VybeColors.white,
  },
  formSection: {
    marginBottom: VybeSpacing.lg,
  },
  fieldGapTop: {
    marginTop: VybeSpacing.md,
  },
  fieldLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  fieldLabelNoMargin: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  allCatsHit: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  expandLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  categoryPickerField: {
    minHeight: VybeLayout.inputHeight,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    paddingHorizontal: VybeSpacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
  },
  categoryPickerText: {
    flex: 1,
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
  },
  categoryPickerPlaceholder: {
    fontFamily: VybeFonts.sansRegular,
    color: VybeColors.mutedStone,
  },
  colorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  swatchPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swatchDot: {
    width: 12,
    height: 12,
    borderRadius: VybeRadii.xs,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
  },
  swatchLabel: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  followInput: {
    marginTop: VybeSpacing.xs,
  },
  ctaWrap: {
    marginTop: VybeSpacing.xxs,
  },
  progressToast: {
    marginBottom: VybeSpacing.sm,
  },
  sheetHint: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.md,
  },
});

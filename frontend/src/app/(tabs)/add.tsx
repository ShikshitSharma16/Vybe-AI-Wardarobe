import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { EditorialHeader } from '@/components/vybe/EditorialHeader';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import {
  AI_CONFIDENCE_THRESHOLD,
  AI_PREDICTION_TIMEOUT_MS,
  COMMON_COLORS,
  SEASONS,
  STYLES,
  SUPPORTED_AI_CATEGORIES,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';

const COLOR_SWATCH_MAP: Record<string, string> = {
  Black: '#181816',
  White: '#F8F7F4',
  Grey: '#8D8E89',
  Navy: '#1F2D46',
  Blue: '#3A628F',
  Beige: '#D8CEBC',
  Olive: '#4C583E',
  Brown: '#6D4F38',
  Green: '#3C6A4E',
  Red: '#9B3532',
  Burgundy: '#66242E',
  Cream: '#EFE7D4',
};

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
};

export default function AddClothingScreen() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState('Casual');
  const [season, setSeason] = useState('All-Season');
  const [notes, setNotes] = useState('');

  const [predictingCategory, setPredictingCategory] = useState(false);
  const [predictionMessage, setPredictionMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'saving'>('idle');
  const [feedback, setFeedback] = useState<BannerFeedback | null>(null);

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
          'No automatic match for this garment type. Choose a category below.'
        );
      } else if (
        !hasValidConfidence ||
        result.confidence < AI_CONFIDENCE_THRESHOLD
      ) {
        setPredictionMessage(
          'AI suggestion is uncertain. Please select the category manually.'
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
          ? 'Category suggestion timed out. You can choose one manually.'
          : 'AI classifier is offline. Select a category manually.'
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
      Alert.alert(
        'Permission needed',
        'Please allow photo library access to select clothing photos.'
      );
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
      Alert.alert(
        'Camera permission needed',
        'Please allow camera access to photograph your clothing item.'
      );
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
        message: 'Select a gallery photograph or capture a garment shot before saving.',
      });
      Alert.alert('Photo required', 'Please select or capture a clothing photo.');
      return;
    }
    if (!name.trim() || !category.trim() || !color.trim()) {
      setFeedback({
        variant: 'warning',
        title: 'Missing Details',
        message: 'Fill in the item name, category, and primary color to catalog this piece.',
      });
      Alert.alert(
        'Missing details',
        'Please fill in the clothing name, category, and color.'
      );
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
        notes: notes.trim(),
        imageUrl,
      });

      resetForm();
      setFeedback({
        variant: 'success',
        title: 'Cataloged in Wardrobe',
        message: `${savedTitle} was uploaded and saved to your digital wardrobe.`,
      });
      Alert.alert('Saved to Wardrobe', 'Your garment has been added!', [
        { text: 'Add Another', style: 'cancel' },
        {
          text: 'View Wardrobe',
          onPress: () => router.push('/(tabs)/wardrobe'),
        },
      ]);
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Please check your connection and try again.';
      setFeedback({
        variant: 'error',
        title: 'Upload Failed',
        message: errorMessage,
      });
      Alert.alert('Could not save item', errorMessage);
    } finally {
      setSaving(false);
      setUploadStage('idle');
    }
  };

  const activeColorSwatch = COLOR_SWATCH_MAP[color.trim()] || null;
  const hasAnyDraft = Boolean(
    selectedImage || name.trim() || category.trim() || color.trim() || brand.trim() || notes.trim()
  );

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top']} contentContainerStyle={styles.scrollContent}>
      <EditorialHeader
        eyebrow="DIGITAL ATELIER"
        title="Add Garment"
        subtitle="Upload or photograph a piece in clean light. VYBE runs an instant visual scan to pre-fill category metadata."
        rightSlot={
          hasAnyDraft ? (
            <Pressable
              style={styles.resetHeaderBtn}
              onPress={() => {
                resetForm();
                setFeedback(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Clear garment form"
            >
              <Text style={styles.resetHeaderText}>Reset</Text>
            </Pressable>
          ) : null
        }
      />

      {feedback ? (
        <View style={styles.bannerWrap}>
          <ToastBanner
            variant={feedback.variant}
            title={feedback.title}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
          {feedback.variant === 'success' ? (
            <Pressable
              style={styles.viewWardrobeLink}
              onPress={() => router.push('/(tabs)/wardrobe')}
              accessibilityRole="button"
              accessibilityLabel="Open digital wardrobe"
            >
              <Text style={styles.viewWardrobeText}>Open Digital Wardrobe</Text>
              <AppIcon name="chevron_right" size={16} color={VybeColors.atelierOlive} />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Studio Capture / Portrait Preview */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeadingRow}>
          <Text style={styles.sectionIndex}>01 · CAPTURE FRAME</Text>
          {selectedImage ? (
            <Pressable
              hitSlop={8}
              onPress={resetForm}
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
              contentFit="cover"
              transition={200}
            />

            <View style={styles.telemetryOverlayTop}>
              <View style={styles.telemetryPill}>
                {predictingCategory ? (
                  <ActivityIndicator size="small" color={VybeColors.champagneBronze} />
                ) : (
                  <View style={styles.telemetryDot} />
                )}
                <Text style={styles.telemetryPillText}>
                  {predictingCategory
                    ? 'AI SCANNING SILHOUETTE'
                    : category.trim()
                    ? `TAG · ${category.trim().toUpperCase()}`
                    : 'STUDIO FRAME READY'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <SectionCard variant="linen" padding={VybeSpacing.xl} style={styles.emptyStudioFrame}>
            <View style={styles.reticleTopLeft} />
            <View style={styles.reticleTopRight} />
            <View style={styles.reticleBottomLeft} />
            <View style={styles.reticleBottomRight} />

            <View style={styles.studioIconRing}>
              <AppIcon name="photo_camera" size={24} color={VybeColors.atelierOlive} />
            </View>
            <Text style={styles.studioEmptyTitle}>Studio Garment Frame</Text>
            <Text style={styles.studioEmptyCopy}>
              Lay flat or hang against a quiet backdrop for crisp wardrobe cataloging and AI silhouette matching.
            </Text>
          </SectionCard>
        )}

        <View style={styles.pickerRow}>
          <Pressable
            style={styles.primaryPickerBtn}
            onPress={openGallery}
            accessibilityRole="button"
            accessibilityLabel="Choose garment photo from gallery"
          >
            <AppIcon name="photo_library" size={18} color={VybeColors.white} />
            <Text style={styles.primaryPickerText}>
              {selectedImage ? 'Replace via Gallery' : 'Choose from Gallery'}
            </Text>
          </Pressable>

          <Pressable
            style={styles.secondaryPickerBtn}
            onPress={openCamera}
            accessibilityRole="button"
            accessibilityLabel="Photograph garment with camera"
          >
            <AppIcon name="photo_camera" size={18} color={VybeColors.obsidian} />
            <Text style={styles.secondaryPickerText}>Camera</Text>
          </Pressable>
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
              <AppIcon name="sparkles" size={15} color={VybeColors.champagneSoft} />
              <Text style={styles.aiReadoutEyebrow}>AI GARMENT CLASSIFIER</Text>
            </View>
            {predictingCategory ? (
              <ActivityIndicator size="small" color={VybeColors.champagneSoft} />
            ) : null}
          </View>
          <Text style={styles.aiReadoutBody}>{predictionMessage}</Text>
        </SectionCard>
      ) : null}

      {/* Section 02: Identity & Category */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.formSection}>
        <Text style={styles.sectionIndex}>02 · IDENTITY &amp; SILHOUETTE</Text>

        <Text style={styles.fieldLabel}>ITEM NAME *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Olive Oxford Shirt"
          placeholderTextColor={VybeColors.mutedStone}
          value={name}
          onChangeText={setName}
          accessibilityLabel="Item name"
        />

        <Text style={styles.fieldLabel}>CATEGORY *</Text>
        <ChipSelector
          options={WARDROBE_CATEGORIES}
          selected={category}
          onSelect={(val) => {
            categoryEditedSincePhoto.current = true;
            setCategory(val);
          }}
        />
        <TextInput
          style={[styles.input, styles.followInput]}
          placeholder="Or enter a custom category..."
          placeholderTextColor={VybeColors.mutedStone}
          value={category}
          onChangeText={(val) => {
            categoryEditedSincePhoto.current = true;
            setCategory(val);
          }}
          accessibilityLabel="Custom category"
        />
      </SectionCard>

      {/* Section 03: Palette & Seasonality */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.formSection}>
        <Text style={styles.sectionIndex}>03 · PALETTE &amp; SEASONALITY</Text>

        <View style={styles.colorHeaderRow}>
          <Text style={[styles.fieldLabel, { marginTop: 0, marginBottom: 0 }]}>
            PRIMARY COLOR *
          </Text>
          {activeColorSwatch ? (
            <View style={styles.swatchPreviewRow}>
              <View
                style={[styles.swatchDot, { backgroundColor: activeColorSwatch }]}
              />
              <Text style={styles.swatchLabel}>{color.trim()}</Text>
            </View>
          ) : null}
        </View>
        <ChipSelector
          options={COMMON_COLORS}
          selected={color}
          onSelect={setColor}
        />
        <TextInput
          style={[styles.input, styles.followInput]}
          placeholder="Or type color (e.g. Charcoal, Teal)"
          placeholderTextColor={VybeColors.mutedStone}
          value={color}
          onChangeText={setColor}
          accessibilityLabel="Custom primary color"
        />

        <Text style={styles.fieldLabel}>STYLE REGISTER</Text>
        <ChipSelector options={STYLES} selected={style} onSelect={setStyle} />

        <Text style={styles.fieldLabel}>SEASONAL ROTATION</Text>
        <ChipSelector options={SEASONS} selected={season} onSelect={setSeason} />
      </SectionCard>

      {/* Section 04: Provenance & Notes */}
      <SectionCard variant="elevated" padding={VybeSpacing.lg} style={styles.formSection}>
        <Text style={styles.sectionIndex}>04 · PROVENANCE &amp; NOTES</Text>

        <Text style={styles.fieldLabel}>HOUSE OR BRAND (OPTIONAL)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Uniqlo, Zara, Local Tailor"
          placeholderTextColor={VybeColors.mutedStone}
          value={brand}
          onChangeText={setBrand}
          accessibilityLabel="Brand"
        />

        <Text style={styles.fieldLabel}>STYLING NOTES (OPTIONAL)</Text>
        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Fit, fabric weight, tailoring cues, or preferred pairings..."
          placeholderTextColor={VybeColors.mutedStone}
          value={notes}
          onChangeText={setNotes}
          multiline
          accessibilityLabel="Styling notes"
        />
      </SectionCard>

      {/* Upload & Save CTA */}
      <View style={styles.ctaWrap}>
        {saving ? (
          <ToastBanner
            variant="info"
            title={
              uploadStage === 'uploading'
                ? 'Step 1 of 2 · Uploading Photograph'
                : 'Step 2 of 2 · Indexing Garment'
            }
            message={
              uploadStage === 'uploading'
                ? 'Compressing and storing your studio image securely...'
                : 'Registering garment metadata in your digital wardrobe...'
            }
            style={styles.progressToast}
          />
        ) : null}

        <Pressable
          style={({ pressed }) => [
            styles.saveBtn,
            saving && styles.saveBtnDisabled,
            pressed && !saving && styles.saveBtnPressed,
          ]}
          onPress={handleSave}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save garment to wardrobe"
        >
          {saving ? (
            <View style={styles.savingRow}>
              <ActivityIndicator color={VybeColors.white} size="small" />
              <Text style={styles.saveBtnText}>
                {uploadStage === 'uploading'
                  ? 'Uploading Photo...'
                  : 'Saving to Wardrobe...'}
              </Text>
            </View>
          ) : (
            <View style={styles.savingRow}>
              <AppIcon name="checkmark.circle" size={18} color={VybeColors.white} />
              <Text style={styles.saveBtnText}>Save to Wardrobe</Text>
            </View>
          )}
        </Pressable>
      </View>
    </ScreenContainer>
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
  resetHeaderBtn: {
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 2,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    backgroundColor: VybeColors.white,
  },
  resetHeaderText: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  bannerWrap: {
    marginBottom: VybeSpacing.lg,
    gap: VybeSpacing.xs,
  },
  viewWardrobeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: VybeColors.sageMist,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm,
  },
  viewWardrobeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.atelierOlive,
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
    letterSpacing: 1.5,
    color: VybeColors.atelierOlive,
    marginBottom: VybeSpacing.xxs,
  },
  removeInlineText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11,
    lineHeight: 15,
    color: VybeColors.error,
  },
  emptyStudioFrame: {
    minHeight: 236,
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
    marginBottom: VybeSpacing.xxs,
  },
  studioEmptyCopy: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: VybeColors.slateInk,
    textAlign: 'center',
    maxWidth: 280,
  },
  previewFrame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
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
    gap: VybeSpacing.xxs + 2,
    backgroundColor: 'rgba(20, 21, 19, 0.82)',
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xxs + 2,
    borderRadius: VybeRadii.pill,
  },
  telemetryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: VybeColors.champagneSoft,
  },
  telemetryPillText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1,
    color: VybeColors.white,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    marginTop: VybeSpacing.sm,
  },
  primaryPickerBtn: {
    flex: 1.4,
    minHeight: 48,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.md,
  },
  primaryPickerText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.white,
  },
  secondaryPickerBtn: {
    flex: 1,
    minHeight: 48,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    paddingHorizontal: VybeSpacing.md,
  },
  secondaryPickerText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: VybeColors.obsidian,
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
    gap: VybeSpacing.xxs + 2,
  },
  aiReadoutEyebrow: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1.4,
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
  fieldLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.2,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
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
    borderRadius: 6,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
  },
  swatchLabel: {
    ...VybeTypeScale.caption,
    color: VybeColors.slateInk,
  },
  input: {
    minHeight: 46,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.xs + 3,
    ...VybeTypeScale.body,
    color: VybeColors.ink,
  },
  followInput: {
    marginTop: VybeSpacing.xs,
  },
  notesInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  ctaWrap: {
    marginTop: VybeSpacing.xxs,
  },
  progressToast: {
    marginBottom: VybeSpacing.sm,
  },
  saveBtn: {
    minHeight: 54,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.xl,
  },
  saveBtnDisabled: {
    opacity: 0.72,
  },
  saveBtnPressed: {
    opacity: 0.9,
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  saveBtnText: {
    ...VybeTypeScale.button,
    letterSpacing: 0.4,
    color: VybeColors.white,
  },
});

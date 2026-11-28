import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import {
  AI_CONFIDENCE_THRESHOLD,
  AI_PREDICTION_TIMEOUT_MS,
  COMMON_COLORS,
  SEASONS,
  STYLES,
  SUPPORTED_AI_CATEGORIES,
  VybeTheme,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';

const formatSuggestedCategory = (raw: string) => {
  const match = WARDROBE_CATEGORIES.find(
    (cat) => cat.toLowerCase() === raw.toLowerCase()
  );
  return match || raw;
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
        // Case C: Unsupported or unmapped prediction
        setPredictionMessage(
          'No automatic match for this garment type. Choose a category below.'
        );
      } else if (
        !hasValidConfidence ||
        result.confidence < AI_CONFIDENCE_THRESHOLD
      ) {
        // Case A: Low-confidence prediction on a supported category
        setPredictionMessage(
          'AI suggestion is uncertain. Please select the category manually.'
        );
      } else if (result.manual_selection_required) {
        // Case B: Supported, confident label that requires manual confirmation (e.g. 'top' -> 't-shirt')
        const formatted = formatSuggestedCategory(suggested);
        setPredictionMessage(
          `AI detected a ${formatted}-style item (${Math.round(
            result.confidence * 100
          )}%). Please confirm or choose the category manually.`
        );
      } else if (categoryEditedSincePhoto.current) {
        // Case D: Confident prediction, preserve user's manual edit
        setPredictionMessage(
          `AI suggests ${formatSuggestedCategory(suggested)}; your choice was kept.`
        );
      } else {
        // Case D: Confident, supported prediction without manual confirmation requirement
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
  };

  const handleSave = async () => {
    if (!selectedImage) {
      Alert.alert('Photo required', 'Please select or capture a clothing photo.');
      return;
    }
    if (!name.trim() || !category.trim() || !color.trim()) {
      Alert.alert(
        'Missing details',
        'Please fill in the clothing name, category, and color.'
      );
      return;
    }
    if (saving) return;

    try {
      setSaving(true);
      const imageUrl = await vybeApi.uploadImage(selectedImage);
      await vybeApi.createGarment({
        name: name.trim(),
        category: category.trim(),
        color: color.trim(),
        brand: brand.trim(),
        style,
        season,
        notes: notes.trim(),
        imageUrl,
      });

      resetForm();
      Alert.alert('Saved to Wardrobe', 'Your garment has been added!', [
        { text: 'Add Another', style: 'cancel' },
        {
          text: 'View Wardrobe',
          onPress: () => router.push('/(tabs)/wardrobe'),
        },
      ]);
    } catch (err) {
      Alert.alert(
        'Could not save item',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.eyebrow}>DIGITAL WARDROBE</Text>
      <Text style={styles.title}>Add Clothing</Text>
      <Text style={styles.subtitle}>
        Upload a photo from your gallery or take a fresh shot. VYBE can suggest
        common categories automatically.
      </Text>

      {/* Photo Picker Row */}
      <View style={styles.pickerRow}>
        <Pressable style={styles.pickerBtn} onPress={openGallery}>
          <AppIcon
            name={{ ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' }}
            size={20}
            color="#FFFFFF"
            fallback="🖼"
          />
          <Text style={styles.pickerBtnText}>Gallery</Text>
        </Pressable>

        <Pressable style={styles.cameraBtn} onPress={openCamera}>
          <AppIcon
            name={{ ios: 'camera.fill', android: 'photo_camera', web: 'photo_camera' }}
            size={20}
            color={VybeTheme.olivePrimary}
            fallback="📷"
          />
          <Text style={styles.cameraBtnText}>Camera</Text>
        </Pressable>
      </View>

      {/* Image Preview */}
      {selectedImage ? (
        <View style={styles.previewCard}>
          <Image
            source={{ uri: selectedImage }}
            style={styles.previewImage}
            contentFit="cover"
          />
          <Pressable style={styles.clearPhotoBtn} onPress={resetForm}>
            <Text style={styles.clearPhotoText}>Remove photo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.placeholderBox}>
          <Text style={styles.placeholderText}>
            Selected garment photo will appear here
          </Text>
        </View>
      )}

      {/* Details Form */}
      <View style={styles.formCard}>
        <Text style={styles.fieldLabel}>Item Name *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Olive Oxford Shirt"
          placeholderTextColor={VybeTheme.mutedLight}
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.fieldLabel}>Category *</Text>
        <ChipSelector
          options={WARDROBE_CATEGORIES}
          selected={category}
          onSelect={(val) => {
            categoryEditedSincePhoto.current = true;
            setCategory(val);
          }}
        />
        <TextInput
          style={[styles.input, { marginTop: 10 }]}
          placeholder="Or enter a custom category..."
          placeholderTextColor={VybeTheme.mutedLight}
          value={category}
          onChangeText={(val) => {
            categoryEditedSincePhoto.current = true;
            setCategory(val);
          }}
        />

        {predictingCategory || predictionMessage !== '' ? (
          <View style={styles.predictionBanner}>
            {predictingCategory ? (
              <ActivityIndicator size="small" color={VybeTheme.oliveAccent} />
            ) : null}
            <Text style={styles.predictionText}>{predictionMessage}</Text>
          </View>
        ) : null}

        <Text style={styles.fieldLabel}>Primary Color *</Text>
        <ChipSelector
          options={COMMON_COLORS}
          selected={color}
          onSelect={setColor}
        />
        <TextInput
          style={[styles.input, { marginTop: 10 }]}
          placeholder="Or type color (e.g. Charcoal, Teal)"
          placeholderTextColor={VybeTheme.mutedLight}
          value={color}
          onChangeText={setColor}
        />

        <Text style={styles.fieldLabel}>Style</Text>
        <ChipSelector options={STYLES} selected={style} onSelect={setStyle} />

        <Text style={styles.fieldLabel}>Season</Text>
        <ChipSelector
          options={SEASONS}
          selected={season}
          onSelect={setSeason}
        />

        <Text style={styles.fieldLabel}>Brand (optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Uniqlo, Zara, Local Tailor"
          placeholderTextColor={VybeTheme.mutedLight}
          value={brand}
          onChangeText={setBrand}
        />

        <Text style={styles.fieldLabel}>Styling Notes (optional)</Text>
        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Fit, fabric, or when you like wearing it..."
          placeholderTextColor={VybeTheme.mutedLight}
          value={notes}
          onChangeText={setNotes}
          multiline
        />

        <Pressable
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <View style={styles.savingRow}>
              <ActivityIndicator color="#FFFFFF" size="small" />
              <Text style={styles.saveBtnText}>Uploading & Saving...</Text>
            </View>
          ) : (
            <Text style={styles.saveBtnText}>Save to Wardrobe</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: VybeTheme.background,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 36,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: VybeTheme.oliveAccent,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: VybeTheme.ink,
    marginTop: 2,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: VybeTheme.muted,
    marginTop: 6,
    marginBottom: 18,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  pickerBtn: {
    flex: 1,
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  pickerBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  cameraBtn: {
    flex: 1,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cameraBtnText: {
    color: VybeTheme.olivePrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  previewCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: VybeTheme.border,
    marginBottom: 16,
  },
  previewImage: {
    width: '100%',
    height: 240,
    borderRadius: 12,
    backgroundColor: VybeTheme.surfaceMuted,
  },
  clearPhotoBtn: {
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  clearPhotoText: {
    fontSize: 12,
    fontWeight: '600',
    color: VybeTheme.dangerText,
  },
  placeholderBox: {
    height: 100,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: VybeTheme.inputBorder,
    backgroundColor: VybeTheme.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  placeholderText: {
    fontSize: 13,
    color: VybeTheme.mutedLight,
  },
  formCard: {
    backgroundColor: VybeTheme.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: VybeTheme.border,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: VybeTheme.ink,
    marginTop: 14,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: VybeTheme.inputBorder,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 14,
    color: VybeTheme.ink,
    backgroundColor: VybeTheme.background,
  },
  notesInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  predictionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: VybeTheme.sageTint,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  predictionText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: VybeTheme.inkSecondary,
  },
  saveBtn: {
    backgroundColor: VybeTheme.olivePrimary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 22,
  },
  savingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});


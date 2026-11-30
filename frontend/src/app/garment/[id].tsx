import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import {
  COMMON_COLORS,
  SEASONS,
  STYLES,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { Garment } from '@/types/vybe';

export default function GarmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [garment, setGarment] = useState<Garment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failedHeroUri, setFailedHeroUri] = useState<string | null>(null);

  // Edit form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState('Casual');
  const [season, setSeason] = useState('All-Season');
  const [notes, setNotes] = useState('');

  const populateForm = (item: Garment) => {
    setName(item.name);
    setCategory(item.category);
    setColor(item.color);
    setBrand(item.brand || '');
    setStyle(item.style || 'Casual');
    setSeason(item.season || 'All-Season');
    setNotes(item.notes || '');
  };

  const loadGarment = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getGarmentById(id);
      setGarment(res.garment);
      populateForm(res.garment);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load garment details.'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;

    const fetchInitial = async () => {
      try {
        const res = await vybeApi.getGarmentById(id);
        if (!active) return;
        setGarment(res.garment);
        populateForm(res.garment);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load garment details.'
        );
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchInitial();
    return () => {
      active = false;
    };
  }, [id]);

  const handleSaveEdit = async () => {
    if (!garment) return;
    if (!name.trim() || !category.trim() || !color.trim()) {
      Alert.alert(
        'Missing details',
        'Name, category, and color are required.'
      );
      return;
    }

    try {
      setBusy(true);
      const res = await vybeApi.updateGarment(garment._id, {
        name: name.trim(),
        category: category.trim(),
        color: color.trim(),
        brand: brand.trim(),
        style,
        season,
        notes: notes.trim(),
      });
      setGarment(res.garment);
      populateForm(res.garment);
      setEditing(false);
      Alert.alert('Updated', 'Clothing details updated.');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not update garment.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkWorn = async () => {
    if (!garment) return;
    try {
      setBusy(true);
      const res = await vybeApi.markGarmentWorn(garment._id);
      setGarment(res.garment);
      Alert.alert('Logged', 'Garment marked as worn!');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Could not mark garment as worn.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = () => {
    if (!garment) return;
    Alert.alert(
      'Delete clothing item?',
      'This item will be permanently removed from your wardrobe.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              setBusy(true);
              await vybeApi.deleteGarment(garment._id);
              router.back();
            } catch (err) {
              Alert.alert(
                'Error',
                err instanceof Error ? err.message : 'Could not delete garment.'
              );
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const heroUri =
    typeof garment?.imageUrl === 'string' ? garment.imageUrl.trim() : '';
  const heroImageBroken =
    heroUri.length === 0 || (heroUri.length > 0 && failedHeroUri === heroUri);

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['bottom']}>
        <StatusBanner
          loading={loading}
          loadingText="Loading piece details..."
          error={error}
          onRetry={loadGarment}
        />

        {garment ? (
          <>
            <View style={styles.heroFrame}>
              {heroImageBroken ? (
                <View style={styles.heroFallback}>
                  <AppIcon
                    name="hanger"
                    size={32}
                    color={VybeColors.champagneBronze}
                  />
                  <Text style={styles.heroFallbackText}>IMAGE UNAVAILABLE</Text>
                </View>
              ) : (
                <Image
                  source={{ uri: heroUri }}
                  style={styles.heroImage}
                  contentFit="cover"
                  transition={220}
                  cachePolicy="memory-disk"
                  onError={() => setFailedHeroUri(heroUri)}
                />
              )}
            </View>

          {!editing ? (
            <View style={styles.specSection}>
              <View style={styles.headerRow}>
                <Text style={styles.categoryEyebrow}>{garment.category}</Text>
                <Pressable
                  onPress={() => setEditing(true)}
                  style={styles.editLinkBtn}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Edit garment details"
                >
                  <Text style={styles.editLink}>Edit Details</Text>
                </Pressable>
              </View>

              <Text style={styles.title}>{garment.name}</Text>

              {/* Hairline Editorial Spec Table */}
              <View style={styles.specTable}>
                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>COLOR</Text>
                  <Text style={styles.specValue}>{garment.color}</Text>
                </View>
                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>STYLE</Text>
                  <Text style={styles.specValue}>
                    {garment.style || 'Casual'}
                  </Text>
                </View>
                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>SEASON</Text>
                  <Text style={styles.specValue}>
                    {garment.season || 'All-Season'}
                  </Text>
                </View>
                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>BRAND</Text>
                  <Text style={styles.specValue}>
                    {garment.brand || 'Not specified'}
                  </Text>
                </View>
                <View style={styles.specRow}>
                  <Text style={styles.specLabel}>WEAR COUNT</Text>
                  <Text style={styles.specValue}>
                    {garment.wearCount} times
                  </Text>
                </View>
                <View style={[styles.specRow, styles.specRowLast]}>
                  <Text style={styles.specLabel}>LAST WORN</Text>
                  <Text style={styles.specValue}>
                    {garment.lastWornAt
                      ? new Date(garment.lastWornAt).toLocaleDateString()
                      : 'Never worn'}
                  </Text>
                </View>
              </View>

              {garment.notes ? (
                <View style={styles.notesBlock}>
                  <Text style={styles.specLabel}>NOTES</Text>
                  <Text style={styles.notesText}>{garment.notes}</Text>
                </View>
              ) : null}

              <Pressable
                style={[styles.primaryBtn, busy && styles.disabled]}
                onPress={handleMarkWorn}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Mark as Worn Today"
              >
                {busy ? (
                  <ActivityIndicator color={VybeColors.canvas} size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Mark as Worn Today</Text>
                )}
              </Pressable>

              <Pressable
                style={styles.deleteBtn}
                onPress={handleDelete}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Delete Item"
              >
                <Text style={styles.deleteBtnText}>Delete Item</Text>
              </Pressable>
            </View>
          ) : (
            <SectionCard variant="elevated">
              <Text style={styles.editHeading}>Edit Garment</Text>

              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                accessibilityLabel="Garment name"
              />

              <Text style={styles.fieldLabel}>Category *</Text>
              <ChipSelector
                options={WARDROBE_CATEGORIES}
                selected={category}
                onSelect={setCategory}
              />

              <Text style={styles.fieldLabel}>Color *</Text>
              <ChipSelector
                options={COMMON_COLORS}
                selected={color}
                onSelect={setColor}
              />
              <TextInput
                style={[styles.input, { marginTop: VybeSpacing.xs }]}
                value={color}
                onChangeText={setColor}
                accessibilityLabel="Custom garment color"
              />

              <Text style={styles.fieldLabel}>Style</Text>
              <ChipSelector
                options={STYLES}
                selected={style}
                onSelect={setStyle}
              />

              <Text style={styles.fieldLabel}>Season</Text>
              <ChipSelector
                options={SEASONS}
                selected={season}
                onSelect={setSeason}
              />

              <Text style={styles.fieldLabel}>Brand</Text>
              <TextInput
                style={styles.input}
                value={brand}
                onChangeText={setBrand}
                accessibilityLabel="Garment brand"
              />

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={[styles.input, styles.notesInput]}
                value={notes}
                onChangeText={setNotes}
                multiline
                accessibilityLabel="Garment notes"
              />

              <View style={styles.editActions}>
                <Pressable
                  style={styles.cancelBtn}
                  onPress={() => {
                    populateForm(garment);
                    setEditing(false);
                  }}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel garment edits"
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </Pressable>
                <Pressable
                  style={[styles.saveEditBtn, busy && styles.disabled]}
                  onPress={handleSaveEdit}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel="Save garment changes"
                >
                  {busy ? (
                    <ActivityIndicator color={VybeColors.canvas} size="small" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Save Changes</Text>
                  )}
                </Pressable>
              </View>
            </SectionCard>
          )}
        </>
      ) : null}
    </ScreenContainer>
  </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  heroFrame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    marginBottom: VybeSpacing.lg,
    ...VybeElevation.subtleCard,
  },
  heroFallback: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
  },
  heroFallbackText: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  specSection: {
    paddingBottom: VybeSpacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: VybeSpacing.xxs,
  },
  categoryEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
  },
  editLinkBtn: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
  },
  editLink: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.atelierOlive,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.md,
  },
  specTable: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    marginBottom: VybeSpacing.md,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    paddingVertical: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  specRowLast: {
    borderBottomWidth: 0,
  },
  specLabel: {
    ...VybeTypeScale.eyebrow,
    fontSize: 10,
    color: VybeColors.mutedStone,
  },
  specValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
    textTransform: 'capitalize',
  },
  notesBlock: {
    paddingVertical: VybeSpacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.sm,
    gap: 4,
  },
  notesText: {
    ...VybeTypeScale.bodySmall,
    color: VybeColors.slateInk,
  },
  primaryBtn: {
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: VybeSpacing.md,
  },
  disabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    ...VybeTypeScale.button,
    color: VybeColors.canvas,
  },
  deleteBtn: {
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.errorBg,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: VybeSpacing.sm,
  },
  deleteBtnText: {
    ...VybeTypeScale.button,
    color: VybeColors.error,
  },
  editHeading: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.xs,
  },
  fieldLabel: {
    ...VybeTypeScale.caption,
    fontFamily: VybeFonts.sansSemiBold,
    color: VybeColors.ink,
    marginTop: VybeSpacing.sm,
    marginBottom: 6,
  },
  input: {
    minHeight: VybeLayout.inputHeight,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    borderRadius: VybeRadii.md,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 10,
    fontFamily: VybeFonts.sansRegular,
    fontSize: 14,
    color: VybeColors.ink,
    backgroundColor: VybeColors.canvas,
  },
  notesInput: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  editActions: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    marginTop: VybeSpacing.md,
  },
  cancelBtn: {
    flex: 1,
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    ...VybeTypeScale.button,
    color: VybeColors.slateInk,
  },
  saveEditBtn: {
    flex: 1,
    minHeight: VybeLayout.buttonHeight,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

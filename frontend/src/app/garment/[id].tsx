import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppIcon } from '@/components/vybe/AppIcon';
import { ChipSelector } from '@/components/vybe/ChipSelector';
import { ConfirmationDialog } from '@/components/vybe/ConfirmationDialog';
import { ScreenContainer } from '@/components/vybe/ScreenContainer';
import { SectionCard } from '@/components/vybe/SectionCard';
import { StatusBanner } from '@/components/vybe/StatusBanner';
import { ToastBanner } from '@/components/vybe/ToastBanner';
import { VybeButton } from '@/components/vybe/VybeButton';
import { VybeTextInput } from '@/components/vybe/VybeTextInput';
import {
  COMMON_COLORS,
  GARMENT_COLOR_SWATCHES,
  GARMENT_FABRICS,
  SEASONS,
  STYLES,
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
  WARDROBE_CATEGORIES,
} from '@/constants/vybe';
import { vybeApi } from '@/services/vybeApi';
import { Garment, GarmentQualityEvaluation, GarmentRoiMetrics } from '@/types/vybe';
import {
  formatGarmentDisplayName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';

export default function GarmentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [garment, setGarment] = useState<Garment | null>(null);
  const [qualityEvaluation, setQualityEvaluation] =
    useState<GarmentQualityEvaluation | null>(null);
  const [roiMetrics, setRoiMetrics] = useState<GarmentRoiMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failedHeroUri, setFailedHeroUri] = useState<string | null>(null);
  const [viewOriginal, setViewOriginal] = useState(false);
  const [previewRotation, setPreviewRotation] = useState<0 | 90 | 180 | 270>(0);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [bannerFeedback, setBannerFeedback] = useState<{
    variant: 'success' | 'error' | 'warning';
    title: string;
    message: string;
  } | null>(null);

  // Edit form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [style, setStyle] = useState('Casual');
  const [season, setSeason] = useState('All-Season');
  const [fabric, setFabric] = useState('');
  const [fabricHintNote, setFabricHintNote] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const populateForm = (item: Garment) => {
    setName(item.name);
    setCategory(item.category);
    setColor(item.color);
    setBrand(item.brand || '');
    setStyle(item.style || 'Casual');
    setSeason(item.season || 'All-Season');
    setFabric(item.fabric || '');
    setFabricHintNote(null);
    setNotes(item.notes || '');
  };

  const loadGarment = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await vybeApi.getGarmentById(id);
      setGarment(res.garment);
      setQualityEvaluation(res.qualityEvaluation || null);
      setRoiMetrics(res.roiMetrics || null);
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
        setQualityEvaluation(res.qualityEvaluation || null);
        setRoiMetrics(res.roiMetrics || null);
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
      setBannerFeedback({
        variant: 'warning',
        title: 'Missing Details',
        message: 'Name, category, and color are required.',
      });
      return;
    }

    try {
      setBusy(true);
      setBannerFeedback(null);
      const res = await vybeApi.updateGarment(garment._id, {
        name: name.trim(),
        category: category.trim(),
        color: color.trim(),
        brand: brand.trim(),
        style,
        season,
        fabric: fabric.trim(),
        notes: notes.trim(),
      });
      setGarment(res.garment);
      populateForm(res.garment);
      setEditing(false);
      setBannerFeedback({
        variant: 'success',
        title: 'Piece Updated',
        message: 'Clothing details updated in your archive.',
      });
    } catch (err) {
      setBannerFeedback({
        variant: 'error',
        title: 'Update Failed',
        message:
          err instanceof Error ? err.message : 'Could not update garment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkWorn = async () => {
    if (!garment) return;
    try {
      setBusy(true);
      setBannerFeedback(null);
      const res = await vybeApi.markGarmentWorn(garment._id);
      setGarment(res.garment);
      setBannerFeedback({
        variant: 'success',
        title: 'Wear Logged',
        message: 'Garment marked as worn today.',
      });
    } catch (err) {
      setBannerFeedback({
        variant: 'error',
        title: 'Could Not Log Wear',
        message:
          err instanceof Error ? err.message : 'Could not mark garment as worn.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = () => {
    if (!garment) return;
    setDeleteConfirmOpen(true);
  };

  const confirmDeleteGarment = async () => {
    if (!garment) return;
    try {
      setBusy(true);
      await vybeApi.deleteGarment(garment._id);
      setDeleteConfirmOpen(false);
      router.back();
    } catch (err) {
      setDeleteConfirmOpen(false);
      setBannerFeedback({
        variant: 'error',
        title: 'Delete Failed',
        message:
          err instanceof Error ? err.message : 'Could not delete garment.',
      });
      setBusy(false);
    }
  };

  const catalogueDisplay = garment
    ? resolveGarmentCatalogueDisplay(garment, viewOriginal)
    : null;
  const rawHeroUri = catalogueDisplay?.displayUri || '';
  const modelFailed =
    Boolean(catalogueDisplay?.isModelWorn) &&
    failedHeroUri === catalogueDisplay?.modelUri &&
    Boolean(catalogueDisplay?.originalUri);
  const heroUri = modelFailed ? (catalogueDisplay?.originalUri || '') : rawHeroUri;
  const heroIsModel = Boolean(catalogueDisplay?.isModelWorn) && !modelFailed;
  const heroImageBroken =
    heroUri.length === 0 || (heroUri.length > 0 && failedHeroUri === heroUri);
  const colorSwatch = garment ? GARMENT_COLOR_SWATCHES[garment.color] || null : null;

  return (
    <KeyboardAvoidingView
      style={styles.flexOne}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScreenContainer edges={['top', 'bottom']}>
        <View style={styles.topNavBar}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back to wardrobe"
          >
            <AppIcon name="arrow_back" size={18} color={VybeColors.ink} />
          </Pressable>
          <View style={styles.flexOne}>
            <Text style={styles.navEyebrow}>DIGITAL ARCHIVE</Text>
            <Text style={styles.navTitle}>Archive Piece</Text>
          </View>
          {garment && !editing ? (
            <VybeButton
              label="Edit"
              icon="edit"
              variant="secondary"
              size="compact"
              onPress={() => setEditing(true)}
              accessibilityLabel="Edit garment details"
            />
          ) : null}
        </View>

        <StatusBanner
          loading={loading}
          loadingText="Loading piece details..."
          error={error}
          onRetry={() => void loadGarment()}
        />

        {bannerFeedback ? (
          <ToastBanner
            variant={bannerFeedback.variant}
            title={bannerFeedback.title}
            message={bannerFeedback.message}
            onDismiss={() => setBannerFeedback(null)}
            style={styles.feedbackBanner}
          />
        ) : null}

        {garment ? (
          <>
            {/* Studio Matte Hero Portrait */}
            <View style={styles.heroFrame}>
              {heroImageBroken ? (
                <View style={styles.heroFallback}>
                  <AppIcon
                    name="hanger"
                    size={32}
                    color={VybeColors.champagneBronze}
                  />
                  <Text style={styles.heroFallbackText}>No photo</Text>
                </View>
              ) : (
                <Image
                  source={{ uri: heroUri }}
                  style={[
                    styles.heroImage,
                    previewRotation !== 0 && {
                      transform: [{ rotate: `${previewRotation}deg` }],
                    },
                  ]}
                  contentFit={
                    heroIsModel && !catalogueDisplay?.isCutout ? 'cover' : 'contain'
                  }
                  contentPosition={
                    heroIsModel && !catalogueDisplay?.isCutout
                      ? catalogueDisplay?.framingSpec.contentPosition || 'center'
                      : 'center'
                  }
                  transition={220}
                  cachePolicy="memory-disk"
                  onError={() => setFailedHeroUri(heroUri)}
                />
              )}

              <View style={styles.heroCatBadge}>
                <Text style={styles.heroCatBadgeText}>
                  {garment.category.toUpperCase()}
                </Text>
              </View>
            </View>

            {catalogueDisplay?.hasReadyModelImage ? (
              <View style={styles.catalogueToggleRow}>
                <VybeButton
                  label="Model View"
                  icon="eye"
                  variant={!viewOriginal ? 'primary' : 'secondary'}
                  size="compact"
                  onPress={() => setViewOriginal(false)}
                  accessibilityLabel="Show model-worn catalogue view"
                />
                <VybeButton
                  label="Original Photo"
                  icon="image"
                  variant={viewOriginal ? 'primary' : 'secondary'}
                  size="compact"
                  onPress={() => setViewOriginal(true)}
                  accessibilityLabel="Show original uploaded garment photo"
                />
                <VybeButton
                  label={previewRotation === 0 ? 'Rotate 90°' : `Rotate (${previewRotation}°)`}
                  variant="ghost"
                  size="compact"
                  icon="refresh"
                  onPress={() =>
                    setPreviewRotation((prev) => (((prev + 90) % 360) as 0 | 90 | 180 | 270))
                  }
                  accessibilityLabel="Rotate garment preview 90 degrees"
                />
              </View>
            ) : catalogueDisplay?.isFailed ? (
              <View style={styles.catalogueToggleRow}>
                <VybeButton
                  label="Retry Model View"
                  icon="refresh"
                  variant="secondary"
                  size="compact"
                  loading={busy}
                  onPress={async () => {
                    if (!garment) return;
                    setBusy(true);
                    try {
                      const res = await vybeApi.retryGarmentCatalogue(garment._id);
                      setGarment(res.garment);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  accessibilityLabel="Retry catalogue model presentation"
                />
              </View>
            ) : null}

            {!editing ? (
              <View style={styles.specSection}>
                <Text style={styles.title}>{formatGarmentDisplayName(garment)}</Text>

                {/* 3-Metric Editorial Quick Tiles */}
                <SectionCard
                  variant="elevated"
                  padding={VybeSpacing.md}
                  style={styles.quickMetricsCard}
                >
                  <View style={styles.quickMetricsRow}>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricValue}>
                        {garment.wearCount}×
                      </Text>
                      <Text style={styles.metricLabel}>WEARS</Text>
                    </View>
                    <View style={styles.metricDivider} />
                    <View style={styles.metricCell}>
                      <Text style={styles.metricValueText} numberOfLines={1}>
                        {garment.style || 'Casual'}
                      </Text>
                      <Text style={styles.metricLabel}>STYLE</Text>
                    </View>
                    <View style={styles.metricDivider} />
                    <View style={styles.metricCell}>
                      <Text style={styles.metricValueText} numberOfLines={1}>
                        {garment.season || 'All-Season'}
                      </Text>
                      <Text style={styles.metricLabel}>SEASON</Text>
                    </View>
                  </View>
                </SectionCard>

                {/* Provenance & Metadata Dossier */}
                <SectionCard
                  variant="hairline"
                  padding={VybeSpacing.md}
                  style={styles.dossierCard}
                >
                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>COLOR</Text>
                    <View style={styles.colorValueRow}>
                      {colorSwatch ? (
                        <View
                          style={[
                            styles.swatchDot,
                            { backgroundColor: colorSwatch },
                          ]}
                        />
                      ) : null}
                      <Text style={styles.specValue}>{garment.color}</Text>
                    </View>
                  </View>

                  <View style={styles.specRow}>
                    <Text style={styles.specLabel}>HOUSE / BRAND</Text>
                    <Text style={styles.specValue}>
                      {garment.brand || 'Not specified'}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.specRow,
                      !garment.notes && !garment.fabric && styles.specRowLast,
                    ]}
                  >
                    <Text style={styles.specLabel}>LAST WORN</Text>
                    <Text style={styles.specValue}>
                      {garment.lastWornAt
                        ? new Date(garment.lastWornAt).toLocaleDateString()
                        : 'Never worn'}
                    </Text>
                  </View>

                  {garment.fabric ? (
                    <View
                      style={[
                        styles.specRow,
                        !garment.notes && styles.specRowLast,
                      ]}
                    >
                      <Text style={styles.specLabel}>FABRIC</Text>
                      <Text style={styles.specValue}>{garment.fabric}</Text>
                    </View>
                  ) : null}

                  {garment.notes ? (
                    <View style={styles.notesBlock}>
                      <Text style={styles.specLabel}>STYLING NOTES</Text>
                      <Text style={styles.notesText}>{garment.notes}</Text>
                    </View>
                  ) : null}
                </SectionCard>

                {qualityEvaluation || roiMetrics ? (
                  <SectionCard
                    variant="linen"
                    padding={VybeSpacing.md}
                    style={styles.evalCard}
                  >
                    <View style={styles.evalHeaderRow}>
                      <Text style={styles.specLabel}>QUALITY &amp; VALUE</Text>
                      {qualityEvaluation?.overallScore !== null &&
                      qualityEvaluation?.overallScore !== undefined ? (
                        <Text style={styles.evalScoreBadge}>
                          {qualityEvaluation.overallScore}/100
                        </Text>
                      ) : (
                        <Text style={styles.evalScoreMuted}>ADD DETAILS</Text>
                      )}
                    </View>

                    {qualityEvaluation?.breakdown &&
                    qualityEvaluation.breakdown.length > 0 ? (
                      <View style={styles.evalBreakdownRow}>
                        {qualityEvaluation.breakdown.map((dim) => (
                          <View key={dim.key} style={styles.evalChip}>
                            <Text style={styles.evalChipText}>
                              {dim.label}: {dim.score}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}

                    {roiMetrics ? (
                      <Text style={styles.evalMetaText}>
                        {roiMetrics.costPerWearInr !== null
                          ? `Cost per wear: ₹${Math.round(roiMetrics.costPerWearInr)} · ${roiMetrics.valueLabel}`
                          : roiMetrics.cpwStatus === 'unworn'
                            ? 'Unworn yet — wear to calculate cost per wear'
                            : 'Add purchase price to calculate cost per wear'}
                        {roiMetrics.compatiblePeers > 0
                          ? ` · Pairs with ${roiMetrics.compatiblePeers} ${roiMetrics.compatiblePeers === 1 ? 'piece' : 'pieces'}`
                          : ''}
                      </Text>
                    ) : null}

                    {qualityEvaluation?.missingDataFields &&
                    qualityEvaluation.missingDataFields.length > 0 ? (
                      <Text style={styles.evalMissingText}>
                        Missing (not penalized):{' '}
                        {qualityEvaluation.missingDataFields
                          .map((field) =>
                            field === 'purchasePrice' ? 'price' : field
                          )
                          .join(', ')}
                      </Text>
                    ) : null}
                  </SectionCard>
                ) : null}

                <View style={styles.actionGroup}>
                  <VybeButton
                    label="Mark as Worn Today"
                    icon="checkmark.circle"
                    variant="primary"
                    loading={busy}
                    onPress={() => void handleMarkWorn()}
                    accessibilityLabel="Mark as Worn Today"
                  />

                  <VybeButton
                    label="Delete Item"
                    icon="trash"
                    variant="destructive"
                    disabled={busy}
                    onPress={handleDelete}
                    accessibilityLabel="Delete Item"
                  />
                </View>
              </View>
            ) : (
              <SectionCard variant="elevated" padding={VybeSpacing.lg}>
                <Text style={styles.editHeading}>Edit Garment</Text>

                <VybeTextInput
                  label="NAME *"
                  value={name}
                  onChangeText={setName}
                  onClear={() => setName('')}
                  accessibilityLabel="Garment name"
                  containerStyle={styles.inputGap}
                />

                <Text style={styles.fieldLabel}>CATEGORY *</Text>
                <ChipSelector
                  options={WARDROBE_CATEGORIES}
                  selected={category}
                  scrollable
                  onSelect={setCategory}
                />

                <Text style={styles.fieldLabel}>COLOR *</Text>
                <ChipSelector
                  options={COMMON_COLORS}
                  selected={color}
                  scrollable
                  onSelect={setColor}
                />
                <VybeTextInput
                  value={color}
                  onChangeText={setColor}
                  onClear={() => setColor('')}
                  placeholder="Custom color..."
                  accessibilityLabel="Custom garment color"
                  containerStyle={styles.followInputGap}
                />

                <Text style={styles.fieldLabel}>STYLE</Text>
                <ChipSelector
                  options={STYLES}
                  selected={style}
                  scrollable
                  onSelect={setStyle}
                />

                <Text style={styles.fieldLabel}>SEASON</Text>
                <ChipSelector
                  options={SEASONS}
                  selected={season}
                  scrollable
                  onSelect={setSeason}
                />

                <Text style={styles.fieldLabel}>FABRIC</Text>
                <ChipSelector
                  options={GARMENT_FABRICS}
                  selected={fabric || 'Unknown'}
                  scrollable
                  onSelect={(val) => {
                    setFabric(val);
                    setFabricHintNote(null);
                  }}
                />
                <VybeButton
                  label="Suggest Fabric"
                  variant="ghost"
                  size="compact"
                  onPress={() => {
                    void vybeApi
                      .suggestGarmentFabric({ name, category, season, notes })
                      .then((res) => {
                        if (res.suggestedFabric) setFabric(res.suggestedFabric);
                        setFabricHintNote(res.note);
                      })
                      .catch(() => {
                        setFabricHintNote('Select fabric manually or leave Unknown.');
                      });
                  }}
                  accessibilityLabel="Suggest fabric"
                />
                {fabricHintNote ? (
                  <Text style={styles.notesText}>{fabricHintNote}</Text>
                ) : null}

                <VybeTextInput
                  label="BRAND"
                  value={brand}
                  onChangeText={setBrand}
                  onClear={() => setBrand('')}
                  placeholder="Optional brand or tailor"
                  accessibilityLabel="Garment brand"
                  containerStyle={styles.inputGapTop}
                />

                <VybeTextInput
                  label="NOTES"
                  value={notes}
                  onChangeText={setNotes}
                  onClear={() => setNotes('')}
                  placeholder="Fit, fabric weight, styling cues..."
                  multiline
                  accessibilityLabel="Garment notes"
                  containerStyle={styles.inputGapTop}
                />

                <View style={styles.editActions}>
                  <VybeButton
                    label="Cancel"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      populateForm(garment);
                      setEditing(false);
                    }}
                    accessibilityLabel="Cancel garment edits"
                    style={styles.flexOne}
                  />
                  <VybeButton
                    label="Save Changes"
                    variant="primary"
                    loading={busy}
                    onPress={() => void handleSaveEdit()}
                    accessibilityLabel="Save garment changes"
                    style={styles.flexOne}
                  />
                </View>
              </SectionCard>
            )}
          </>
        ) : null}
      </ScreenContainer>

      <ConfirmationDialog
        visible={deleteConfirmOpen}
        eyebrow="REMOVE PIECE"
        title="Delete clothing item?"
        message="This piece will be permanently removed from your digital wardrobe and future outfit generations."
        confirmLabel="Delete"
        cancelLabel="Keep Piece"
        destructive
        busy={busy}
        onConfirm={() => void confirmDeleteGarment()}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  catalogueToggleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.sm,
    marginBottom: VybeSpacing.md,
  },
  backBtn: {
    width: VybeLayout.touchTargetMin,
    height: VybeLayout.touchTargetMin,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.white,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
    color: VybeColors.champagneBronze,
  },
  navTitle: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
  },
  feedbackBanner: {
    marginBottom: VybeSpacing.md,
  },
  heroFrame: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: VybeRadii.lg,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    padding: VybeSpacing.md,
    marginBottom: VybeSpacing.lg,
    position: 'relative',
    ...VybeElevation.subtleCard,
  },
  heroCatBadge: {
    position: 'absolute',
    top: VybeSpacing.sm,
    left: VybeSpacing.sm,
    backgroundColor: VybeAlpha.obsidianOverlay82,
    borderWidth: 1,
    borderColor: VybeAlpha.champagneBorder30,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
  },
  heroCatBadgeText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.champagneSoft,
  },
  heroFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
  },
  heroFallbackText: {
    ...VybeTypeScale.eyebrow,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  specSection: {
    paddingBottom: VybeSpacing.md,
  },
  title: {
    ...VybeTypeScale.screenTitle,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.md,
  },
  quickMetricsCard: {
    marginBottom: VybeSpacing.md,
  },
  quickMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: VybeColors.hairline,
    marginHorizontal: VybeSpacing.xs,
  },
  metricValue: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 22,
    lineHeight: 26,
    color: VybeColors.ink,
  },
  metricValueText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 22,
    color: VybeColors.ink,
  },
  metricLabel: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.champagneBronze,
    marginTop: 2,
  },
  dossierCard: {
    marginBottom: VybeSpacing.lg,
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
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  colorValueRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
  },
  specValue: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 14,
    color: VybeColors.ink,
    textTransform: 'capitalize',
    textAlign: 'right',
  },
  notesBlock: {
    paddingTop: VybeSpacing.sm,
    gap: 4,
  },
  notesText: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 20,
    color: VybeColors.slateInk,
  },
  actionGroup: {
    gap: VybeSpacing.sm,
  },
  editHeading: {
    ...VybeTypeScale.lookTitle,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.xs,
  },
  fieldLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  inputGap: {
    marginBottom: VybeSpacing.xs,
  },
  followInputGap: {
    marginTop: VybeSpacing.xs,
  },
  inputGapTop: {
    marginTop: VybeSpacing.md,
  },
  editActions: {
    flexDirection: 'row',
    gap: VybeSpacing.sm,
    marginTop: VybeSpacing.lg,
  },
  evalCard: {
    gap: VybeSpacing.sm,
  },
  evalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  evalScoreBadge: {
    fontFamily: VybeFonts.monoSemiBold,
    fontSize: 13,
    color: VybeColors.atelierOlive,
  },
  evalScoreMuted: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    letterSpacing: 0.3,
    color: VybeColors.slateInk,
  },
  evalBreakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  evalChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: VybeRadii.xs,
    backgroundColor: VybeColors.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
  },
  evalChipText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.ink,
  },
  evalMetaText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12.5,
    color: VybeColors.ink,
  },
  evalMissingText: {
    fontFamily: VybeFonts.sansRegular,
    fontSize: 12,
    color: VybeColors.slateInk,
  },
});

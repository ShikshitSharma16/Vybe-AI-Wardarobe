import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  OCCASIONS,
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { OutfitRecommendation, StyleCheckEvaluation } from '@/types/vybe';
import { AppIcon } from './AppIcon';
import { BottomSheetModal } from './BottomSheetModal';
import { ChipSelector } from './ChipSelector';
import { ToastBanner } from './ToastBanner';
import { VybeButton } from './VybeButton';
import { VybeTextInput } from './VybeTextInput';

type StyleCheckModalProps = {
  visible: boolean;
  onClose: () => void;
  styleCheckOutfit: OutfitRecommendation | null;
  styleCheckOccasion: string;
  onOccasionChange: (occasion: string) => void;
  styleCheckPhoto: string | null;
  onPickPhoto: () => void;
  onClearPhoto: () => void;
  photoConsentGranted: boolean;
  onTogglePhotoConsent: () => void;
  nonPersonalImageConfirmed: boolean;
  onToggleNonPersonalConfirmed: () => void;
  styleCheckNotes: string;
  onNotesChange: (notes: string) => void;
  styleCheckLoading: boolean;
  styleCheckError: string | null;
  styleEvaluation: StyleCheckEvaluation | null;
  onRunStyleCheck: () => void;
};

export function StyleCheckModal({
  visible,
  onClose,
  styleCheckOutfit,
  styleCheckOccasion,
  onOccasionChange,
  styleCheckPhoto,
  onPickPhoto,
  onClearPhoto,
  photoConsentGranted,
  onTogglePhotoConsent,
  nonPersonalImageConfirmed,
  onToggleNonPersonalConfirmed,
  styleCheckNotes,
  onNotesChange,
  styleCheckLoading,
  styleCheckError,
  styleEvaluation,
  onRunStyleCheck,
}: StyleCheckModalProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);

  const dualConsentReady = Boolean(
    styleCheckPhoto && photoConsentGranted && nonPersonalImageConfirmed
  );

  return (
    <BottomSheetModal
      visible={visible}
      eyebrow="CONSTRUCTIVE STYLE CRITIQUE"
      title="Outfit Style Check"
      onClose={onClose}
      maxHeightRatio={0.92}
    >
      {/* Context Indicator */}
      <View style={styles.modeContextPill}>
        <Text style={styles.modeContextPillText}>
          {styleCheckOutfit
            ? `Linked Outfit: ${styleCheckOutfit.title} (${styleCheckOutfit.items.length} wardrobe items)`
            : 'Standalone Outfit Photo (No linked wardrobe garments)'}
        </Text>
      </View>

      {/* Primary Action First: Studio Garment / Look Photo Picker */}
      <Text style={styles.modalSectionLabel}>GARMENT OR LOOK PHOTOGRAPH</Text>
      <View style={styles.photoPickerRow}>
        <VybeButton
          label={
            styleCheckPhoto
              ? 'Change Outfit Photo'
              : styleCheckOutfit
                ? 'Attach Photo (Optional)'
                : 'Select Outfit Photo'
          }
          icon="photo_library"
          variant={styleCheckPhoto ? 'secondary' : 'olive'}
          size="compact"
          disabled={styleCheckLoading}
          onPress={onPickPhoto}
          accessibilityLabel={
            styleCheckPhoto ? 'Change outfit photo' : 'Choose outfit photo'
          }
          style={styles.flexOne}
        />

        {styleCheckPhoto ? (
          <VybeButton
            label="Remove"
            variant="destructive"
            size="compact"
            disabled={styleCheckLoading}
            onPress={onClearPhoto}
            accessibilityLabel="Remove attached photo"
          />
        ) : null}
      </View>

      {styleCheckPhoto ? (
        <>
          <View style={styles.photoSelectedPill}>
            <Text style={styles.photoSelectedPillText}>
              READY · MAX 5 MB
            </Text>
          </View>
          <View style={styles.previewFrame}>
            <Image
              source={{ uri: styleCheckPhoto }}
              style={styles.previewImg}
              contentFit="contain"
              transition={180}
            />
          </View>

          {/* Dual-Consent Privacy Gate (Unchecked by Default, Session-Only) */}
          <View style={styles.consentCard}>
            <Text style={styles.consentEyebrow}>PRIVACY &amp; SAFETY GATE</Text>
            <Text style={styles.consentCardTitle}>
              Visual AI Consent &amp; Non-Personal Photo Confirmations
            </Text>

            <Pressable
              style={styles.checkboxRow}
              disabled={styleCheckLoading}
              onPress={onTogglePhotoConsent}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: photoConsentGranted }}
              accessibilityLabel="Allow external AI analysis of this photo."
            >
              <View
                style={[
                  styles.checkboxBox,
                  photoConsentGranted && styles.checkboxBoxChecked,
                ]}
              >
                {photoConsentGranted ? (
                  <AppIcon
                    name="checkmark"
                    size={13}
                    color={VybeColors.white}
                  />
                ) : null}
              </View>
              <Text style={styles.checkboxLabel}>
                Allow external AI analysis of this photo.
              </Text>
            </Pressable>
            <Text style={styles.consentDisclosureText}>
              • Your uploaded photo, occasion, notes, and any linked garment
              metadata will be sent to Google&apos;s Gemini API.{'\n'}• VYBE
              processes the image transiently in backend memory and does not
              save Style Check images to permanent storage.{'\n'}• Gemini Free
              Tier may use submitted content to improve Google products and may
              permit human review under its applicable terms. Do not upload
              personal, identifiable, or sensitive photographs.
            </Text>

            <Pressable
              style={[styles.checkboxRow, styles.secondCheckboxRow]}
              disabled={styleCheckLoading}
              onPress={onToggleNonPersonalConfirmed}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: nonPersonalImageConfirmed }}
              accessibilityLabel="I confirm this is a non-personal clothing image."
            >
              <View
                style={[
                  styles.checkboxBox,
                  nonPersonalImageConfirmed && styles.checkboxBoxChecked,
                ]}
              >
                {nonPersonalImageConfirmed ? (
                  <AppIcon
                    name="checkmark"
                    size={13}
                    color={VybeColors.white}
                  />
                ) : null}
              </View>
              <Text style={styles.checkboxLabel}>
                I confirm this is a non-personal clothing image.
              </Text>
            </Pressable>
            <Text style={styles.consentDisclosureText}>
              This means a flat-lay, mannequin, or garment product photo without
              an identifiable person or personal/sensitive information. This
              checkbox is a user attestation only—VYBE does not perform
              automated identity detection and cannot technically guarantee that
              no person appears in the photo.
            </Text>
          </View>

          {dualConsentReady ? (
            <View style={styles.photoReadyNotice}>
              <Text style={styles.photoReadyBadgeText}>
                Visual AI Ready (Consent Active)
              </Text>
            </View>
          ) : (
            <View style={styles.photoFallbackNotice}>
              <Text style={styles.photoFallbackBadgeText}>
                Metadata-Only Mode (Consent Unchecked)
              </Text>
            </View>
          )}
        </>
      ) : null}

      <Text style={styles.modalSectionLabel}>OCCASION</Text>
      <ChipSelector
        options={OCCASIONS}
        selected={styleCheckOccasion}
        onSelect={onOccasionChange}
        scrollable
      />

      {/* Progressive Optional Styling Notes */}
      {!notesExpanded && !styleCheckNotes.trim() ? (
        <Pressable
          onPress={() => setNotesExpanded(true)}
          style={styles.notesToggleRow}
          accessibilityRole="button"
          accessibilityLabel="Add optional styling notes"
        >
          <AppIcon name="add" size={15} color={VybeColors.champagneBronze} />
          <Text style={styles.notesToggleText}>
            Add Styling Notes (Optional)
          </Text>
        </Pressable>
      ) : (
        <VybeTextInput
          label="STYLING NOTES (OPTIONAL)"
          placeholder="Any context? (e.g. evening outdoor reception)"
          value={styleCheckNotes}
          onChangeText={onNotesChange}
          onClear={() => onNotesChange('')}
          accessibilityLabel="Styling notes"
          containerStyle={styles.notesWrap}
        />
      )}

      {styleCheckError ? (
        <ToastBanner
          variant="error"
          title="Style Check Unavailable"
          message={styleCheckError}
          style={styles.errorToast}
        />
      ) : null}

      <VybeButton
        label={
          dualConsentReady
            ? 'Analyze Outfit Photo with Visual AI'
            : styleCheckPhoto
              ? 'Run Metadata-Only Review'
              : 'Analyze Outfit Styling'
        }
        loadingLabel={
          dualConsentReady
            ? 'Uploading & Analyzing Photo…'
            : 'Analyzing Styling…'
        }
        icon="sparkles"
        variant="primary"
        loading={styleCheckLoading}
        disabled={styleCheckLoading}
        onPress={onRunStyleCheck}
        accessibilityLabel="Run Style Check analysis"
        style={styles.submitBtnGap}
      />

      {/* Editorial Analysis Report */}
      {styleEvaluation
        ? (() => {
            const isGenuineVisual =
              styleEvaluation.analysisSource === 'vision-review' &&
              styleEvaluation.visualAnalysisPerformed === true;
            const isFallbackReview =
              !isGenuineVisual &&
              (styleEvaluation.analysisSource === 'metadata-fallback-review' ||
                Boolean(styleEvaluation.photoSupplied) ||
                (styleEvaluation.visualAnalysisPerformed === false &&
                  styleEvaluation.analysisSource !== 'metadata-review'));

            const statusLabel = isGenuineVisual
              ? 'Visual Outfit Analysis'
              : isFallbackReview
                ? 'Metadata-Based Review — Visual AI Analysis Not Performed'
                : 'Metadata-Based Review';

            return (
              <View style={styles.evalBox}>
                <View style={styles.evalHeaderRow}>
                  <View
                    style={[
                      styles.evalSourceBadge,
                      isGenuineVisual
                        ? styles.evalSourceBadgeVisual
                        : isFallbackReview
                          ? styles.evalSourceBadgeWarn
                          : styles.evalSourceBadgeMeta,
                    ]}
                  >
                    <Text
                      style={[
                        styles.evalSourceBadgeText,
                        isGenuineVisual
                          ? styles.evalSourceBadgeVisualText
                          : isFallbackReview
                            ? styles.evalSourceBadgeWarnText
                            : styles.evalSourceBadgeMetaText,
                      ]}
                    >
                      {statusLabel}
                    </Text>
                  </View>
                </View>

                {isGenuineVisual && styleEvaluation.provider ? (
                  <Text style={styles.provenanceMetaText}>
                    SOURCE: {styleEvaluation.provider.toUpperCase()} (
                    {styleEvaluation.model || 'gemini-2.5-flash'}) ·{' '}
                    {styleCheckOutfit
                      ? `Image + ${styleCheckOutfit.items.length} wardrobe item(s)`
                      : 'Standalone image (no linked wardrobe garments)'}
                  </Text>
                ) : null}

                <View style={styles.scoreHeadlineRow}>
                  <Text style={styles.evalScoreLabel}>STYLING SCORE</Text>
                  <Text style={styles.evalScoreValue}>
                    {styleEvaluation.stylingScore}
                    <Text style={styles.evalScoreDenom}>/100</Text>
                  </Text>
                </View>

                {styleEvaluation.summary ? (
                  <Text style={styles.evalSummaryText}>
                    {styleEvaluation.summary}
                  </Text>
                ) : null}

                {styleEvaluation.metadataSourceNotice ? (
                  <Text style={styles.evalNotice}>
                    {styleEvaluation.metadataSourceNotice}
                  </Text>
                ) : null}

                <Text style={styles.evalNotice}>
                  {styleEvaluation.responsibleEvaluationNotice}
                </Text>

                {styleEvaluation.strengths &&
                styleEvaluation.strengths.length > 0 ? (
                  <View style={styles.evalListBlock}>
                    <Text style={styles.evalListTitle}>STRENGTHS</Text>
                    {styleEvaluation.strengths.map((item, idx) => (
                      <Text key={`str-${idx}`} style={styles.evalListItem}>
                        • {item}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {styleEvaluation.improvements &&
                styleEvaluation.improvements.length > 0 ? (
                  <View style={styles.evalListBlock}>
                    <Text style={styles.evalListTitle}>
                      SUGGESTED IMPROVEMENTS
                    </Text>
                    {styleEvaluation.improvements.map((item, idx) => (
                      <Text key={`imp-${idx}`} style={styles.evalListItem}>
                        • {item}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {styleEvaluation.feedbackAreas.map((area) => (
                  <View key={area.area} style={styles.evalArea}>
                    <Text style={styles.evalAreaTitle}>{area.area}</Text>
                    <Text style={styles.evalAreaText}>
                      {area.observation}
                    </Text>
                    <Text style={styles.evalSuggestion}>
                      Suggestion: {area.suggestion}
                    </Text>
                  </View>
                ))}

                {styleEvaluation.unobservableDetails &&
                styleEvaluation.unobservableDetails.length > 0 ? (
                  <View style={styles.limitationsBox}>
                    <Text style={styles.limitationsTitle}>
                      NOT VISIBLE / UNOBSERVABLE IN PHOTO
                    </Text>
                    {styleEvaluation.unobservableDetails.map((det, i) => (
                      <Text key={`unobs-${i}`} style={styles.limitationText}>
                        • {det}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {styleEvaluation.limitations &&
                styleEvaluation.limitations.length > 0 ? (
                  <View style={styles.limitationsBox}>
                    <Text style={styles.limitationsTitle}>LIMITATIONS</Text>
                    {styleEvaluation.limitations.map((lim, i) => (
                      <Text key={`lim-${i}`} style={styles.limitationText}>
                        • {lim}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })()
        : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  modeContextPill: {
    backgroundColor: VybeColors.sageMist,
    borderRadius: VybeRadii.sm,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
    marginBottom: VybeSpacing.sm,
  },
  modeContextPillText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.atelierOlive,
  },
  modalSectionLabel: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  photoPickerRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
  },
  photoSelectedPill: {
    alignSelf: 'flex-start',
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 4,
  },
  photoSelectedPillText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 9.5,
    letterSpacing: 0.8,
    color: VybeColors.champagneSoft,
  },
  previewFrame: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: VybeRadii.md,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    padding: VybeSpacing.xs,
    marginTop: VybeSpacing.xs,
    position: 'relative',
  },
  previewImg: {
    width: '100%',
    height: '100%',
  },
  consentCard: {
    marginTop: VybeSpacing.md,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
  },
  consentEyebrow: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.champagneBronze,
    marginBottom: 2,
  },
  consentCardTitle: {
    ...VybeTypeScale.cardTitle,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.sm,
  },
  checkboxRow: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: VybeSpacing.xs + 2,
  },
  secondCheckboxRow: {
    marginTop: VybeSpacing.sm,
    paddingTop: VybeSpacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: VybeRadii.xs,
    borderWidth: 1.5,
    borderColor: VybeColors.obsidian,
    backgroundColor: VybeColors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxBoxChecked: {
    backgroundColor: VybeColors.atelierOlive,
    borderColor: VybeColors.atelierOlive,
  },
  checkboxLabel: {
    flex: 1,
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    lineHeight: 19,
    color: VybeColors.ink,
  },
  consentDisclosureText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    lineHeight: 18,
    color: VybeColors.slateInk,
    marginTop: 4,
    paddingLeft: 32,
  },
  photoReadyNotice: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.successBg,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    padding: VybeSpacing.sm + 2,
  },
  photoReadyBadgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.success,
  },
  photoFallbackNotice: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.warningBg,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.warningBorder,
    padding: VybeSpacing.sm + 2,
  },
  photoFallbackBadgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.warning,
  },
  notesToggleRow: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: VybeSpacing.sm,
  },
  notesToggleText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.champagneBronze,
  },
  notesWrap: {
    marginTop: VybeSpacing.md,
  },
  errorToast: {
    marginTop: VybeSpacing.sm,
  },
  submitBtnGap: {
    marginTop: VybeSpacing.md,
  },
  evalBox: {
    marginTop: VybeSpacing.lg,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    padding: VybeSpacing.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  evalHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: VybeSpacing.xs,
  },
  evalSourceBadge: {
    alignSelf: 'flex-start',
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
  },
  evalSourceBadgeVisual: {
    backgroundColor: VybeColors.successBg,
  },
  evalSourceBadgeWarn: {
    backgroundColor: VybeColors.warningBg,
  },
  evalSourceBadgeMeta: {
    backgroundColor: VybeColors.sageMist,
  },
  evalSourceBadgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 11.5,
  },
  evalSourceBadgeVisualText: {
    color: VybeColors.success,
  },
  evalSourceBadgeWarnText: {
    color: VybeColors.warning,
  },
  evalSourceBadgeMetaText: {
    color: VybeColors.atelierOlive,
  },
  provenanceMetaText: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 10,
    lineHeight: 15,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.xs,
  },
  scoreHeadlineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingVertical: VybeSpacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
    marginBottom: VybeSpacing.xs,
  },
  evalScoreLabel: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.atelierOlive,
  },
  evalScoreValue: {
    fontFamily: VybeFonts.serifBold,
    fontSize: 30,
    lineHeight: 34,
    color: VybeColors.ink,
  },
  evalScoreDenom: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    color: VybeColors.mutedStone,
  },
  evalSummaryText: {
    ...VybeTypeScale.bodyMedium,
    lineHeight: 20,
    color: VybeColors.ink,
    marginTop: 4,
    marginBottom: VybeSpacing.xs,
  },
  evalNotice: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.xs,
  },
  evalListBlock: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  evalListTitle: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.atelierOlive,
    marginBottom: 4,
  },
  evalListItem: {
    ...VybeTypeScale.bodySmall,
    fontSize: 12.5,
    lineHeight: 19,
    color: VybeColors.slateInk,
    marginTop: 2,
  },
  evalArea: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.sm,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  evalAreaTitle: {
    ...VybeTypeScale.cardTitle,
    fontSize: 13.5,
    color: VybeColors.ink,
  },
  evalAreaText: {
    ...VybeTypeScale.bodySmall,
    fontSize: 12.5,
    lineHeight: 18,
    color: VybeColors.slateInk,
    marginTop: 3,
  },
  evalSuggestion: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.atelierOlive,
    marginTop: 4,
  },
  limitationsBox: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.linen,
    borderRadius: VybeRadii.sm,
    padding: VybeSpacing.sm,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
  },
  limitationsTitle: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    color: VybeColors.slateInk,
    marginBottom: 3,
  },
  limitationText: {
    ...VybeTypeScale.caption,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: 2,
  },
});

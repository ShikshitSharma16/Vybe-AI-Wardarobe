import { Image } from 'expo-image';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  OCCASIONS,
  VybeColors,
  VybeFonts,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { OutfitRecommendation, StyleCheckEvaluation } from '@/types/vybe';
import { AppIcon } from './AppIcon';
import { BottomSheetModal } from './BottomSheetModal';
import { ChipSelector } from './ChipSelector';
import { ToastBanner } from './ToastBanner';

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
      {/* Mode / Context Indicator */}
      <View style={styles.modeContextPill}>
        <Text style={styles.modeContextPillText}>
          {styleCheckOutfit
            ? `Linked Outfit: ${styleCheckOutfit.title} (${styleCheckOutfit.items.length} wardrobe items)`
            : 'Standalone Outfit Photo (No linked wardrobe garments)'}
        </Text>
      </View>

      <Text style={styles.modalSub}>
        {styleCheckOutfit
          ? 'Evaluate color harmony, occasion suitability, and outfit balance using saved wardrobe tags—or attach a non-personal garment photo for visual AI feedback.'
          : 'Upload a non-personal flat-lay, mannequin, or garment photo to evaluate color coordination, layering, visible balance, and occasion fit without linking wardrobe items.'}
      </Text>

      <Text style={styles.modalSectionLabel}>OCCASION</Text>
      <ChipSelector
        options={OCCASIONS}
        selected={styleCheckOccasion}
        onSelect={onOccasionChange}
        scrollable
      />

      {/* Photo Selection Studio Frame */}
      <Text style={styles.modalSectionLabel}>GARMENT OR LOOK PHOTOGRAPH</Text>
      <View style={styles.photoPickerRow}>
        <Pressable
          style={({ pressed }) => [
            styles.photoAttachBtn,
            styleCheckLoading && styles.disabled,
            pressed && !styleCheckLoading && styles.pressed,
          ]}
          disabled={styleCheckLoading}
          onPress={onPickPhoto}
          accessibilityRole="button"
          accessibilityLabel={
            styleCheckPhoto ? 'Change outfit photo' : 'Choose outfit photo'
          }
        >
          <AppIcon
            name="photo_library"
            size={16}
            color={VybeColors.atelierOlive}
          />
          <Text style={styles.photoAttachText}>
            {styleCheckPhoto
              ? 'Change Outfit Photo'
              : styleCheckOutfit
                ? 'Attach Photo (Optional)'
                : 'Select Outfit Photo'}
          </Text>
        </Pressable>

        {styleCheckPhoto ? (
          <Pressable
            style={({ pressed }) => [
              styles.photoRemoveBtn,
              pressed && styles.pressed,
            ]}
            disabled={styleCheckLoading}
            onPress={onClearPhoto}
            accessibilityRole="button"
            accessibilityLabel="Remove attached photo"
          >
            <Text style={styles.photoRemoveText}>Remove</Text>
          </Pressable>
        ) : null}
      </View>

      {styleCheckPhoto ? (
        <>
          <View style={styles.photoSelectedPill}>
            <Text style={styles.photoSelectedPillText}>
              IMAGE SELECTED · MAX 5 MB (JPEG / PNG / WEBP)
            </Text>
          </View>
          <View style={styles.previewFrame}>
            <Image
              source={{ uri: styleCheckPhoto }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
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
                Visual AI Ready (Both Confirmations Checked)
              </Text>
              <Text style={styles.photoReadySubText}>
                Submitting will transmit this photo transiently to Gemini 2.5
                Flash for clothing-only analysis. Confirmations reset
                automatically after submission.
              </Text>
            </View>
          ) : (
            <View style={styles.photoFallbackNotice}>
              <Text style={styles.photoFallbackBadgeText}>
                Consent Not Complete — Metadata-Only Review Active
              </Text>
              <Text style={styles.photoFallbackSubText}>
                VYBE will NOT send your photo to Gemini unless both boxes above
                are checked. Submitting now runs metadata-only Style Check{' '}
                {styleCheckOutfit
                  ? 'using your linked wardrobe items.'
                  : '(baseline occasion rules only, since no wardrobe items are linked).'}
              </Text>
            </View>
          )}
        </>
      ) : null}

      <Text style={styles.modalSectionLabel}>STYLING NOTES (OPTIONAL)</Text>
      <TextInput
        style={styles.notesField}
        placeholder="Any context? (e.g. evening outdoor reception)"
        placeholderTextColor={VybeColors.mutedStone}
        value={styleCheckNotes}
        onChangeText={onNotesChange}
        accessibilityLabel="Styling notes"
      />

      {styleCheckError ? (
        <ToastBanner
          variant="error"
          title="Style Check Unavailable"
          message={styleCheckError}
          style={styles.errorToast}
        />
      ) : null}

      <Pressable
        style={({ pressed }) => [
          styles.submitBtn,
          styleCheckLoading && styles.disabled,
          pressed && !styleCheckLoading && styles.pressed,
        ]}
        onPress={onRunStyleCheck}
        disabled={styleCheckLoading}
        accessibilityRole="button"
        accessibilityLabel="Run Style Check analysis"
      >
        {styleCheckLoading ? (
          <View style={styles.loadingBtnRow}>
            <ActivityIndicator color={VybeColors.white} size="small" />
            <Text style={styles.submitBtnText}>
              {dualConsentReady
                ? 'Uploading & Analyzing Photo…'
                : 'Analyzing Styling…'}
            </Text>
          </View>
        ) : (
          <View style={styles.loadingBtnRow}>
            <AppIcon
              name="sparkles"
              size={16}
              color={VybeColors.champagneSoft}
            />
            <Text style={styles.submitBtnText}>
              {dualConsentReady
                ? 'Analyze Outfit Photo with Visual AI'
                : styleCheckPhoto
                  ? 'Run Metadata-Only Review'
                  : 'Analyze Outfit Styling'}
            </Text>
          </View>
        )}
      </Pressable>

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
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.62,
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
  modalSub: {
    ...VybeTypeScale.bodySmall,
    lineHeight: 19,
    color: VybeColors.slateInk,
    marginBottom: VybeSpacing.sm,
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
  photoAttachBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: VybeSpacing.xs,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.sageMist,
    borderWidth: 1,
    borderColor: VybeColors.sageBorder,
    paddingHorizontal: VybeSpacing.md,
  },
  photoAttachText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 13,
    color: VybeColors.atelierOlive,
  },
  photoRemoveBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.errorBg,
    paddingHorizontal: VybeSpacing.md,
  },
  photoRemoveText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.error,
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
    marginTop: VybeSpacing.xs,
    position: 'relative',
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
    marginTop: 6,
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
  photoReadySubText: {
    ...VybeTypeScale.caption,
    fontSize: 11.5,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: 3,
  },
  photoFallbackNotice: {
    marginTop: VybeSpacing.sm,
    backgroundColor: VybeColors.warningBg,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: '#EAD0A6',
    padding: VybeSpacing.sm + 2,
  },
  photoFallbackBadgeText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    color: VybeColors.warning,
  },
  photoFallbackSubText: {
    ...VybeTypeScale.caption,
    fontSize: 11.5,
    lineHeight: 17,
    color: VybeColors.slateInk,
    marginTop: 3,
  },
  notesField: {
    minHeight: 46,
    backgroundColor: VybeColors.canvas,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.xs + 3,
    ...VybeTypeScale.body,
    color: VybeColors.ink,
    marginBottom: VybeSpacing.md,
  },
  errorToast: {
    marginBottom: VybeSpacing.md,
  },
  submitBtn: {
    minHeight: 50,
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: VybeSpacing.lg,
  },
  loadingBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
  },
  submitBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13.5,
    color: VybeColors.white,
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


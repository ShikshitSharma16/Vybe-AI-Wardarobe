import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  VybeColors,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import {
  AssistantResponse,
  OutfitRecommendation,
  StylingConversationState,
} from '@/types/vybe';
import { formatConciseStylistMessage } from '@/utils/assistantPresentation';
import {
  formatGarmentDisplayName,
  resolveGarmentCatalogueDisplay,
} from '@/utils/cataloguePresentation';
import {
  getAlternativeMissingItemLookupKey,
  getAlternativeOutfitKey,
  resolveOutfitShoppingPresentation,
} from '@/utils/shopping';
import { AppIcon } from './AppIcon';
import { ChipSelector } from './ChipSelector';
import { EmptyStateCard } from './EmptyStateCard';
import {
  OutfitRecommendationCard,
  OutfitWearFeedbackPayload,
} from './OutfitRecommendationCard';
import { SectionCard } from './SectionCard';
import { ShoppingMissingItemRow } from './ShoppingMissingItemRow';
import { VybeButton } from './VybeButton';

type OutfitsAssistantThreadProps = {
  activeConversation: StylingConversationState | null;
  assistantResult: AssistantResponse | null;
  assistantLoading: boolean;
  assistantError: string | null;
  selectedAlternativeIndex: number | null;
  busyKey: string | null;
  onSelectClarification: (occasion: string) => void;
  onSelectAlternative: (index: number | null) => void;
  onSaveOutfit: (outfit: OutfitRecommendation, key: string) => void;
  onWearOutfit: (
    outfit: OutfitRecommendation,
    key: string,
    feedback?: OutfitWearFeedbackPayload
  ) => void;
  onFeedbackOutfit: (
    outfit: OutfitRecommendation,
    action: 'accepted' | 'rejected',
    key: string
  ) => void;
  onRateOutfit: (
    outfit: OutfitRecommendation,
    payload: { rating: number; reasons: string[] },
    key: string
  ) => Promise<string>;
  onStyleCheck: (outfit: OutfitRecommendation) => void;
  onTryOn?: (outfit: OutfitRecommendation) => void;
};

/**
 * Renders the AI Stylist conversational timeline cleanly in the parent flow
 * without restrictive maxHeight nested vertical scrolling, preventing bubble
 * clipping on long weather/wardrobe replies, plus inspected & alternative outfits.
 */
export function OutfitsAssistantThread({
  activeConversation,
  assistantResult,
  assistantLoading,
  assistantError,
  selectedAlternativeIndex,
  busyKey,
  onSelectClarification,
  onSelectAlternative,
  onSaveOutfit,
  onWearOutfit,
  onFeedbackOutfit,
  onRateOutfit,
  onStyleCheck,
  onTryOn,
}: OutfitsAssistantThreadProps) {
  const [failedThumbKeys, setFailedThumbKeys] = useState<
    Record<string, boolean>
  >({});
  const [expandedMsgKeys, setExpandedMsgKeys] = useState<
    Record<string, boolean>
  >({});

  const messages = activeConversation?.messages || [];
  const alternativesList = assistantResult?.alternatives || [];
  const viewingAlternative =
    selectedAlternativeIndex !== null && alternativesList[selectedAlternativeIndex]
      ? alternativesList[selectedAlternativeIndex]
      : null;
  const inspectedOutfit =
    viewingAlternative || assistantResult?.recommendedOutfit || null;
  const inspectKey = viewingAlternative
    ? `assistant-alt-${selectedAlternativeIndex}`
    : 'assistant-primary';

  return (
    <>
      {messages.length > 0 ? (
        <SectionCard
          variant="elevated"
          padding={VybeSpacing.md}
          style={styles.threadCard}
        >
          <View style={styles.threadHeader}>
            <Text style={styles.threadHeaderEyebrow}>STYLING DIALOGUE</Text>
            <Text style={styles.threadCountMeta}>
              {messages.length} {messages.length === 1 ? 'MESSAGE' : 'MESSAGES'}
            </Text>
          </View>

          <View style={styles.threadContainer}>
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const msgKey = `${msg.role}-${idx}`;
              const prevUserPrompt =
                idx > 0 && messages[idx - 1]?.role === 'user'
                  ? messages[idx - 1].text
                  : null;
              const isLatestAssistant =
                !isUser && idx === messages.length - 1;
              const presentation = !isUser
                ? formatConciseStylistMessage(msg.text, {
                    userPrompt: prevUserPrompt,
                    hasVisualOutfit: Boolean(
                      isLatestAssistant && assistantResult?.recommendedOutfit
                    ),
                  })
                : { text: msg.text, fullText: msg.text, wasCondensed: false };
              const showFull = Boolean(expandedMsgKeys[msgKey]);

              return (
                <Animated.View
                  key={msgKey}
                  entering={FadeIn.duration(180).reduceMotion(
                    ReduceMotion.System
                  )}
                  style={
                    isUser ? styles.userMsgBubble : styles.assistantMsgBubble
                  }
                >
                  <Text
                    style={isUser ? styles.userMsgTag : styles.assistantMsgTag}
                  >
                    {isUser
                      ? 'YOU'
                      : typeof msg.occasion === 'string' &&
                          msg.occasion.trim().length > 0
                        ? `VYBE · ${msg.occasion.trim().toUpperCase()}${
                            typeof msg.season === 'string' &&
                            msg.season.trim().length > 0
                              ? ` · ${msg.season.trim().toUpperCase()}`
                              : ''
                          }`
                        : 'VYBE STYLIST'}
                  </Text>
                  <Text
                    style={
                      isUser ? styles.userMsgText : styles.assistantMsgText
                    }
                  >
                    {showFull ? presentation.fullText : presentation.text}
                  </Text>
                  {presentation.wasCondensed ? (
                    <Pressable
                      onPress={() =>
                        setExpandedMsgKeys((prev) => ({
                          ...prev,
                          [msgKey]: !prev[msgKey],
                        }))
                      }
                      hitSlop={8}
                      style={styles.moreToggleBtn}
                      accessibilityRole="button"
                      accessibilityLabel={
                        showFull
                          ? 'Show concise reply'
                          : 'Read full stylist note'
                      }
                    >
                      <Text style={styles.moreToggleText}>
                        {showFull ? 'Compact' : 'Full note'}
                      </Text>
                    </Pressable>
                  ) : null}
                </Animated.View>
              );
            })}
          </View>

          {assistantResult?.clarificationRequired &&
          assistantResult.clarificationOptions &&
          assistantResult.clarificationOptions.length > 0 ? (
            <View style={styles.clarifyBox}>
              <Text style={styles.clarifyEyebrow}>SELECT EVENT CONTEXT</Text>
              <ChipSelector
                options={assistantResult.clarificationOptions}
                selected=""
                onSelect={onSelectClarification}
                scrollable
              />
            </View>
          ) : null}
        </SectionCard>
      ) : null}

      {inspectedOutfit ? (
        <View style={styles.inspectedWrap}>
          {viewingAlternative && selectedAlternativeIndex !== null ? (
            <View style={styles.altInspectBanner}>
              <Text style={styles.altInspectBannerText}>
                Viewing Alternative Option {selectedAlternativeIndex + 1}
              </Text>
              <VybeButton
                label="Back to Top Pick"
                variant="secondary"
                size="compact"
                onPress={() => onSelectAlternative(null)}
                accessibilityLabel="Back to Top Pick"
              />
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
            onSave={() => onSaveOutfit(inspectedOutfit, inspectKey)}
            onWear={(wearFeedback) =>
              onWearOutfit(inspectedOutfit, inspectKey, wearFeedback)
            }
            onFeedback={(action) =>
              onFeedbackOutfit(inspectedOutfit, action, inspectKey)
            }
            onRateSubmit={(payload) =>
              onRateOutfit(inspectedOutfit, payload, inspectKey)
            }
            onStyleCheck={() => onStyleCheck(inspectedOutfit)}
            onTryOn={onTryOn ? () => onTryOn(inspectedOutfit) : undefined}
          />

          {alternativesList.length > 0 &&
          !assistantResult?.clarificationRequired ? (
            <View style={styles.alternativesSection}>
              <Text style={styles.alternativesEyebrow}>
                ALTERNATIVE OPTIONS ({alternativesList.length})
              </Text>

              {alternativesList.map((alt, altIdx) => {
                const isSelected = selectedAlternativeIndex === altIdx;
                const safeAltScore = Number.isFinite(alt.score)
                  ? Math.max(0, Math.min(100, Math.round(alt.score)))
                  : 0;
                const altMissing =
                  resolveOutfitShoppingPresentation(alt).displayMissingItems;
                const toggleInspect = () =>
                  onSelectAlternative(isSelected ? null : altIdx);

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
                        <Text style={styles.altOptionTitle} numberOfLines={1}>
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
                        const uri = resolveGarmentCatalogueDisplay(
                          slotItem.garment,
                          false
                        ).displayUri;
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
                                  style={styles.altThumbImg}
                                  contentFit="contain"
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
                            <Text style={styles.altThumbName} numberOfLines={1}>
                              {formatGarmentDisplayName(slotItem.garment)}
                            </Text>
                          </View>
                        );
                      })}
                    </ScrollView>

                    {altMissing.length > 0 ? (
                      <View style={styles.altMissingSection}>
                        <Text style={styles.altMissingEyebrow}>
                          MISSING
                        </Text>
                        {altMissing.map((missing, missingIdx) => (
                          <ShoppingMissingItemRow
                            key={getAlternativeMissingItemLookupKey({
                              outfit: alt,
                              alternativeIndex: altIdx,
                              sessionKey: activeConversation?._id || 'session',
                              slot: missing.slot,
                              label: missing.label,
                              occasion: alt.occasion,
                              itemIndex: missingIdx,
                            })}
                            missing={missing}
                            occasion={alt.occasion}
                            outfitKey={getAlternativeOutfitKey(
                              alt,
                              altIdx,
                              activeConversation?._id || 'session'
                            )}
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
                          ? `${altMissing.length} missing`
                          : 'Complete'}
                      </Text>
                      <Text style={styles.altSelectLabel}>
                        {isSelected ? 'Selected' : 'View →'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : !assistantLoading &&
        !assistantError &&
        assistantResult &&
        !assistantResult.clarificationRequired ? (
        <View style={styles.emptyAssistantWrap}>
          <EmptyStateCard
            icon="hanger"
            title="Not enough items yet"
            description="Add 1 top & 1 bottom (or traditional piece)."
            actionLabel="Add Clothing"
            onAction={() => router.push('/(tabs)/add')}
          />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  threadCard: {
    marginBottom: VybeSpacing.md,
  },
  threadHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: VybeSpacing.sm,
    paddingBottom: VybeSpacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: VybeColors.hairline,
  },
  threadHeaderEyebrow: {
    ...VybeTypeScale.eyebrow,
    color: VybeColors.champagneBronze,
  },
  threadCountMeta: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 9.5,
    color: VybeColors.mutedStone,
  },
  threadContainer: {
    gap: VybeSpacing.sm,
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
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.lg,
    borderBottomLeftRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: VybeSpacing.sm + 2,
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
  moreToggleBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.linen,
  },
  moreToggleText: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 10,
    color: VybeColors.champagneBronze,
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
  alternativesSection: {
    marginTop: VybeSpacing.xxs,
    marginBottom: VybeSpacing.md,
  },
  alternativesEyebrow: {
    ...VybeTypeScale.eyebrow,
    letterSpacing: 1.3,
    color: VybeColors.atelierOlive,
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
    minHeight: VybeLayout.touchTargetMin,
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
    width: 72,
  },
  altThumbFrame: {
    width: 72,
    aspectRatio: 3 / 4,
    borderRadius: VybeRadii.sm,
    overflow: 'hidden',
    backgroundColor: VybeColors.linen,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    padding: 4,
    position: 'relative',
  },
  altThumbImg: {
    width: '100%',
    height: '100%',
  },
  altThumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  altThumbName: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 11,
    color: VybeColors.ink,
    marginTop: 4,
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
  altFooterRow: {
    minHeight: VybeLayout.touchTargetMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: VybeSpacing.xs,
    paddingTop: VybeSpacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: VybeColors.hairline,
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
});

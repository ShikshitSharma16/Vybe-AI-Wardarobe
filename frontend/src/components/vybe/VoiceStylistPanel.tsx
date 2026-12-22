import { useEffect } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import {
  VybeAlpha,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import { VoiceCaptureState, VoiceSessionState } from '@/utils/voiceAssistant';
import { AppIcon } from './AppIcon';

type VoiceStylistPanelProps = {
  voiceChatActive: boolean;
  voiceState: VoiceCaptureState;
  voiceSessionState: VoiceSessionState;
  isSpeakingReply: boolean;
  assistantLoading: boolean;
  recordingDurationLabel: string;
  voiceError: string | null;
  startLabel: string;
  stopLabel: string;
  interruptLabel: string;
  onToggleVoiceChat: () => void;
  onInterrupt: () => void;
  onStopOneOffSpeech: () => void;
  onDismissError: () => void;
};

function CadenceBar({
  index,
  active,
  speaking,
}: {
  index: number;
  active: boolean;
  speaking: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const baseHeights = [8, 14, 22, 26, 20, 14, 9];
  const targetHeight = baseHeights[index % baseHeights.length];
  const heightVal = useSharedValue(6);

  useEffect(() => {
    if (!active || reducedMotion) {
      heightVal.value = withTiming(active ? targetHeight : 6, {
        duration: VybeMotion.fast,
      });
      return;
    }
    heightVal.value = withRepeat(
      withTiming(targetHeight + (index % 2 === 0 ? 6 : -3), {
        duration: 340 + (index % 3) * 110,
        easing: Easing.inOut(Easing.ease),
      }),
      -1,
      true
    );
    return () => {
      cancelAnimation(heightVal);
    };
  }, [active, heightVal, index, reducedMotion, targetHeight]);

  const barStyle = useAnimatedStyle(() => ({
    height: heightVal.value,
  }));

  return (
    <Animated.View
      style={[
        styles.waveBar,
        {
          backgroundColor: speaking
            ? VybeColors.champagne
            : active
              ? VybeColors.softGold
              : VybeAlpha.whiteLine22,
        },
        barStyle,
      ]}
    />
  );
}

/**
 * Selective Dark Obsidian AI experience for hands-free conversational voice styling.
 * Preserves light-first atelier harmony while creating high-contrast studio focus.
 */
export function VoiceStylistPanel({
  voiceChatActive,
  voiceState,
  voiceSessionState,
  isSpeakingReply,
  assistantLoading,
  recordingDurationLabel,
  voiceError,
  startLabel,
  stopLabel,
  interruptLabel,
  onToggleVoiceChat,
  onInterrupt,
  onStopOneOffSpeech,
  onDismissError,
}: VoiceStylistPanelProps) {
  const isListening = voiceChatActive && voiceSessionState === 'listening';
  const isProcessing =
    voiceSessionState === 'processing' || voiceState === 'transcribing';
  const isSpeaking =
    (voiceChatActive && voiceSessionState === 'speaking') || isSpeakingReply;
  const startDisabled =
    assistantLoading ||
    voiceState === 'transcribing' ||
    voiceState === 'recording';

  const statusText = voiceChatActive
    ? isListening
      ? `LISTENING · ${recordingDurationLabel}`
      : isProcessing
        ? 'TRANSCRIBING & STYLING...'
        : isSpeaking
          ? 'SPEAKING REPLY...'
          : 'VOICE SESSION ACTIVE'
    : voiceSessionState === 'stopped'
      ? 'Voice chat stopped'
      : isProcessing
        ? 'Processing speech...'
        : 'Voice chat';

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <View style={styles.statusLeft}>
          <View
            style={[
              styles.statusDot,
              isListening && styles.statusDotListening,
              isSpeaking && styles.statusDotSpeaking,
              isProcessing && styles.statusDotProcessing,
            ]}
          />
          <Text style={styles.statusEyebrow}>{statusText}</Text>
        </View>

        <View style={styles.waveRow} accessibilityElementsHidden>
          {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
            <CadenceBar
              key={idx}
              index={idx}
              active={isListening || isSpeaking}
              speaking={isSpeaking}
            />
          ))}
        </View>
      </View>

      <View style={styles.controlsRow}>
        {voiceChatActive ? (
          <>
            <Pressable
              style={({ pressed }) => [
                styles.stopBtn,
                pressed && styles.pressed,
              ]}
              onPress={onToggleVoiceChat}
              accessibilityRole="button"
              accessibilityLabel={stopLabel}
            >
              <AppIcon
                name="stop.circle"
                size={16}
                active
                color={VybeColors.champagne}
              />
              <Text style={styles.stopBtnText}>{stopLabel}</Text>
            </Pressable>

            {isSpeaking ? (
              <Pressable
                style={({ pressed }) => [
                  styles.interruptBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onInterrupt}
                accessibilityRole="button"
                accessibilityLabel={interruptLabel}
              >
                <AppIcon
                  name="mic"
                  size={15}
                  active
                  color={VybeColors.obsidian}
                />
                <Text style={styles.interruptBtnText}>{interruptLabel}</Text>
              </Pressable>
            ) : (
              <View style={styles.vadStatusChip}>
                {isProcessing ? (
                  <ActivityIndicator size="small" color={VybeColors.softGold} />
                ) : (
                  <AppIcon
                    name="mic"
                    size={14}
                    active
                    color={VybeColors.softGold}
                  />
                )}
                <Text style={styles.vadStatusText}>
                  {isProcessing ? 'Thinking' : 'Auto-turn'}
                </Text>
              </View>
            )}
          </>
        ) : (
          <>
            <Pressable
              style={({ pressed }) => [
                styles.startBtn,
                startDisabled && styles.disabled,
                pressed && !startDisabled && styles.pressed,
              ]}
              onPress={onToggleVoiceChat}
              disabled={startDisabled}
              accessibilityRole="button"
              accessibilityLabel={startLabel}
            >
              <AppIcon
                name="mic"
                size={16}
                active
                color={VybeColors.obsidian}
              />
              <Text style={styles.startBtnText}>{startLabel}</Text>
            </Pressable>

            {isSpeakingReply ? (
              <Pressable
                style={({ pressed }) => [
                  styles.stopBtn,
                  pressed && styles.pressed,
                ]}
                onPress={onStopOneOffSpeech}
                accessibilityRole="button"
                accessibilityLabel="Stop spoken stylist reply"
              >
                <AppIcon
                  name="speaker"
                  size={14}
                  active
                  color={VybeColors.champagne}
                />
                <Text style={styles.stopBtnText}>Stop Audio</Text>
              </Pressable>
            ) : (
              <Text style={styles.idleHint}>Tap once · Auto-listens</Text>
            )}
          </>
        )}
      </View>

      {voiceError ? (
        <View style={styles.errorBanner}>
          <AppIcon name="warning" size={15} color={VybeColors.champagne} active />
          <Text style={styles.errorText}>{voiceError}</Text>
          <Pressable
            onPress={onDismissError}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Dismiss voice error"
          >
            <Text style={styles.dismissText}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: VybeColors.obsidian,
    borderRadius: VybeRadii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeAlpha.whiteLine14,
    padding: VybeSpacing.md,
    marginBottom: VybeSpacing.sm,
    gap: VybeSpacing.sm,
    ...VybeElevation.elevatedHero,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  disabled: {
    opacity: 0.55,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.sm,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.mutedSage,
  },
  statusDotListening: {
    backgroundColor: VybeColors.softGold,
  },
  statusDotSpeaking: {
    backgroundColor: VybeColors.champagne,
  },
  statusDotProcessing: {
    backgroundColor: VybeColors.warningBg,
  },
  statusEyebrow: {
    fontFamily: VybeFonts.monoMedium,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.3,
    color: VybeColors.champagne,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 28,
  },
  waveBar: {
    width: 3,
    borderRadius: VybeRadii.pill,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: VybeSpacing.xs,
  },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.softGold,
  },
  startBtnText: {
    ...VybeTypeScale.button,
    fontSize: 13,
    lineHeight: 17,
    color: VybeColors.obsidian,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.carbonVeil,
    borderWidth: 1,
    borderColor: VybeAlpha.champagneBorder30,
  },
  stopBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: VybeColors.champagne,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  interruptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: VybeLayout.touchTargetMin,
    paddingHorizontal: VybeSpacing.md,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.champagne,
  },
  interruptBtnText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12.5,
    lineHeight: 17,
    color: VybeColors.obsidian,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  vadStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeAlpha.whiteTint08,
    borderWidth: 1,
    borderColor: VybeAlpha.whiteLine14,
  },
  vadStatusText: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    color: VybeColors.champagne,
  },
  idleHint: {
    fontFamily: VybeFonts.monoRegular,
    fontSize: 12,
    color: VybeColors.mutedSage,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: VybeSpacing.xs,
    backgroundColor: VybeAlpha.errorTint28,
    borderRadius: VybeRadii.md,
    borderWidth: 1,
    borderColor: VybeAlpha.errorBorder35,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: VybeSpacing.xs,
  },
  errorText: {
    ...VybeTypeScale.caption,
    color: VybeColors.champagneSoft,
    flex: 1,
  },
  dismissText: {
    fontFamily: VybeFonts.sansSemiBold,
    fontSize: 12,
    color: VybeColors.softGold,
  },
});

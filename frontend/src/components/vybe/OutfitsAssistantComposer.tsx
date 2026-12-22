import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  VybeColors,
  VybeFonts,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
} from '@/constants/vybe';
import { getMaterialRipple } from '@/utils/androidMaterial';
import {
  VoiceCaptureState,
  VoiceSessionState,
  formatRecordingDuration,
} from '@/utils/voiceAssistant';
import { AppIcon } from './AppIcon';
import { VybeTextInput } from './VybeTextInput';

export const STYLIST_STARTER_PROMPTS = [
  'Formal evening outfit',
  'Smart casual for 13°C',
  'Style my black trousers',
  'Cold weather outfit',
];

const FOLLOWUP_QUICK_CHIPS = [
  'More formal',
  'Weather layers?',
  'Avoid black',
  'Another option',
  'Missing for winter?',
];

type OutfitsAssistantComposerProps = {
  hasActiveConversation: boolean;
  assistantPrompt: string;
  assistantLoading: boolean;
  voiceChatActive: boolean;
  voiceState: VoiceCaptureState;
  voiceSessionState: VoiceSessionState;
  isSpeakingReply: boolean;
  recordingDurationMillis: number;
  voiceError: string | null;
  onChangePrompt: (text: string) => void;
  onSubmitPrompt: (customPrompt?: string) => void;
  onToggleVoiceChat: () => void;
  onInterruptVoice: () => void;
  onStopOneOffSpeech: () => void;
  onDismissVoiceError: () => void;
};

/**
 * Sleek ChatGPT-style bottom pill composer with expanding text input,
 * inline Voice Mode microphone icon, circular Up-Arrow Send button,
 * and pinned horizontal single-line follow-up chips.
 */
export function OutfitsAssistantComposer({
  hasActiveConversation,
  assistantPrompt,
  assistantLoading,
  voiceChatActive,
  voiceState,
  voiceSessionState,
  isSpeakingReply,
  recordingDurationMillis,
  voiceError,
  onChangePrompt,
  onSubmitPrompt,
  onToggleVoiceChat,
  onInterruptVoice,
  onStopOneOffSpeech,
  onDismissVoiceError,
}: OutfitsAssistantComposerProps) {
  const composerLocked =
    assistantLoading ||
    voiceState === 'recording' ||
    voiceState === 'transcribing';

  const canSend = !composerLocked && assistantPrompt.trim().length > 0;
  const isListening =
    voiceChatActive || voiceState === 'recording' || voiceState === 'transcribing';

  const voiceStatusText = voiceError
    ? voiceError
    : voiceState === 'transcribing'
      ? 'Transcribing…'
      : voiceState === 'recording'
        ? `Listening · ${formatRecordingDuration(recordingDurationMillis)}`
        : voiceSessionState === 'speaking' || isSpeakingReply
          ? 'Speaking · Tap to interrupt'
          : voiceChatActive
            ? 'Voice on · Listening'
            : null;

  return (
    <View style={styles.root}>
      {/* Compact inline voice status strip (only visible while voice is active or errored) */}
      {voiceStatusText ? (
        <View style={styles.voiceStatusRow}>
          <Pressable
            onPress={() => {
              if (voiceError) onDismissVoiceError();
              else if (isSpeakingReply || voiceSessionState === 'speaking') {
                onInterruptVoice();
              } else {
                onStopOneOffSpeech();
              }
            }}
            style={styles.voiceStatusPill}
            accessibilityRole="button"
            accessibilityLabel={voiceStatusText}
          >
            <View
              style={[
                styles.statusDot,
                voiceError ? styles.statusDotError : styles.statusDotActive,
              ]}
            />
            <Text style={styles.voiceStatusText} numberOfLines={1}>
              {voiceStatusText}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* Pinned single-line horizontal follow-up chips during active conversation */}
      {hasActiveConversation ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.followupRow}
        >
          {FOLLOWUP_QUICK_CHIPS.map((preset) => (
            <Pressable
              key={preset}
              hitSlop={6}
              android_ripple={getMaterialRipple('light')}
              style={({ pressed }) => [
                styles.presetPill,
                pressed && styles.pressed,
              ]}
              onPress={() => onSubmitPrompt(preset)}
              accessibilityRole="button"
              accessibilityLabel={preset}
            >
              <Text style={styles.presetText} numberOfLines={1}>
                {preset}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {/* Sleek Pill-Shaped Input Bar with inline Mic + Send Up-Arrow */}
      <View style={styles.inputBar}>
        <VybeTextInput
          placeholder="Ask your stylist..."
          value={assistantPrompt}
          onChangeText={onChangePrompt}
          multiline
          editable={voiceState !== 'recording' && voiceState !== 'transcribing'}
          accessibilityLabel="Styling prompt input"
          containerStyle={styles.inputContainer}
          inputWrapperStyle={styles.inputInner}
          style={styles.inputText}
        />

        <View style={styles.inlineActions}>
          <Pressable
            onPress={onToggleVoiceChat}
            hitSlop={6}
            android_ripple={getMaterialRipple('light', true)}
            style={({ pressed }) => [
              styles.micCircle,
              isListening && styles.micCircleActive,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={isListening ? 'Stop voice mode' : 'Start voice mode'}
            accessibilityState={{ selected: isListening }}
          >
            <AppIcon
              name={isListening ? 'stop.circle' : 'mic'}
              size={18}
              color={isListening ? VybeColors.white : VybeColors.inkStrong}
              active={isListening}
            />
          </Pressable>

          <Pressable
            onPress={() => onSubmitPrompt()}
            disabled={composerLocked}
            hitSlop={6}
            android_ripple={getMaterialRipple('dark', true)}
            style={({ pressed }) => [
              styles.sendCircle,
              canSend ? styles.sendCircleActive : styles.sendCircleMuted,
              pressed && !composerLocked && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              hasActiveConversation ? 'Send follow-up' : 'Send message'
            }
            accessibilityState={{ disabled: composerLocked, busy: assistantLoading }}
          >
            {assistantLoading ? (
              <ActivityIndicator size="small" color={VybeColors.white} />
            ) : (
              <AppIcon
                name="send"
                size={17}
                color={VybeColors.white}
                active
              />
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: VybeSpacing.xs,
    paddingTop: VybeSpacing.xs,
  },
  voiceStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  voiceStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: VybeColors.white,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 5,
    borderRadius: VybeRadii.pill,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: VybeRadii.pill,
  },
  statusDotActive: {
    backgroundColor: VybeColors.accent,
  },
  statusDotError: {
    backgroundColor: VybeColors.error,
  },
  voiceStatusText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    color: VybeColors.inkStrong,
    maxWidth: 260,
  },
  followupRow: {
    flexDirection: 'row',
    gap: VybeSpacing.xs,
    paddingVertical: 2,
  },
  presetPill: {
    minHeight: 34,
    justifyContent: 'center',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingHorizontal: VybeSpacing.sm,
    paddingVertical: 6,
  },
  presetText: {
    fontFamily: VybeFonts.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    color: VybeColors.slateInk,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    borderWidth: 1,
    borderColor: VybeColors.hairline,
    paddingLeft: VybeSpacing.md,
    paddingRight: 6,
    paddingVertical: 6,
    minHeight: 50,
    gap: VybeSpacing.xs,
  },
  inputContainer: {
    flex: 1,
    justifyContent: 'center',
  },
  inputInner: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: 36,
    alignItems: 'center',
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  inputText: {
    minHeight: 24,
    paddingTop: 6,
    paddingBottom: 6,
    maxHeight: 108,
    fontSize: 15,
    lineHeight: 20,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  inlineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  micCircle: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    backgroundColor: VybeColors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  micCircleActive: {
    backgroundColor: VybeColors.inkStrong,
  },
  sendCircle: {
    width: 36,
    height: 36,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sendCircleActive: {
    backgroundColor: VybeColors.inkStrong,
  },
  sendCircleMuted: {
    backgroundColor: VybeColors.mutedSage,
    opacity: 0.72,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
});

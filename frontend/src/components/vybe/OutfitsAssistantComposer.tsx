import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeLayout,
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
import { VoiceStylistPanel } from './VoiceStylistPanel';
import { VybeTextInput } from './VybeTextInput';

const ASSISTANT_PRESETS = [
  'What should I wear today?',
  'Cold weather outfit',
  'Formal evening outfit',
  'Smart office dark palette',
];

const FOLLOWUP_QUICK_CHIPS = [
  'Another option',
  'Weather layers?',
  'Afternoon comfort?',
  'Missing for winter?',
  'More formal',
  'Avoid black',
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
 * Clean Gemini/ChatGPT-inspired AI Stylist composer pairing a unified rounded
 * multiline input + integrated send button with hands-free voice controls.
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

  return (
    <View style={styles.root}>
      {/* Unified Rounded Chat Input Bar */}
      <View style={styles.inputBar}>
        <VybeTextInput
          placeholder={
            hasActiveConversation
              ? 'Ask a follow-up (e.g., avoid black, add jacket)...'
              : 'Ask what to wear for an event or weather...'
          }
          value={assistantPrompt}
          onChangeText={onChangePrompt}
          multiline
          editable={voiceState !== 'recording' && voiceState !== 'transcribing'}
          accessibilityLabel="Styling prompt input"
          containerStyle={styles.inputContainer}
          inputWrapperStyle={styles.inputInner}
          style={styles.inputText}
        />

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
            hasActiveConversation ? 'Send styling follow-up' : 'Get styling advice'
          }
          accessibilityState={{ disabled: composerLocked, busy: assistantLoading }}
        >
          {assistantLoading ? (
            <ActivityIndicator size="small" color={VybeColors.white} />
          ) : (
            <AppIcon
              name="send"
              size={18}
              color={VybeColors.white}
              active
            />
          )}
        </Pressable>
      </View>

      {/* Hands-free Voice Chat Controls */}
      <VoiceStylistPanel
        voiceChatActive={voiceChatActive}
        voiceState={voiceState}
        voiceSessionState={voiceSessionState}
        isSpeakingReply={isSpeakingReply}
        assistantLoading={assistantLoading}
        recordingDurationLabel={formatRecordingDuration(recordingDurationMillis)}
        voiceError={voiceError}
        startLabel="Start Voice Chat"
        stopLabel="Stop Voice Chat"
        interruptLabel="Interrupt / Speak Now"
        onToggleVoiceChat={onToggleVoiceChat}
        onInterrupt={onInterruptVoice}
        onStopOneOffSpeech={onStopOneOffSpeech}
        onDismissError={onDismissVoiceError}
      />

      {/* Compact Quick Prompt Chips */}
      <View style={styles.presetList}>
        {(hasActiveConversation ? FOLLOWUP_QUICK_CHIPS : ASSISTANT_PRESETS).map(
          (preset) => (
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
              <Text style={styles.presetText}>{preset}</Text>
            </Pressable>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    marginBottom: VybeSpacing.md,
    gap: VybeSpacing.sm,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: VybeColors.hairline,
    paddingLeft: VybeSpacing.md,
    paddingRight: 8,
    paddingVertical: 7,
    gap: VybeSpacing.xs,
  },
  inputContainer: {
    flex: 1,
  },
  inputInner: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    minHeight: 38,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  inputText: {
    paddingTop: 6,
    paddingBottom: 6,
    maxHeight: 112,
    fontSize: 15,
    lineHeight: 20,
  },
  sendCircle: {
    width: 38,
    height: 38,
    borderRadius: VybeRadii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sendCircleActive: {
    backgroundColor: VybeColors.obsidian,
  },
  sendCircleMuted: {
    backgroundColor: VybeColors.atelierOlive,
    opacity: 0.78,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  presetList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  presetPill: {
    minHeight: VybeLayout.touchTargetMin - 8,
    justifyContent: 'center',
    backgroundColor: VybeColors.white,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.md,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '500',
    color: VybeColors.slateInk,
  },
});

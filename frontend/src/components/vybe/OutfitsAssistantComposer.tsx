import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  VybeColors,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeTypeScale,
} from '@/constants/vybe';
import {
  VoiceCaptureState,
  VoiceSessionState,
  formatRecordingDuration,
} from '@/utils/voiceAssistant';
import { SectionCard } from './SectionCard';
import { VoiceStylistPanel } from './VoiceStylistPanel';
import { VybeButton } from './VybeButton';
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
 * Unified AI Stylist text + hands-free voice composer card using centralized
 * VybeTextInput, VybeButton, and Obsidian VoiceStylistPanel.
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

  return (
    <SectionCard
      variant="elevated"
      padding={VybeSpacing.md}
      style={styles.composerCard}
    >
      <VybeTextInput
        label={hasActiveConversation ? 'FOLLOW-UP' : 'ASK STYLIST'}
        placeholder={
          hasActiveConversation
            ? 'Avoid black, keep shoes, use blazer...'
            : 'Event, weather, or colors...'
        }
        value={assistantPrompt}
        onChangeText={onChangePrompt}
        onClear={() => onChangePrompt('')}
        multiline
        editable={voiceState !== 'recording' && voiceState !== 'transcribing'}
        accessibilityLabel="Styling prompt input"
        containerStyle={styles.promptWrap}
      />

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

      <VybeButton
        label={hasActiveConversation ? 'Send Follow-up' : 'Get Styling Advice'}
        loadingLabel="Consulting Wardrobe..."
        icon="sparkles"
        variant="primary"
        loading={assistantLoading}
        disabled={composerLocked}
        onPress={() => onSubmitPrompt()}
        accessibilityLabel={
          hasActiveConversation ? 'Send styling follow-up' : 'Get styling advice'
        }
      />

      <Text style={styles.presetHeader}>
        {hasActiveConversation ? 'QUICK REFINEMENTS' : 'SUGGESTED PROMPTS'}
      </Text>
      <View style={styles.presetList}>
        {(hasActiveConversation ? FOLLOWUP_QUICK_CHIPS : ASSISTANT_PRESETS).map(
          (preset) => (
            <Pressable
              key={preset}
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
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  composerCard: {
    marginBottom: VybeSpacing.md,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: VybeMotion.pressScale }],
  },
  promptWrap: {
    marginBottom: VybeSpacing.sm,
  },
  presetHeader: {
    ...VybeTypeScale.eyebrow,
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: VybeColors.mutedStone,
    marginTop: VybeSpacing.md,
    marginBottom: VybeSpacing.xs,
  },
  presetList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: VybeSpacing.xs,
  },
  presetPill: {
    minHeight: VybeLayout.touchTargetMin,
    justifyContent: 'center',
    backgroundColor: VybeColors.canvas,
    borderWidth: 1,
    borderColor: VybeColors.inputBorder,
    borderRadius: VybeRadii.pill,
    paddingHorizontal: VybeSpacing.sm + 2,
    paddingVertical: VybeSpacing.xs,
  },
  presetText: {
    ...VybeTypeScale.caption,
    fontSize: 12,
    color: VybeColors.ink,
  },
});

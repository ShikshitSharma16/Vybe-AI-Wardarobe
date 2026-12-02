export const MAX_VOICE_AUDIO_BYTES = 4 * 1024 * 1024; // Matches backend 4 MB cap
export const MAX_VOICE_RECORDING_MS = 45_000; // 45s hard cap (~0.7 MB at 128 kbps)
export const MIN_VOICE_RECORDING_MS = 450; // Prevent accidental near-zero-length tap uploads
export const MAX_TTS_INPUT_CHARS = 3500; // Safe ceiling within Android expo-speech limits

export type VoiceCaptureState = 'idle' | 'recording' | 'transcribing' | 'error';

export type AudioSizeValidationResult =
  | { ok: true; byteSize: number }
  | { ok: false; reason: 'empty' | 'too_large' | 'too_short'; message: string };

/**
 * Validates captured audio byte length before any network upload occurs.
 */
export const validateRecordedAudioSize = (
  byteSize: number | null | undefined
): AudioSizeValidationResult => {
  if (typeof byteSize !== 'number' || !Number.isFinite(byteSize) || byteSize <= 0) {
    return {
      ok: false,
      reason: 'empty',
      message: 'No audio was captured. Tap the mic, speak clearly, and tap stop.',
    };
  }

  if (byteSize > MAX_VOICE_AUDIO_BYTES) {
    return {
      ok: false,
      reason: 'too_large',
      message:
        'Recording exceeds the 4 MB limit. Please record a shorter request (under 45 seconds).',
    };
  }

  return { ok: true, byteSize };
};

/**
 * Validates both elapsed recording duration (preventing accidental <450ms taps)
 * and byte size bounds before uploading.
 */
export const validateRecordedAudioClip = ({
  byteSize,
  durationMillis,
}: {
  byteSize: number | null | undefined;
  durationMillis?: number | null;
}): AudioSizeValidationResult => {
  if (
    typeof durationMillis === 'number' &&
    Number.isFinite(durationMillis) &&
    durationMillis < MIN_VOICE_RECORDING_MS
  ) {
    return {
      ok: false,
      reason: 'too_short',
      message: 'Recording was too short. Tap to Speak, finish speaking, then tap Stop.',
    };
  }

  return validateRecordedAudioSize(byteSize);
};

/**
 * Infers an audio MIME type supported by POST /api/assistant/transcribe from a file URI.
 */
export const inferAudioMimeTypeFromUri = (uri: string): string => {
  const cleanPath = String(uri || '').split('?')[0].toLowerCase();
  if (cleanPath.endsWith('.wav')) return 'audio/wav';
  if (cleanPath.endsWith('.mp3')) return 'audio/mpeg';
  if (cleanPath.endsWith('.aac')) return 'audio/aac';
  if (cleanPath.endsWith('.webm')) return 'audio/webm';
  if (cleanPath.endsWith('.ogg')) return 'audio/ogg';
  if (cleanPath.endsWith('.flac')) return 'audio/flac';
  if (cleanPath.endsWith('.m4a') || cleanPath.endsWith('.mp4')) return 'audio/mp4';
  return 'audio/mp4';
};

/**
 * Formats milliseconds into m:ss for active recording feedback.
 */
export const formatRecordingDuration = (durationMillis: number): string => {
  const clampedSeconds = Math.max(0, Math.floor((durationMillis || 0) / 1000));
  const mins = Math.floor(clampedSeconds / 60);
  const secs = clampedSeconds % 60;
  return `${mins}:${secs < 10 ? `0${secs}` : secs}`;
};

export interface VoiceTranscriptionFlowParams {
  uri: string | null | undefined;
  durationMillis?: number | null;
  inspectAudioFileSize: (uri: string) => Promise<number> | number;
  uploadAudio: (uri: string) => Promise<{ success?: boolean; transcript?: string }>;
  onTranscriptReady: (transcript: string) => Promise<void> | void;
  deleteTempFile: (uri: string) => Promise<void> | void;
  onStateChange?: (state: VoiceCaptureState) => void;
}

/**
 * Executes pre-upload duration & size verification, multipart transcription,
 * transcript handoff into the existing Stylist flow, and guaranteed temp-file cleanup.
 */
export const runVoiceTranscriptionFlow = async ({
  uri,
  durationMillis,
  inspectAudioFileSize,
  uploadAudio,
  onTranscriptReady,
  deleteTempFile,
  onStateChange,
}: VoiceTranscriptionFlowParams): Promise<string> => {
  const cleanUri = typeof uri === 'string' ? uri.trim() : '';
  if (!cleanUri) {
    onStateChange?.('error');
    throw new Error('Could not find recorded audio file. Please try again.');
  }

  try {
    const byteSize = await inspectAudioFileSize(cleanUri);
    const clipCheck = validateRecordedAudioClip({ byteSize, durationMillis });
    if (!clipCheck.ok) {
      throw new Error(clipCheck.message);
    }

    onStateChange?.('transcribing');
    const result = await uploadAudio(cleanUri);
    const transcript =
      typeof result?.transcript === 'string' ? result.transcript.trim() : '';

    if (!transcript) {
      throw new Error(
        'No clear speech was detected. Try speaking again or type your request.'
      );
    }

    onStateChange?.('idle');
    await onTranscriptReady(transcript);
    return transcript;
  } catch (err) {
    onStateChange?.('error');
    throw err;
  } finally {
    try {
      await deleteTempFile(cleanUri);
    } catch {
      // Best-effort cleanup of OS temp recording cache
    }
  }
};

export interface SpeechDriver {
  speak: (
    text: string,
    options?: {
      rate?: number;
      pitch?: number;
      onStart?: () => void;
      onDone?: () => void;
      onStopped?: () => void;
      onError?: (error?: unknown) => void;
    }
  ) => void;
  stop: () => Promise<void>;
  maxSpeechInputLength?: number;
}

export const clampSpeechText = (
  text: string,
  maxLength = MAX_TTS_INPUT_CHARS
): string => {
  const clean = typeof text === 'string' ? text.trim() : '';
  if (!clean) return '';
  const effectiveLimit =
    typeof maxLength === 'number' && maxLength > 0
      ? Math.min(maxLength, MAX_TTS_INPUT_CHARS)
      : MAX_TTS_INPUT_CHARS;
  return clean.slice(0, effectiveLimit);
};

/**
 * Speaks the exact displayed Stylist reply using expo-speech, always cancelling any
 * overlapping speech first and failing safely without disturbing text output.
 */
export const speakStylistReply = async ({
  replyText,
  speechDriver,
  onSpeakingChange,
  onSpeechError,
}: {
  replyText: string | null | undefined;
  speechDriver: SpeechDriver;
  onSpeakingChange?: (speaking: boolean) => void;
  onSpeechError?: () => void;
}): Promise<boolean> => {
  const cleanReply = clampSpeechText(
    replyText || '',
    speechDriver.maxSpeechInputLength
  );
  if (!cleanReply) {
    return false;
  }

  try {
    await speechDriver.stop().catch(() => {});

    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        onSpeakingChange?.(false);
      }
    };

    onSpeakingChange?.(true);
    speechDriver.speak(cleanReply, {
      rate: 1.0,
      pitch: 1.0,
      onStart: () => onSpeakingChange?.(true),
      onDone: finish,
      onStopped: finish,
      onError: () => {
        finish();
        onSpeechError?.();
      },
    });
    return true;
  } catch {
    onSpeakingChange?.(false);
    onSpeechError?.();
    return false;
  }
};

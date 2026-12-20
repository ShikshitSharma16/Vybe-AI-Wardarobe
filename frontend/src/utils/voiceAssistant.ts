export const MAX_VOICE_AUDIO_BYTES = 4 * 1024 * 1024; // Matches backend 4 MB cap
export const MAX_VOICE_RECORDING_MS = 45_000; // 45s hard cap (~0.7 MB at 128 kbps)
export const MIN_VOICE_RECORDING_MS = 450; // Prevent accidental near-zero-length tap uploads
export const MAX_TTS_INPUT_CHARS = 3500; // Safe ceiling within Android expo-speech limits

export type VoiceCaptureState = 'idle' | 'recording' | 'transcribing' | 'error';

export type VoiceSessionState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'stopped'
  | 'error';

export interface VoiceVadConfig {
  baselineSampleWindowMs: number;
  defaultNoiseFloorDb: number;
  speechThresholdOffsetDb: number;
  minSpeechThresholdDb: number;
  maxSpeechThresholdDb: number;
  minSpeechOnsetMs: number;
  silenceTimeoutMs: number;
  idleNoSpeechTimeoutMs: number;
  maxUtteranceMs: number;
  postSpeechEchoGuardMs: number;
}

export const DEFAULT_VOICE_VAD_CONFIG: Readonly<VoiceVadConfig> = Object.freeze({
  baselineSampleWindowMs: 300,
  defaultNoiseFloorDb: -54,
  speechThresholdOffsetDb: 10,
  minSpeechThresholdDb: -44,
  maxSpeechThresholdDb: -18,
  minSpeechOnsetMs: 180,
  silenceTimeoutMs: 1200,
  idleNoSpeechTimeoutMs: 8500,
  maxUtteranceMs: MAX_VOICE_RECORDING_MS,
  postSpeechEchoGuardMs: 300,
});

export interface VoiceActivityTracker {
  startedAtMs: number;
  noiseSamplesDb: number[];
  noiseFloorDb: number;
  speechThresholdDb: number;
  baselineLocked: boolean;
  speechCandidateStartedAtMs: number | null;
  hasSpeech: boolean;
  silenceStartedAtMs: number | null;
}

export type VoiceActivityDecision =
  | {
      action: 'continue';
      tracker: VoiceActivityTracker;
    }
  | {
      action: 'commit_utterance';
      reason: 'silence_after_speech' | 'max_duration';
      tracker: VoiceActivityTracker;
    }
  | {
      action: 'discard_silent';
      reason: 'no_speech_timeout';
      tracker: VoiceActivityTracker;
    };

const clampNumber = (val: number, min: number, max: number) =>
  Math.min(max, Math.max(min, val));

export const createVoiceActivityTracker = (
  startedAtMs: number,
  config: VoiceVadConfig = DEFAULT_VOICE_VAD_CONFIG
): VoiceActivityTracker => {
  const initialThreshold = clampNumber(
    config.defaultNoiseFloorDb + config.speechThresholdOffsetDb,
    config.minSpeechThresholdDb,
    config.maxSpeechThresholdDb
  );

  return {
    startedAtMs,
    noiseSamplesDb: [],
    noiseFloorDb: config.defaultNoiseFloorDb,
    speechThresholdDb: initialThreshold,
    baselineLocked: false,
    speechCandidateStartedAtMs: null,
    hasSpeech: false,
    silenceStartedAtMs: null,
  };
};

/**
 * Evaluates a single audio metering tick for continuous turn-based voice capture.
 * Calibrates ambient noise floor during startup, requires sustained speech onset,
 * and signals end-of-utterance after `silenceTimeoutMs` (~1.2s) of trailing silence.
 */
export const advanceVoiceActivityTracker = (
  tracker: VoiceActivityTracker,
  {
    meteringDb,
    nowMs,
  }: {
    meteringDb?: number | null;
    nowMs: number;
  },
  config: VoiceVadConfig = DEFAULT_VOICE_VAD_CONFIG
): VoiceActivityDecision => {
  const elapsedMs = Math.max(0, nowMs - tracker.startedAtMs);
  const next: VoiceActivityTracker = {
    ...tracker,
    noiseSamplesDb: [...tracker.noiseSamplesDb],
  };

  if (elapsedMs >= config.maxUtteranceMs) {
    return next.hasSpeech
      ? { action: 'commit_utterance', reason: 'max_duration', tracker: next }
      : { action: 'discard_silent', reason: 'no_speech_timeout', tracker: next };
  }

  const hasValidMetering =
    typeof meteringDb === 'number' && Number.isFinite(meteringDb);

  if (!hasValidMetering) {
    return { action: 'continue', tracker: next };
  }

  // Calibrate ambient noise baseline during the opening window before locking threshold.
  // Cap calibration samples at -32 dBFS and use the lower quartile so early speech in the
  // opening 300ms cannot poison the threshold high enough to cut off normal speech mid-turn.
  if (!next.baselineLocked) {
    if (elapsedMs <= config.baselineSampleWindowMs) {
      if (meteringDb > -159) {
        next.noiseSamplesDb.push(clampNumber(meteringDb, -85, -32));
      }
      if (next.noiseSamplesDb.length > 0) {
        const sorted = [...next.noiseSamplesDb].sort((a, b) => a - b);
        const lowerQuartile =
          sorted[Math.floor((sorted.length - 1) * 0.25)];
        next.noiseFloorDb = lowerQuartile;
        next.speechThresholdDb = clampNumber(
          lowerQuartile + config.speechThresholdOffsetDb,
          config.minSpeechThresholdDb,
          config.maxSpeechThresholdDb
        );
      }
    } else {
      next.baselineLocked = true;
    }
  }

  const isSpeechActive = meteringDb >= next.speechThresholdDb;

  if (!next.hasSpeech) {
    if (isSpeechActive) {
      if (next.speechCandidateStartedAtMs === null) {
        next.speechCandidateStartedAtMs = nowMs;
      }
      const speechSustainedMs = nowMs - next.speechCandidateStartedAtMs;
      if (
        speechSustainedMs >= config.minSpeechOnsetMs &&
        elapsedMs >= MIN_VOICE_RECORDING_MS
      ) {
        next.hasSpeech = true;
        next.baselineLocked = true;
        next.silenceStartedAtMs = null;
      }
    } else {
      next.speechCandidateStartedAtMs = null;
      if (elapsedMs >= config.idleNoSpeechTimeoutMs) {
        return {
          action: 'discard_silent',
          reason: 'no_speech_timeout',
          tracker: next,
        };
      }
    }

    return { action: 'continue', tracker: next };
  }

  if (isSpeechActive) {
    next.silenceStartedAtMs = null;
    return { action: 'continue', tracker: next };
  }

  if (next.silenceStartedAtMs === null) {
    next.silenceStartedAtMs = nowMs;
    return { action: 'continue', tracker: next };
  }

  if (nowMs - next.silenceStartedAtMs >= config.silenceTimeoutMs) {
    return {
      action: 'commit_utterance',
      reason: 'silence_after_speech',
      tracker: next,
    };
  }

  return { action: 'continue', tracker: next };
};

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
      message: 'Recording was too short. Please speak clearly and try again.',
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
      language?: string;
      voice?: string;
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
  language,
  voice,
  onSpeakingChange,
  onSpeechError,
  onComplete,
}: {
  replyText: string | null | undefined;
  speechDriver: SpeechDriver;
  language?: string | null;
  voice?: string | null;
  onSpeakingChange?: (speaking: boolean) => void;
  onSpeechError?: () => void;
  onComplete?: (outcome: 'done' | 'stopped' | 'error') => void;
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
    const finish = (outcome: 'done' | 'stopped' | 'error') => {
      if (!settled) {
        settled = true;
        onSpeakingChange?.(false);
        onComplete?.(outcome);
      }
    };

    onSpeakingChange?.(true);
    speechDriver.speak(cleanReply, {
      rate: 1.0,
      pitch: 1.0,
      ...(language ? { language } : {}),
      ...(voice ? { voice } : {}),
      onStart: () => onSpeakingChange?.(true),
      onDone: () => finish('done'),
      onStopped: () => finish('stopped'),
      onError: () => {
        finish('error');
        onSpeechError?.();
      },
    });
    return true;
  } catch {
    onSpeakingChange?.(false);
    onSpeechError?.();
    onComplete?.('error');
    return false;
  }
};

/**
 * Waits for the post-speech echo guard window before rearming the microphone,
 * returning false immediately if the voice session is aborted or stopped.
 */
export const waitForVoiceEchoGuard = async ({
  durationMs = DEFAULT_VOICE_VAD_CONFIG.postSpeechEchoGuardMs,
  shouldAbort,
}: {
  durationMs?: number;
  shouldAbort?: () => boolean;
} = {}): Promise<boolean> => {
  if (shouldAbort?.()) return false;
  const safeMs = Math.max(0, Math.round(durationMs));
  if (safeMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, safeMs));
  }
  return !shouldAbort?.();
};

export interface SafeConversationBadges {
  occasionBadge: string | null;
  seasonBadge: string | null;
  avoidBadges: string[];
  requiredBadges: string[];
  hasAnyBadge: boolean;
}

const normalizeBadgeToken = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.toUpperCase() : null;
};

/**
 * Safely formats nullable StylingConversation header badges without assuming
 * currentOccasion or currentSeason is a non-null string (e.g. during greetings).
 */
export const getSafeConversationBadges = (
  conversation:
    | {
        currentOccasion?: string | null;
        currentSeason?: string | null;
        constraints?: {
          avoidColors?: (string | null | undefined)[] | null;
          requiredCategories?: (string | null | undefined)[] | null;
        } | null;
      }
    | null
    | undefined
): SafeConversationBadges => {
  const occasionUpper = normalizeBadgeToken(conversation?.currentOccasion);
  const seasonUpper = normalizeBadgeToken(conversation?.currentSeason);
  const avoidBadges = (conversation?.constraints?.avoidColors || [])
    .map(normalizeBadgeToken)
    .filter((token): token is string => Boolean(token));
  const requiredBadges = (conversation?.constraints?.requiredCategories || [])
    .map(normalizeBadgeToken)
    .filter((token): token is string => Boolean(token));

  const occasionBadge = occasionUpper ? `OCCASION · ${occasionUpper}` : null;
  const seasonBadge = seasonUpper ? `SEASON · ${seasonUpper}` : null;

  return {
    occasionBadge,
    seasonBadge,
    avoidBadges,
    requiredBadges,
    hasAnyBadge: Boolean(
      occasionBadge ||
        seasonBadge ||
        avoidBadges.length > 0 ||
        requiredBadges.length > 0
    ),
  };
};

export const VOICE_SILENCE_RECOVERY_MESSAGE =
  "I couldn't hear anything. Please speak clearly and try again.";

export const VOICE_TIMEOUT_RECOVERY_MESSAGE =
  "Voice transcription timed out. Let's try again—please speak clearly or use a shorter request.";

export const VOICE_PROVIDER_UNAVAILABLE_MESSAGE =
  'Voice service is busy right now. Please try again in a moment.';

export const MAX_CONSECUTIVE_TIMEOUT_RECOVERIES = 2;
export const MAX_CONSECUTIVE_PROVIDER_UNAVAILABLE_RECOVERIES = 3;

/**
 * Identifies intentional client/session aborts so cancelled uploads never trigger
 * error banners or accidental recovery prompts.
 */
export const isRequestAbortedError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { code?: unknown; name?: unknown };
  return (
    candidate.code === 'REQUEST_ABORTED' || candidate.name === 'AbortError'
  );
};

/**
 * Identifies transient upstream provider unavailability or busy errors (503/502 provider errors)
 * so Voice Chat displays the provider-busy message and resumes listening cleanly.
 */
export const isProviderUnavailableError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  if (isRequestAbortedError(err)) return false;
  const candidate = err as { code?: unknown; status?: unknown; message?: unknown };
  if (candidate.code === 'TRANSCRIPTION_NOT_CONFIGURED') return false;
  if (
    candidate.code === 'TRANSCRIPTION_PROVIDER_UNAVAILABLE' ||
    candidate.code === 'TRANSCRIPTION_PROVIDER_HTTP_ERROR' ||
    candidate.code === 'TRANSCRIPTION_UPSTREAM_RATE_LIMIT' ||
    candidate.status === 503
  ) {
    return true;
  }
  const msg = typeof candidate.message === 'string' ? candidate.message : '';
  return /\b(?:voice service is busy right now|temporarily busy|high demand)\b/i.test(
    msg
  );
};

/**
 * Identifies backend 504 TRANSCRIPTION_TIMEOUT or client fetch request timeouts so
 * Voice Chat can distinguish slow/timed-out transcription from genuine user silence.
 */
export const isTranscriptionTimeoutError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  if (isRequestAbortedError(err) || isProviderUnavailableError(err)) return false;
  const candidate = err as { code?: unknown; status?: unknown; message?: unknown };
  if (candidate.code === 'NO_SPEECH_DETECTED') return false;
  if (candidate.code === 'TRANSCRIPTION_TIMEOUT' || candidate.status === 504) {
    return true;
  }
  const msg = typeof candidate.message === 'string' ? candidate.message : '';
  return /\b(?:timed out|timeout)\b/i.test(msg);
};

/**
 * Identifies recoverable empty/unintelligible speech errors returned by transcription
 * or pre-upload silence validation so hands-free Voice Chat can prompt cleanly and resume.
 */
export const isUnintelligibleSpeechError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  if (
    isRequestAbortedError(err) ||
    isTranscriptionTimeoutError(err) ||
    isProviderUnavailableError(err)
  ) {
    return false;
  }
  const candidate = err as { code?: unknown; message?: unknown };
  if (candidate.code === 'NO_SPEECH_DETECTED') {
    return true;
  }
  const msg = typeof candidate.message === 'string' ? candidate.message : '';
  return /\b(?:no clear speech was detected|no speech detected|no audio was captured)\b/i.test(
    msg
  );
};

/**
 * Guards against repeating the spoken silence recovery announcement across
 * consecutive silent listening cycles until real speech is heard again.
 */
export const shouldAnnounceSilenceRecovery = ({
  alreadyAnnounced,
  sessionActive,
}: {
  alreadyAnnounced: boolean;
  sessionActive: boolean;
}): boolean => Boolean(sessionActive && !alreadyAnnounced);

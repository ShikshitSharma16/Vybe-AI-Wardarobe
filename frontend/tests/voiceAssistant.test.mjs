import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_VOICE_VAD_CONFIG,
  MAX_CONSECUTIVE_PROVIDER_UNAVAILABLE_RECOVERIES,
  MAX_CONSECUTIVE_TIMEOUT_RECOVERIES,
  MAX_VOICE_AUDIO_BYTES,
  MAX_VOICE_RECORDING_MS,
  MIN_VOICE_RECORDING_MS,
  VOICE_PROVIDER_UNAVAILABLE_MESSAGE,
  VOICE_SILENCE_RECOVERY_MESSAGE,
  VOICE_TIMEOUT_RECOVERY_MESSAGE,
  advanceVoiceActivityTracker,
  createVoiceActivityTracker,
  formatRecordingDuration,
  getSafeConversationBadges,
  inferAudioMimeTypeFromUri,
  isProviderUnavailableError,
  isRequestAbortedError,
  isTranscriptionTimeoutError,
  isUnintelligibleSpeechError,
  runVoiceTranscriptionFlow,
  shouldAnnounceSilenceRecovery,
  speakStylistReply,
  validateRecordedAudioClip,
  validateRecordedAudioSize,
  waitForVoiceEchoGuard,
} from '../src/utils/voiceAssistant.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const vybeApiSource = readFileSync(
  resolve(__dirname, '../src/services/vybeApi.ts'),
  'utf8'
);
const outfitsScreenSource = readFileSync(
  resolve(__dirname, '../src/app/(tabs)/outfits.tsx'),
  'utf8'
);
const composerComponentSource = readFileSync(
  resolve(__dirname, '../src/components/vybe/OutfitsAssistantComposer.tsx'),
  'utf8'
);

test('1. Size validator, MIME inference, and duration formatter enforce limits accurately', () => {
  assert.equal(validateRecordedAudioSize(0).ok, false);
  assert.equal(validateRecordedAudioSize(-10).ok, false);
  assert.equal(validateRecordedAudioSize(null).ok, false);

  const valid = validateRecordedAudioSize(256 * 1024);
  assert.equal(valid.ok, true);

  const oversized = validateRecordedAudioSize(MAX_VOICE_AUDIO_BYTES + 1);
  assert.equal(oversized.ok, false);
  assert.equal(oversized.reason, 'too_large');

  assert.equal(inferAudioMimeTypeFromUri('file:///tmp/rec.m4a'), 'audio/mp4');
  assert.equal(inferAudioMimeTypeFromUri('file:///tmp/rec.wav?v=1'), 'audio/wav');
  assert.equal(inferAudioMimeTypeFromUri('blob:http://localhost/clip.webm'), 'audio/webm');
  assert.equal(formatRecordingDuration(0), '0:00');
  assert.equal(formatRecordingDuration(9400), '0:09');
  assert.equal(formatRecordingDuration(MAX_VOICE_RECORDING_MS), '0:45');
});

test('2. Valid recording flow transitions transcribing -> idle, hands transcript to Stylist, and deletes temp file', async () => {
  const states = [];
  const uploadedUris = [];
  const handedOffTranscripts = [];
  const deletedUris = [];

  const transcript = await runVoiceTranscriptionFlow({
    uri: 'file:///cache/voice-note.m4a',
    inspectAudioFileSize: () => 48_000,
    uploadAudio: async (uri) => {
      uploadedUris.push(uri);
      return { success: true, transcript: '  Formal dark blazer look for tomorrow  ' };
    },
    onTranscriptReady: async (text) => {
      handedOffTranscripts.push(text);
    },
    deleteTempFile: async (uri) => {
      deletedUris.push(uri);
    },
    onStateChange: (s) => states.push(s),
  });

  assert.equal(transcript, 'Formal dark blazer look for tomorrow');
  assert.deepEqual(states, ['transcribing', 'idle']);
  assert.deepEqual(uploadedUris, ['file:///cache/voice-note.m4a']);
  assert.deepEqual(handedOffTranscripts, ['Formal dark blazer look for tomorrow']);
  assert.deepEqual(deletedUris, ['file:///cache/voice-note.m4a']);
});

test('3. Oversized or empty recording rejects before upload and always cleans up temp file', async () => {
  const states = [];
  let uploadCalled = false;
  const deletedUris = [];

  await assert.rejects(
    () =>
      runVoiceTranscriptionFlow({
        uri: 'file:///cache/too-big.m4a',
        inspectAudioFileSize: () => MAX_VOICE_AUDIO_BYTES + 50,
        uploadAudio: async () => {
          uploadCalled = true;
          return { success: true, transcript: 'should not happen' };
        },
        onTranscriptReady: async () => {},
        deleteTempFile: async (uri) => {
          deletedUris.push(uri);
        },
        onStateChange: (s) => states.push(s),
      }),
    /4 MB/
  );

  assert.equal(uploadCalled, false);
  assert.deepEqual(states, ['error']);
  assert.deepEqual(deletedUris, ['file:///cache/too-big.m4a']);

  states.length = 0;
  deletedUris.length = 0;
  await assert.rejects(
    () =>
      runVoiceTranscriptionFlow({
        uri: 'file:///cache/empty.m4a',
        inspectAudioFileSize: () => 0,
        uploadAudio: async () => {
          uploadCalled = true;
          return { success: true, transcript: 'should not happen' };
        },
        onTranscriptReady: async () => {},
        deleteTempFile: async (uri) => {
          deletedUris.push(uri);
        },
        onStateChange: (s) => states.push(s),
      }),
    /No audio/
  );

  assert.equal(uploadCalled, false);
  assert.deepEqual(states, ['error']);
  assert.deepEqual(deletedUris, ['file:///cache/empty.m4a']);
});

test('4. Empty transcript and upload failures set error state, skip Stylist handoff, and delete temp file', async () => {
  const states = [];
  let stylistCalled = false;
  const deletedUris = [];

  await assert.rejects(
    () =>
      runVoiceTranscriptionFlow({
        uri: 'file:///cache/silent.m4a',
        inspectAudioFileSize: () => 12_000,
        uploadAudio: async () => ({ success: true, transcript: '   ' }),
        onTranscriptReady: async () => {
          stylistCalled = true;
        },
        deleteTempFile: async (uri) => {
          deletedUris.push(uri);
        },
        onStateChange: (s) => states.push(s),
      }),
    /No clear speech/
  );

  assert.equal(stylistCalled, false);
  assert.deepEqual(states, ['transcribing', 'error']);
  assert.deepEqual(deletedUris, ['file:///cache/silent.m4a']);

  states.length = 0;
  deletedUris.length = 0;
  await assert.rejects(
    () =>
      runVoiceTranscriptionFlow({
        uri: 'file:///cache/network-fail.m4a',
        inspectAudioFileSize: () => 12_000,
        uploadAudio: async () => {
          throw new Error('Request timed out');
        },
        onTranscriptReady: async () => {
          stylistCalled = true;
        },
        deleteTempFile: async (uri) => {
          deletedUris.push(uri);
        },
        onStateChange: (s) => states.push(s),
      }),
    /timed out/
  );

  assert.equal(stylistCalled, false);
  assert.deepEqual(states, ['transcribing', 'error']);
  assert.deepEqual(deletedUris, ['file:///cache/network-fail.m4a']);
});

test('5. Permission denial, duplicate submission guards, multipart contract, SDK 57 hooks, and cleanup paths exist', () => {
  assert.match(vybeApiSource, /transcribeAssistantAudio:/);
  assert.match(vybeApiSource, /formData\.append\(\s*'audio'/);
  assert.match(vybeApiSource, /'\/api\/assistant\/transcribe'/);
  assert.match(vybeApiSource, /validateRecordedAudioSize/);

  assert.match(outfitsScreenSource, /from 'expo-audio'/);
  assert.match(outfitsScreenSource, /RecordingPresets\.HIGH_QUALITY/);
  assert.match(outfitsScreenSource, /isMeteringEnabled:\s*true/);
  assert.match(outfitsScreenSource, /useAudioRecorder\(VOICE_RECORDING_OPTIONS\)/);
  assert.match(outfitsScreenSource, /useAudioRecorderState\(audioRecorder/);
  assert.match(outfitsScreenSource, /requestRecordingPermissionsAsync/);
  assert.match(outfitsScreenSource, /!permission\?\.granted/);
  assert.match(outfitsScreenSource, /recordingPhaseRef\.current !== 'idle' \|\|[\s\S]*assistantSubmittingRef\.current/);
  assert.match(outfitsScreenSource, /setAudioModeAsync/);
  assert.match(outfitsScreenSource, /MAX_VOICE_RECORDING_MS/);
  assert.match(outfitsScreenSource, /MIN_VOICE_RECORDING_MS/);
  assert.match(outfitsScreenSource, /tempFile\.delete\(\)/);
  assert.match(outfitsScreenSource, /askAssistantRef\.current\(transcript\)/);
  assert.match(outfitsScreenSource, /onSubmitPrompt=\{.*handleAskAssistant/);
  assert.match(composerComponentSource, /onSubmitPrompt\(/);
  assert.match(composerComponentSource, /accessibilityLabel="Styling prompt input"/);
});

test('6. Near-zero-length recording fails duration validation before upload and deletes temp file', async () => {
  const shortClip = validateRecordedAudioClip({
    byteSize: 2400,
    durationMillis: MIN_VOICE_RECORDING_MS - 100,
  });
  assert.equal(shortClip.ok, false);
  assert.equal(shortClip.reason, 'too_short');

  const states = [];
  let uploadCalled = false;
  const deletedUris = [];

  await assert.rejects(
    () =>
      runVoiceTranscriptionFlow({
        uri: 'file:///cache/accidental-tap.m4a',
        durationMillis: 120,
        inspectAudioFileSize: () => 2400,
        uploadAudio: async () => {
          uploadCalled = true;
          return { success: true, transcript: 'should never happen' };
        },
        onTranscriptReady: async () => {},
        deleteTempFile: async (uri) => deletedUris.push(uri),
        onStateChange: (s) => states.push(s),
      }),
    /too short/
  );

  assert.equal(uploadCalled, false);
  assert.deepEqual(states, ['error']);
  assert.deepEqual(deletedUris, ['file:///cache/accidental-tap.m4a']);
});

test('7. Spoken reply helper speaks exact assistant reply, stops overlapping speech first, and fails safely', async () => {
  const callOrder = [];
  const spokenTexts = [];
  const speakingChanges = [];
  let speechErrors = 0;

  const didSpeak = await speakStylistReply({
    replyText: 'Pair your navy blazer with white Oxford shirt and dark trousers.',
    speechDriver: {
      maxSpeechInputLength: 4000,
      stop: async () => {
        callOrder.push('stop');
      },
      speak: (text, options) => {
        callOrder.push('speak');
        spokenTexts.push(text);
        options?.onStart?.();
        options?.onDone?.();
      },
    },
    onSpeakingChange: (val) => speakingChanges.push(val),
    onSpeechError: () => {
      speechErrors += 1;
    },
  });

  assert.equal(didSpeak, true);
  assert.deepEqual(callOrder, ['stop', 'speak']);
  assert.deepEqual(spokenTexts, [
    'Pair your navy blazer with white Oxford shirt and dark trousers.',
  ]);
  assert.deepEqual(speakingChanges, [true, true, false]);
  assert.equal(speechErrors, 0);

  // Blank reply must not invoke Speech.speak
  spokenTexts.length = 0;
  const skippedEmpty = await speakStylistReply({
    replyText: '   ',
    speechDriver: {
      stop: async () => {},
      speak: (t) => spokenTexts.push(t),
    },
  });
  assert.equal(skippedEmpty, false);
  assert.equal(spokenTexts.length, 0);

  // Async onError settles speaking state cleanly without throwing
  speakingChanges.length = 0;
  await speakStylistReply({
    replyText: 'Try olive chinos with a linen shirt.',
    speechDriver: {
      stop: async () => {},
      speak: (_t, opts) => {
        opts?.onError?.(new Error('TTS unavailable'));
      },
    },
    onSpeakingChange: (val) => speakingChanges.push(val),
    onSpeechError: () => {
      speechErrors += 1;
    },
  });
  assert.deepEqual(speakingChanges, [true, false]);
  assert.equal(speechErrors, 1);

  // Synchronous throw inside Speech.speak fails safely
  const threwSafely = await speakStylistReply({
    replyText: 'Smart casual look ready.',
    speechDriver: {
      stop: async () => {},
      speak: () => {
        throw new Error('Native speech crash');
      },
    },
    onSpeakingChange: (val) => speakingChanges.push(val),
    onSpeechError: () => {
      speechErrors += 1;
    },
  });
  assert.equal(threwSafely, false);
  assert.equal(speechErrors, 2);
});

test('8. Stylist screen keeps focus cleanup deps empty, isolates speech to voice replies, and stops on cancel/blur', () => {
  // Verify useFocusEffect cleanup is registered with [] so recorderState ticks never abort recording
  assert.match(
    outfitsScreenSource,
    /useFocusEffect\(\s*useCallback\(\(\) => \{\s*return \(\) => \{\s*void handleScreenLeaveRef\.current\(\);\s*\};\s*\}, \[\]\)\s*\)/
  );

  // Verify cancelVoiceRecording does not depend on volatile recorderState.isRecording
  const cancelSectionMatch = outfitsScreenSource.match(
    /const cancelVoiceRecording = useCallback\([\s\S]*?\}, \[([^\]]*)\]\);/
  );
  assert.ok(cancelSectionMatch);
  assert.equal(cancelSectionMatch[1].includes('recorderState'), false);

  // Verify expo-speech integration only triggers inside onTranscriptReady using replyText returned by askAssistantRef
  assert.match(outfitsScreenSource, /import \* as Speech from 'expo-speech'/);
  assert.match(outfitsScreenSource, /const replyText = await askAssistantRef\.current\(transcript\)/);
  assert.match(outfitsScreenSource, /speakStylistReply\(\{\s*replyText,/);
  assert.match(outfitsScreenSource, /voiceSessionIdRef\.current === sessionId/);
  assert.match(outfitsScreenSource, /Speech\.stop\(\)/);
});

test('9. Metering VAD calibrates noise floor, requires speech onset, and commits after ~1.2s trailing silence', () => {
  const t0 = 1_000_000;
  let tracker = createVoiceActivityTracker(t0, DEFAULT_VOICE_VAD_CONFIG);

  // Opening baseline ticks at quiet -56 dBFS must not trigger speech
  for (const offset of [100, 220, 340]) {
    const res = advanceVoiceActivityTracker(
      tracker,
      { meteringDb: -56, nowMs: t0 + offset },
      DEFAULT_VOICE_VAD_CONFIG
    );
    assert.equal(res.action, 'continue');
    tracker = res.tracker;
    assert.equal(tracker.hasSpeech, false);
  }

  // Sustained speech onset above threshold (-40 dBFS floor) at 500ms..800ms
  let step = advanceVoiceActivityTracker(
    tracker,
    { meteringDb: -18, nowMs: t0 + 500 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');
  tracker = step.tracker;

  step = advanceVoiceActivityTracker(
    tracker,
    { meteringDb: -16, nowMs: t0 + 700 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');
  tracker = step.tracker;
  assert.equal(tracker.hasSpeech, true);

  // Brief 700ms pause < 1200ms silenceTimeoutMs must NOT cut off the user
  step = advanceVoiceActivityTracker(
    tracker,
    { meteringDb: -52, nowMs: t0 + 900 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');
  step = advanceVoiceActivityTracker(
    step.tracker,
    { meteringDb: -52, nowMs: t0 + 1600 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');

  // Resumed speech clears silence timer
  step = advanceVoiceActivityTracker(
    step.tracker,
    { meteringDb: -15, nowMs: t0 + 1800 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');
  assert.equal(step.tracker.silenceStartedAtMs, null);

  // Trailing silence >= 1200ms commits utterance cleanly
  step = advanceVoiceActivityTracker(
    step.tracker,
    { meteringDb: -55, nowMs: t0 + 2000 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'continue');
  step = advanceVoiceActivityTracker(
    step.tracker,
    { meteringDb: -55, nowMs: t0 + 3200 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'commit_utterance');
  assert.equal(step.reason, 'silence_after_speech');
});

test('10. Empty/silent listening times out without uploading and adapts threshold to noisy rooms', () => {
  const t0 = 2_000_000;
  let noisyTracker = createVoiceActivityTracker(t0, DEFAULT_VOICE_VAD_CONFIG);

  // Noisy room baseline (-34 dBFS) raises active speech threshold (-34 + 10 = -24 dBFS)
  for (const offset of [100, 200, 320]) {
    const res = advanceVoiceActivityTracker(
      noisyTracker,
      { meteringDb: -34, nowMs: t0 + offset },
      DEFAULT_VOICE_VAD_CONFIG
    );
    noisyTracker = res.tracker;
  }
  assert.equal(noisyTracker.speechThresholdDb, -24);

  // Ambient -30 dBFS stays below -24 dBFS threshold -> never falsely starts speech
  let step = advanceVoiceActivityTracker(
    noisyTracker,
    { meteringDb: -30, nowMs: t0 + 700 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.tracker.hasSpeech, false);

  // Idle no-speech timeout discards clip before upload
  step = advanceVoiceActivityTracker(
    step.tracker,
    { meteringDb: -32, nowMs: t0 + DEFAULT_VOICE_VAD_CONFIG.idleNoSpeechTimeoutMs + 50 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(step.action, 'discard_silent');
  assert.equal(step.reason, 'no_speech_timeout');
});

test('11. Speech completion callback, ~300ms echo guard, and cancellation/interrupt guards work safely', async () => {
  const outcomes = [];
  await speakStylistReply({
    replyText: 'Hey! How can I help you today?',
    speechDriver: {
      stop: async () => {},
      speak: (_txt, opts) => {
        opts?.onDone?.();
      },
    },
    onComplete: (outcome) => outcomes.push(outcome),
  });
  await speakStylistReply({
    replyText: 'Interrupted response',
    speechDriver: {
      stop: async () => {},
      speak: (_txt, opts) => {
        opts?.onStopped?.();
      },
    },
    onComplete: (outcome) => outcomes.push(outcome),
  });
  assert.deepEqual(outcomes, ['done', 'stopped']);

  const startedAt = Date.now();
  const proceed = await waitForVoiceEchoGuard({
    durationMs: 300,
    shouldAbort: () => false,
  });
  assert.equal(proceed, true);
  assert.ok(Date.now() - startedAt >= 260);

  const aborted = await waitForVoiceEchoGuard({
    durationMs: 300,
    shouldAbort: () => true,
  });
  assert.equal(aborted, false);
});

test('12. Stylist screen uses single Start/Stop Voice Chat control without Tap to Speak, Send Now or End Voice Chat, auto-submits on silence, resumes after speech, and guards cleanup', () => {
  const combinedVoiceUiSource = `${composerComponentSource}\n${outfitsScreenSource}`;
  assert.match(composerComponentSource, /Start Voice Chat/);
  assert.match(composerComponentSource, /Stop Voice Chat/);
  assert.match(outfitsScreenSource, /toggleVoiceChatSession/);
  assert.match(composerComponentSource, /Interrupt \/ Speak Now/);
  assert.equal(/Tap to Speak/.test(combinedVoiceUiSource), false);
  assert.equal(/handleVoicePress/.test(combinedVoiceUiSource), false);
  assert.equal(/Send Now/.test(combinedVoiceUiSource), false);
  assert.equal(/End Voice Chat/.test(combinedVoiceUiSource), false);

  // Confirm recording stops before runVoiceTranscriptionFlow uploads audio
  const stopIdx = outfitsScreenSource.indexOf('await audioRecorder.stop();');
  const transcribeIdx = outfitsScreenSource.indexOf('await runVoiceTranscriptionFlow(');
  assert.ok(stopIdx !== -1 && transcribeIdx !== -1 && stopIdx < transcribeIdx);

  // Confirm VAD commit triggers automatic submission without manual tap
  assert.match(
    outfitsScreenSource,
    /decision\.action === 'commit_utterance'[\s\S]*?stopAndTranscribeRef\.current\(\)/
  );

  // Confirm speech onComplete('done') waits echo guard and resumes continuous listening
  assert.match(
    outfitsScreenSource,
    /onComplete:\s*\(outcome\)\s*=>[\s\S]*?outcome === 'done'[\s\S]*?waitForVoiceEchoGuard[\s\S]*?startVoiceRecordingRef\.current\(\{\s*continuous:\s*true\s*\}\)/
  );

  assert.match(outfitsScreenSource, /interruptVoiceResponse/);
  assert.match(outfitsScreenSource, /discardSilentVoiceClip/);
  assert.match(outfitsScreenSource, /isSpeakingRef\.current/);
  assert.match(outfitsScreenSource, /AppState\.addEventListener\('change'/);
  assert.match(outfitsScreenSource, /postSpeechEchoGuardMs/);

  // Confirm nullable currentOccasion is safely guarded and never called with direct .toUpperCase()
  assert.equal(/activeConversation\.currentOccasion\.toUpperCase/.test(outfitsScreenSource), false);
  assert.match(outfitsScreenSource, /getSafeConversationBadges\(activeConversation\)/);

  // Confirm no Gemini API keys or direct Gemini WebSocket URLs exist in frontend voice code
  assert.equal(/GEMINI_API_KEY|generativelanguage\.googleapis\.com/i.test(outfitsScreenSource), false);
  assert.equal(/GEMINI_API_KEY|generativelanguage\.googleapis\.com/i.test(vybeApiSource), false);
});

test('13. Safe conversation badge formatter handles null, undefined, and empty currentOccasion/season cleanly without inventing defaults', () => {
  const nullConvBadges = getSafeConversationBadges(null);
  assert.equal(nullConvBadges.hasAnyBadge, false);
  assert.equal(nullConvBadges.occasionBadge, null);

  const greetingBadges = getSafeConversationBadges({
    currentOccasion: null,
    currentSeason: null,
    constraints: { avoidColors: [], requiredCategories: [] },
  });
  assert.equal(greetingBadges.hasAnyBadge, false);
  assert.equal(greetingBadges.occasionBadge, null);
  assert.equal(greetingBadges.seasonBadge, null);

  const blankBadges = getSafeConversationBadges({
    currentOccasion: '   ',
    currentSeason: '',
    constraints: { avoidColors: [null, 'black'], requiredCategories: [undefined, 'jacket'] },
  });
  assert.equal(blankBadges.occasionBadge, null);
  assert.equal(blankBadges.seasonBadge, null);
  assert.deepEqual(blankBadges.avoidBadges, ['BLACK']);
  assert.deepEqual(blankBadges.requiredBadges, ['JACKET']);
  assert.equal(blankBadges.hasAnyBadge, true);

  const activeBadges = getSafeConversationBadges({
    currentOccasion: 'College',
    currentSeason: 'Winter',
    constraints: { avoidColors: ['Black'], requiredCategories: ['Blazer'] },
  });
  assert.equal(activeBadges.occasionBadge, 'OCCASION · COLLEGE');
  assert.equal(activeBadges.seasonBadge, 'SEASON · WINTER');
});

test('14. Silence & unintelligible speech recovery prompts once clearly, distinguishes recoverable vs fatal errors, and resumes continuous listening cleanly', async () => {
  assert.equal(
    VOICE_SILENCE_RECOVERY_MESSAGE,
    "I couldn't hear anything. Please speak clearly and try again."
  );

  // Unintelligible speech errors vs real transport/server errors
  assert.equal(
    isUnintelligibleSpeechError({
      code: 'NO_SPEECH_DETECTED',
      status: 422,
      message: 'No clear speech was detected in the recording.',
    }),
    true
  );
  assert.equal(
    isUnintelligibleSpeechError(new Error('No clear speech was detected. Please try again.')),
    true
  );
  assert.equal(
    isUnintelligibleSpeechError(new Error('Network request timed out')),
    false
  );
  assert.equal(
    isUnintelligibleSpeechError({ status: 500, code: 'SERVER_ERROR', message: 'Internal failure' }),
    false
  );

  // Non-repetition guard across consecutive silent listening cycles
  assert.equal(
    shouldAnnounceSilenceRecovery({ alreadyAnnounced: false, sessionActive: true }),
    true
  );
  assert.equal(
    shouldAnnounceSilenceRecovery({ alreadyAnnounced: true, sessionActive: true }),
    false
  );
  assert.equal(
    shouldAnnounceSilenceRecovery({ alreadyAnnounced: false, sessionActive: false }),
    false
  );

  // Normal pause (< trailingSilenceMs) never triggers false silence discard or utterance commit
  let tracker = createVoiceActivityTracker(1000);
  tracker = advanceVoiceActivityTracker(
    tracker,
    { meteringDb: -18, nowMs: 1200 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  const briefPause = advanceVoiceActivityTracker(
    tracker,
    { meteringDb: -55, nowMs: 1600 },
    DEFAULT_VOICE_VAD_CONFIG
  );
  assert.equal(briefPause.action, 'continue');

  // Verify screen integration wires silence recovery from both idle silence and NO_SPEECH_DETECTED,
  // preserves voiceChatActive on recoverable silence, and resets announcement guard on real speech.
  assert.match(outfitsScreenSource, /recoverFromSilenceOrUnintelligible/);
  assert.match(outfitsScreenSource, /silenceRecoverySpokenRef/);
  assert.match(outfitsScreenSource, /isUnintelligibleSpeechError\(err\)/);
  assert.match(outfitsScreenSource, /discardSilentVoiceClip[\s\S]*?recoverFromSilenceOrUnintelligible\(sessionId\)/);
  assert.match(
    outfitsScreenSource,
    /onTranscriptReady:[\s\S]*?silenceRecoverySpokenRef\.current = false/
  );
});

test('15. Timeout vs silence vs abort classification, VAD noise/early-speech resilience, client abort cleanup, and duplicate-request prevention work cleanly', async () => {
  // Timeout errors must NEVER be misclassified as silence/no-speech or aborted
  const backendTimeoutErr = {
    status: 504,
    code: 'TRANSCRIPTION_TIMEOUT',
    message: 'Voice transcription timed out.',
  };
  const clientTimeoutErr = new Error(
    'Request timed out. Check that the VYBE backend is running on your Wi-Fi network.'
  );
  const abortedErr = { status: 0, code: 'REQUEST_ABORTED', message: 'Request was cancelled.' };

  assert.equal(isTranscriptionTimeoutError(backendTimeoutErr), true);
  assert.equal(isTranscriptionTimeoutError(clientTimeoutErr), true);
  assert.equal(isUnintelligibleSpeechError(backendTimeoutErr), false);
  assert.equal(isUnintelligibleSpeechError(clientTimeoutErr), false);
  assert.equal(isRequestAbortedError(abortedErr), true);
  assert.equal(isTranscriptionTimeoutError(abortedErr), false);
  assert.equal(isUnintelligibleSpeechError(abortedErr), false);
  assert.notEqual(VOICE_TIMEOUT_RECOVERY_MESSAGE, VOICE_SILENCE_RECOVERY_MESSAGE);
  assert.equal(MAX_CONSECUTIVE_TIMEOUT_RECOVERIES >= 1, true);

  // VAD should ignore single brief transient noise spikes (< 180ms) so clicks don't trigger empty NO_SPEECH_DETECTED uploads
  const tClick = 3_000_000;
  let clickTracker = createVoiceActivityTracker(tClick, DEFAULT_VOICE_VAD_CONFIG);
  for (const offset of [100, 220]) {
    clickTracker = advanceVoiceActivityTracker(
      clickTracker,
      { meteringDb: -56, nowMs: tClick + offset },
      DEFAULT_VOICE_VAD_CONFIG
    ).tracker;
  }
  // Momentary spike lasting only 120ms (500ms -> 620ms) then quiet at 740ms resets candidate without setting hasSpeech
  clickTracker = advanceVoiceActivityTracker(
    clickTracker,
    { meteringDb: -22, nowMs: tClick + 500 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  clickTracker = advanceVoiceActivityTracker(
    clickTracker,
    { meteringDb: -24, nowMs: tClick + 620 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  assert.equal(clickTracker.hasSpeech, false);
  clickTracker = advanceVoiceActivityTracker(
    clickTracker,
    { meteringDb: -56, nowMs: tClick + 740 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  assert.equal(clickTracker.hasSpeech, false);
  assert.equal(clickTracker.speechCandidateStartedAtMs, null);

  // Early speech inside the opening 300ms baseline window must not raise speechThresholdDb high enough to clip normal -24 dBFS speech
  const tEarly = 4_000_000;
  let earlyTracker = createVoiceActivityTracker(tEarly, DEFAULT_VOICE_VAD_CONFIG);
  earlyTracker = advanceVoiceActivityTracker(
    earlyTracker,
    { meteringDb: -52, nowMs: tEarly + 100 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  earlyTracker = advanceVoiceActivityTracker(
    earlyTracker,
    { meteringDb: -16, nowMs: tEarly + 220 },
    DEFAULT_VOICE_VAD_CONFIG
  ).tracker;
  assert.ok(earlyTracker.speechThresholdDb < -24);

  // Verify frontend API timeout (> backend 25s timeout) and screen recovery/cancel/duplicate-upload guards
  assert.match(vybeApiSource, /timeoutMs:\s*32000/);
  assert.equal(/Shopping request was cancelled\./.test(vybeApiSource), false);
  assert.match(outfitsScreenSource, /transcriptionAbortControllerRef/);
  assert.match(outfitsScreenSource, /inFlightTranscriptionRef/);
  assert.match(outfitsScreenSource, /isTranscriptionTimeoutError\(err\)/);
  assert.match(outfitsScreenSource, /recoverFromTranscriptionTimeout\(sessionId\)/);
  assert.match(outfitsScreenSource, /isRequestAbortedError\(err\)/);
});

test('16. Provider 503 unavailability triggers provider-busy message (never silence), keeps Voice Chat active, guards duplicate uploads, and re-arms listening after TTS echo guard', () => {
  assert.equal(
    VOICE_PROVIDER_UNAVAILABLE_MESSAGE,
    'Voice service is busy right now. Please try again in a moment.'
  );
  assert.notEqual(VOICE_PROVIDER_UNAVAILABLE_MESSAGE, VOICE_SILENCE_RECOVERY_MESSAGE);
  assert.equal(MAX_CONSECUTIVE_PROVIDER_UNAVAILABLE_RECOVERIES >= 2, true);

  const unavailable503 = {
    status: 503,
    code: 'TRANSCRIPTION_PROVIDER_UNAVAILABLE',
    message: VOICE_PROVIDER_UNAVAILABLE_MESSAGE,
  };
  const upstream502 = {
    status: 502,
    code: 'TRANSCRIPTION_PROVIDER_HTTP_ERROR',
    message: 'Voice transcription service returned an upstream error.',
  };
  const notConfigured503 = {
    status: 503,
    code: 'TRANSCRIPTION_NOT_CONFIGURED',
    message: 'Voice transcription is not configured on this server.',
  };

  assert.equal(isProviderUnavailableError(unavailable503), true);
  assert.equal(isProviderUnavailableError(upstream502), true);
  assert.equal(isProviderUnavailableError(notConfigured503), false);
  assert.equal(isUnintelligibleSpeechError(unavailable503), false);
  assert.equal(isTranscriptionTimeoutError(unavailable503), false);
  assert.equal(isRequestAbortedError(unavailable503), false);

  // Stylist screen handles provider unavailability without ending voiceChatActive or showing silence prompt
  assert.match(outfitsScreenSource, /isProviderUnavailableError\(err\)/);
  assert.match(outfitsScreenSource, /recoverFromProviderUnavailable\(sessionId\)/);
  assert.match(outfitsScreenSource, /providerUnavailableSpokenRef/);
  assert.match(outfitsScreenSource, /consecutiveProviderUnavailableRef/);
  assert.match(
    outfitsScreenSource,
    /recordingPhaseRef\.current !== 'recording'\s*\|\|\s*inFlightTranscriptionRef\.current/
  );
  assert.match(
    outfitsScreenSource,
    /recoverVoiceListeningPrompt[\s\S]*?speakStylistReply[\s\S]*?scheduleContinuousRearm\(sessionId\)/
  );
});

test('17. Continuous Voice Chat guards focus reload and Alert modals, preserves location input fallback, and keeps auto-rearm active', () => {
  assert.match(
    outfitsScreenSource,
    /if\s*\(\s*!voiceChatActiveRef\.current\s*\)\s*\{\s*void\s+loadActiveConversation\(\)\s*;/
  );
  assert.match(
    outfitsScreenSource,
    /weatherLocationRef\.current[\s\S]*?weatherLocationInput[\s\S]*?\.trim\(\)\s*\|\|\s*null/
  );
  assert.match(
    outfitsScreenSource,
    /if\s*\(\s*!voiceChatActiveRef\.current\s*\)\s*\{\s*setStudioToast\(\{\s*variant:\s*'error',\s*title:\s*'Assistant Unavailable'/
  );
  assert.doesNotMatch(outfitsScreenSource, /Alert\.alert\(/);
  assert.match(
    outfitsScreenSource,
    /speakStylistReply[\s\S]*?scheduleContinuousRearm\(sessionId\)/
  );
});

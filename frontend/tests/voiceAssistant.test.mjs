import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MAX_VOICE_AUDIO_BYTES,
  MAX_VOICE_RECORDING_MS,
  MIN_VOICE_RECORDING_MS,
  formatRecordingDuration,
  inferAudioMimeTypeFromUri,
  runVoiceTranscriptionFlow,
  speakStylistReply,
  validateRecordedAudioClip,
  validateRecordedAudioSize,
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
  assert.match(outfitsScreenSource, /useAudioRecorder\(RecordingPresets\.HIGH_QUALITY\)/);
  assert.match(outfitsScreenSource, /useAudioRecorderState\(audioRecorder/);
  assert.match(outfitsScreenSource, /requestRecordingPermissionsAsync/);
  assert.match(outfitsScreenSource, /!permission\?\.granted/);
  assert.match(outfitsScreenSource, /recordingPhaseRef\.current !== 'idle' \|\|[\s\S]*assistantSubmittingRef\.current/);
  assert.match(outfitsScreenSource, /setAudioModeAsync/);
  assert.match(outfitsScreenSource, /MAX_VOICE_RECORDING_MS/);
  assert.match(outfitsScreenSource, /MIN_VOICE_RECORDING_MS/);
  assert.match(outfitsScreenSource, /tempFile\.delete\(\)/);
  assert.match(outfitsScreenSource, /askAssistantRef\.current\(transcript\)/);
  assert.match(outfitsScreenSource, /handleAskAssistant\(\)/);
  assert.match(outfitsScreenSource, /accessibilityLabel="Styling prompt input"/);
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

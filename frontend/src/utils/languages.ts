export type StylistLanguageCode =
  | 'en'
  | 'hi'
  | 'hinglish'
  | 'doi'
  | 'pa'
  | 'ur'
  | 'ta'
  | 'te'
  | 'bn'
  | 'mr';

export type StylistLanguagePreference = 'auto' | StylistLanguageCode;

export interface LanguageOption {
  code: StylistLanguagePreference;
  label: string;
  nativeLabel: string;
  ttsLocaleFallbacks: readonly string[];
  isDogri?: boolean;
  sttNote: string;
}

export const STYLIST_LANGUAGE_OPTIONS: readonly LanguageOption[] = Object.freeze([
  {
    code: 'auto',
    label: 'Auto',
    nativeLabel: 'Auto',
    ttsLocaleFallbacks: ['en-IN', 'en-US'],
    sttNote: 'Auto-detects spoken and typed language.',
  },
  {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    ttsLocaleFallbacks: ['en-IN', 'en-US', 'en-GB', 'en'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    ttsLocaleFallbacks: ['hi-IN', 'hi'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'hinglish',
    label: 'Hinglish',
    nativeLabel: 'Hinglish',
    ttsLocaleFallbacks: ['hi-IN', 'en-IN', 'en'],
    sttNote: 'Supports mixed Hindi + English speech and Roman text.',
  },
  {
    code: 'doi',
    label: 'Dogri',
    nativeLabel: 'डोगरी',
    ttsLocaleFallbacks: ['doi-IN', 'dgo-IN', 'doi', 'dgo'],
    isDogri: true,
    sttNote:
      'Best-effort via Gemini audio; typed Dogri (Devanagari) is always supported.',
  },
  {
    code: 'pa',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    ttsLocaleFallbacks: ['pa-IN', 'pa'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'اردو',
    ttsLocaleFallbacks: ['ur-IN', 'ur-PK', 'ur'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    ttsLocaleFallbacks: ['ta-IN', 'ta'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    ttsLocaleFallbacks: ['te-IN', 'te'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    ttsLocaleFallbacks: ['bn-IN', 'bn-BD', 'bn'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
  {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    ttsLocaleFallbacks: ['mr-IN', 'mr'],
    sttNote: 'Supported via Gemini audio transcription.',
  },
]);

export const getLanguageOption = (
  code?: string | null
): LanguageOption => {
  const norm = String(code || 'auto').trim().toLowerCase();
  const normalized = norm === 'dgo' ? 'doi' : norm;
  return (
    STYLIST_LANGUAGE_OPTIONS.find((opt) => opt.code === normalized) ||
    STYLIST_LANGUAGE_OPTIONS[0]
  );
};

export interface AvailableSpeechVoice {
  identifier?: string;
  language?: string;
  name?: string;
}

export interface ResolvedTtsCapability {
  supported: boolean;
  locale: string | null;
  voiceIdentifier: string | null;
  notice: string | null;
}

/**
 * Resolves an actual installed device TTS voice for the requested language.
 * Never silently substitutes Hindi TTS for Dogri (`doi`/`dgo`).
 */
export const resolveAvailableTtsVoice = (
  languageCode: string | null | undefined,
  availableVoices: AvailableSpeechVoice[] = []
): ResolvedTtsCapability => {
  const option = getLanguageOption(languageCode);
  const effectiveCode = option.code === 'auto' ? 'en' : option.code;
  const targetOption = getLanguageOption(effectiveCode);

  const voices = Array.isArray(availableVoices) ? availableVoices : [];
  for (const desired of targetOption.ttsLocaleFallbacks) {
    const desiredLower = desired.toLowerCase();
    const desiredBase = desiredLower.split('-')[0];
    const matched = voices.find((v) => {
      const vLang = String(v?.language || '').toLowerCase();
      return vLang === desiredLower || vLang.startsWith(`${desiredBase}-`) || vLang === desiredBase;
    });
    if (matched) {
      return {
        supported: true,
        locale: matched.language || desired,
        voiceIdentifier: matched.identifier || null,
        notice: null,
      };
    }
  }

  if (effectiveCode === 'doi') {
    return {
      supported: false,
      locale: null,
      voiceIdentifier: null,
      notice:
        'Dogri voice output is not installed on this device. Written Dogri replies are active.',
    };
  }

  return {
    supported: false,
    locale: null,
    voiceIdentifier: null,
    notice: `${targetOption.label} voice output is unavailable on this device. Showing written reply.`,
  };
};

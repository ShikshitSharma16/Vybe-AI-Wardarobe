/**
 * VYBE Multilingual Language Registry, Detection & Reply Localization Service
 *
 * Supports `auto` + 10 languages (₹0 additional cost, reuses existing Gemini key when available):
 *   en (English), hi (Hindi), hinglish (Hinglish), doi (Dogri), pa (Punjabi),
 *   ur (Urdu), ta (Tamil), te (Telugu), bn (Bengali), mr (Marathi)
 *
 * Dogri (`doi`) is a first-class language written in Devanagari and is explicitly
 * disambiguated from Hindi and Marathi instead of collapsing into Hindi.
 */

export const SUPPORTED_LANGUAGE_CODES = Object.freeze([
  'en',
  'hi',
  'hinglish',
  'doi',
  'pa',
  'ur',
  'ta',
  'te',
  'bn',
  'mr',
]);

export const LANGUAGE_PREFERENCE_VALUES = Object.freeze([
  'auto',
  ...SUPPORTED_LANGUAGE_CODES,
]);

export const LANGUAGE_REGISTRY = Object.freeze({
  en: {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    script: 'Latin',
    ttsLocale: 'en-IN',
    ttsLocaleFallbacks: ['en-IN', 'en-US', 'en-GB', 'en'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  hi: {
    code: 'hi',
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    script: 'Devanagari',
    ttsLocale: 'hi-IN',
    ttsLocaleFallbacks: ['hi-IN', 'hi'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  hinglish: {
    code: 'hinglish',
    label: 'Hinglish',
    nativeLabel: 'Hinglish',
    script: 'Latin',
    ttsLocale: 'hi-IN',
    ttsLocaleFallbacks: ['hi-IN', 'en-IN', 'en'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'fallback_voice',
  },
  doi: {
    code: 'doi',
    label: 'Dogri',
    nativeLabel: 'डोगरी',
    script: 'Devanagari',
    ttsLocale: 'doi-IN',
    ttsLocaleFallbacks: ['doi-IN', 'dgo-IN', 'doi', 'dgo'],
    sttSupport: 'best_effort_gemini_typed_fallback',
    ttsSupport: 'usually_unavailable',
  },
  pa: {
    code: 'pa',
    label: 'Punjabi',
    nativeLabel: 'ਪੰਜਾਬੀ',
    script: 'Gurmukhi',
    ttsLocale: 'pa-IN',
    ttsLocaleFallbacks: ['pa-IN', 'pa'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  ur: {
    code: 'ur',
    label: 'Urdu',
    nativeLabel: 'اردو',
    script: 'Arabic',
    ttsLocale: 'ur-IN',
    ttsLocaleFallbacks: ['ur-IN', 'ur-PK', 'ur'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  ta: {
    code: 'ta',
    label: 'Tamil',
    nativeLabel: 'தமிழ்',
    script: 'Tamil',
    ttsLocale: 'ta-IN',
    ttsLocaleFallbacks: ['ta-IN', 'ta'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  te: {
    code: 'te',
    label: 'Telugu',
    nativeLabel: 'తెలుగు',
    script: 'Telugu',
    ttsLocale: 'te-IN',
    ttsLocaleFallbacks: ['te-IN', 'te'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  bn: {
    code: 'bn',
    label: 'Bengali',
    nativeLabel: 'বাংলা',
    script: 'Bengali',
    ttsLocale: 'bn-IN',
    ttsLocaleFallbacks: ['bn-IN', 'bn-BD', 'bn'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
  mr: {
    code: 'mr',
    label: 'Marathi',
    nativeLabel: 'मराठी',
    script: 'Devanagari',
    ttsLocale: 'mr-IN',
    ttsLocaleFallbacks: ['mr-IN', 'mr'],
    sttSupport: 'gemini_multilingual',
    ttsSupport: 'engine_dependent',
  },
});

export const normalizeLanguagePreference = (raw) => {
  const value = String(raw || '').trim().toLowerCase();
  if (LANGUAGE_PREFERENCE_VALUES.includes(value)) {
    return value;
  }
  return 'auto';
};

export const normalizeLanguageCode = (raw) => {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'dgo') return 'doi';
  if (SUPPORTED_LANGUAGE_CODES.includes(value)) {
    return value;
  }
  return 'en';
};

// Distinctive script Unicode ranges
const SCRIPT_PATTERNS = {
  pa: /[\u0A00-\u0A7F]/g, // Gurmukhi
  ur: /[\u0600-\u06FF]/g, // Arabic/Urdu
  ta: /[\u0B80-\u0BFF]/g, // Tamil
  te: /[\u0C00-\u0C7F]/g, // Telugu
  bn: /[\u0980-\u09FF]/g, // Bengali
  devanagari: /[\u0900-\u097F]/g, // Devanagari (hi, doi, mr)
};

// Distinctive Dogri (डोगरी) Devanagari markers — checked BEFORE Hindi
const DOGRI_DEVANAGARI_MARKERS = [
  'तुस', 'तुंहा', 'अस', 'असां', 'मेरा', 'मेरी', 'मेरे', 'मिगी', 'तुगी',
  'केह्', 'कित्थें', 'इत्थें', 'कन्नै', 'दस्सो', 'दस्सा', 'दस्सना',
  'पानां', 'पाने', 'पैननां', 'पैनने', 'पौना', 'लग्गदा', 'लग्गदी', 'लग्गदे',
  'नेईं', 'नी', 'ऐ', 'हैय', 'ओह्', 'एह्', 'कुस', 'बड्डा', 'छोट्टा',
  'चंगा', 'चंगी', 'सोहणा', 'सोहणी', 'डोगरी', 'वियाह', 'सर्दिए', 'गरमिए',
  'गल्ल', 'बनाओ', 'मदद', 'कम्म', 'घर', 'अज्ज', 'कल्ल', 'जम्मू', 'कपड़े',
  'कपड़ा', 'सुझाव', 'किश', 'होवे', 'चाईदा', 'चाईदी', 'लै', 'देओ',
];

// Distinctive Roman Dogri markers (for typed/transliterated Dogri)
const DOGRI_ROMAN_MARKERS = [
  'tussi', 'tus', 'migi', 'tugi', 'keh', 'kitthe', 'itthe', 'kannai',
  'dasso', 'dassa', 'paana', 'paina', 'laggda', 'laggdi', 'nein',
  'changa', 'sohna', 'sohni', 'dogri', 'viyah', 'sardiye', 'garmiye',
  'ajj', 'kall', 'chaida', 'chaidi', 'jammu', 'kamm', 'gall',
];

// Distinctive Marathi (मराठी) Devanagari markers — checked BEFORE Hindi
const MARATHI_DEVANAGARI_MARKERS = [
  'काय', 'कसं', 'कसे', 'कशी', 'आहे', 'आहेत', 'नाही', 'मला', 'तुला',
  'माझं', 'माझे', 'माझी', 'तुमचं', 'कोणते', 'कोणता', 'घालू', 'घालायचे',
  'करायचं', 'कपडे', 'लग्न', 'ऑफिसला', 'सांगा', 'पाहिजे', 'आज', 'उद्या',
  'थंडी', 'उन्हाळा', 'पाऊस', 'मदत', 'मराठी', 'सुचवा', 'छान',
];

// Hinglish (Roman Hindi + English code-mixed) markers
const HINGLISH_MARKERS = [
  'kya', 'pehnun', 'pehnu', 'pehen', 'pehanna', 'kaise', 'kaisa', 'kaisi',
  'mera', 'mere', 'meri', 'aaj', 'kal', 'mujhe', 'batao', 'bataiye',
  'chahiye', 'shaadi', 'shadi', 'kapde', 'garam', 'thand', 'thandi',
  'barish', 'acha', 'achha', 'nahi', 'haan', 'bhai', 'yaar', 'dikhao',
  'koi', 'aur', 'kuch', 'mein', 'hai', 'hain', 'ho', 'liye', 'wala',
  'wali', 'wale', 'sardi', 'garmi', 'saath', 'rakhna', 'lena', 'karna',
  'karo', 'jaana', 'jana', 'jaunga', 'jaungi', 'pehenna', 'sujhav',
];

const countMatches = (text, markers) => {
  const lower = String(text || '').toLowerCase();
  let count = 0;
  for (const m of markers) {
    if (lower.includes(m.toLowerCase())) {
      count += 1;
    }
  }
  return count;
};

/**
 * Detects language from text with explicit Dogri & Marathi disambiguation from Hindi.
 */
export const detectMessageLanguage = (
  text = '',
  { preferredLanguage = 'auto', previousLanguage = 'en' } = {}
) => {
  const normalizedPref = normalizeLanguagePreference(preferredLanguage);
  if (normalizedPref !== 'auto') {
    return {
      language: normalizedPref,
      confidence: 1.0,
      source: 'manual',
    };
  }

  const clean = String(text || '').trim();
  if (!clean) {
    return {
      language: normalizeLanguageCode(previousLanguage),
      confidence: 0.2,
      source: 'fallback',
    };
  }

  // Non-Devanagari distinct Indian scripts
  for (const code of ['pa', 'ur', 'ta', 'te', 'bn']) {
    const matches = clean.match(SCRIPT_PATTERNS[code]);
    if (matches && matches.length >= 2) {
      return { language: code, confidence: 0.95, source: 'script' };
    }
  }

  // Devanagari disambiguation: Dogri -> Marathi -> Hindi
  const devMatches = clean.match(SCRIPT_PATTERNS.devanagari);
  if (devMatches && devMatches.length >= 2) {
    const dogriHits = countMatches(clean, DOGRI_DEVANAGARI_MARKERS);
    const marathiHits = countMatches(clean, MARATHI_DEVANAGARI_MARKERS);

    // Explicit mention of Dogri always wins
    if (clean.includes('डोगरी') || (dogriHits >= 1 && dogriHits >= marathiHits)) {
      return {
        language: 'doi',
        confidence: dogriHits >= 2 ? 0.9 : 0.72,
        source: 'lexical_devanagari_dogri',
      };
    }
    if (clean.includes('मराठी') || marathiHits >= 2) {
      return {
        language: 'mr',
        confidence: marathiHits >= 2 ? 0.9 : 0.72,
        source: 'lexical_devanagari_marathi',
      };
    }
    return {
      language: 'hi',
      confidence: 0.78,
      source: 'script_devanagari_hindi',
    };
  }

  // Roman script: check Roman Dogri before Hinglish before English
  const tokens = clean.toLowerCase().split(/\s+/).filter(Boolean);
  const romanDogriHits = tokens.filter((t) =>
    DOGRI_ROMAN_MARKERS.includes(t.replace(/[^a-z]/g, ''))
  ).length;
  if (romanDogriHits >= 2 || /\bdogri\b/i.test(clean)) {
    return {
      language: 'doi',
      confidence: 0.76,
      source: 'lexical_roman_dogri',
    };
  }

  const hinglishHits = tokens.filter((t) =>
    HINGLISH_MARKERS.includes(t.replace(/[^a-z]/g, ''))
  ).length;
  if (hinglishHits >= 2 || (hinglishHits === 1 && tokens.length <= 5)) {
    return {
      language: 'hinglish',
      confidence: hinglishHits >= 2 ? 0.86 : 0.65,
      source: 'lexical_hinglish',
    };
  }

  // Short neutral phrases ("ok", "yes", "nice") keep previous conversation language
  if (tokens.length <= 2 && /^[a-z0-9!?.,\s]+$/i.test(clean) && previousLanguage !== 'en') {
    return {
      language: normalizeLanguageCode(previousLanguage),
      confidence: 0.5,
      source: 'continuity',
    };
  }

  return { language: 'en', confidence: 0.8, source: 'default_latin' };
};

// Native fallback reply headers when Gemini translation is unavailable/skipped
const FALLBACK_OUTFIT_INTRO = {
  en: (title) => `Here is a curated look: ${title}.`,
  hi: (title) => `आपके लिए चुना गया आउटफिट: ${title}।`,
  hinglish: (title) => `Aapke liye best outfit suggestion: ${title}.`,
  doi: (title) => `तुंहाड़े आस्तै एह् चंगा आउटफिट सुझाव ऐ: ${title}।`,
  pa: (title) => `ਤੁਹਾਡੇ ਲਈ ਵਧੀਆ ਆਊਟਫਿੱਟ ਸੁਝਾਅ: ${title}।`,
  ur: (title) => `آپ کے لیے منتخب آؤٹ فٹ: ${title}۔`,
  ta: (title) => `உங்களுக்கான சிறந்த உடை பரிந்துரை: ${title}.`,
  te: (title) => `మీ కోసం ఎంపిక చేసిన అవుట్‌ఫిట్: ${title}.`,
  bn: (title) => `আপনার জন্য সেরা আউটফিট সাজেশন: ${title}।`,
  mr: (title) => `तुमच्यासाठी सर्वोत्तम आउटफिट सुचवले आहे: ${title}.`,
};

export const buildFallbackLocalizedReply = (
  languageCode,
  englishReply,
  outfit = null
) => {
  const code = normalizeLanguageCode(languageCode);
  if (code === 'en') return englishReply;
  const title = outfit?.title || outfit?.occasion || 'your outfit';
  const introFn = FALLBACK_OUTFIT_INTRO[code] || FALLBACK_OUTFIT_INTRO.en;
  return introFn(title);
};

let testLocalizationClient = null;

export const setLanguageLocalizationClientForTests = (fn) => {
  testLocalizationClient = typeof fn === 'function' ? fn : null;
};

export const resetLanguageLocalizationClientForTests = () => {
  testLocalizationClient = null;
};

/**
 * Localizes ONLY the conversational assistant reply text into the target language
 * using existing Gemini API (zero new paid APIs), preserving all structured
 * outfit cards, garment IDs, prices, and shopping data untouched.
 */
export const localizeStylistReply = async ({
  reply,
  targetLanguage = 'en',
  outfit = null,
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_AUDIO_MODEL || 'gemini-3.5-flash-lite',
  timeoutMs = 7000,
} = {}) => {
  const code = normalizeLanguageCode(targetLanguage);
  const cleanReply = String(reply || '').trim();
  if (!cleanReply || code === 'en') {
    return { text: cleanReply, language: code, localizedBy: 'passthrough' };
  }

  const meta = LANGUAGE_REGISTRY[code] || LANGUAGE_REGISTRY.en;

  if (testLocalizationClient) {
    try {
      const out = await testLocalizationClient({
        reply: cleanReply,
        targetLanguage: code,
        outfit,
      });
      if (typeof out === 'string' && out.trim()) {
        return { text: out.trim(), language: code, localizedBy: 'test_client' };
      }
    } catch {
      return {
        text: buildFallbackLocalizedReply(code, cleanReply, outfit),
        language: code,
        localizedBy: 'fallback_template',
      };
    }
  }

  const trimmedKey = String(apiKey || '').trim();
  if (!trimmedKey) {
    return {
      text: buildFallbackLocalizedReply(code, cleanReply, outfit),
      language: code,
      localizedBy: 'fallback_template',
    };
  }

  const languageDirective =
    code === 'doi'
      ? 'Respond naturally in authentic Dogri (डोगरी) written in Devanagari script. Use genuine Dogri vocabulary and expressions (e.g. तुस, मिगी, केह्, चंगा, सोहणा, अज्ज, कन्नै, दस्सो, वियाह). Do NOT translate into Hindi or Punjabi.'
      : code === 'hinglish'
        ? 'Respond naturally in conversational Hinglish (Hindi + English mixed in Roman script).'
        : `Respond naturally in ${meta.label} (${meta.nativeLabel}) using ${meta.script} script.`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text:
                `You are VYBE's concise personal fashion stylist. ${languageDirective} ` +
                'Keep the reply short (1–3 crisp sentences). Preserve exact garment names, prices (₹), and occasion context accurately without adding extra commentary or markdown.',
            },
          ],
        },
        contents: [{ role: 'user', parts: [{ text: cleanReply }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 256 },
      }),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    const localized =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || '')
        .join('')
        .trim() || '';
    if (localized) {
      return { text: localized, language: code, localizedBy: 'gemini' };
    }
  } catch {
    // Graceful zero-cost fallback
  } finally {
    clearTimeout(timer);
  }

  return {
    text: buildFallbackLocalizedReply(code, cleanReply, outfit),
    language: code,
    localizedBy: 'fallback_template',
  };
};

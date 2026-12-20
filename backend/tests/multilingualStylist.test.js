import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LANGUAGE_PREFERENCE_VALUES,
  LANGUAGE_REGISTRY,
  SUPPORTED_LANGUAGE_CODES,
  buildFallbackLocalizedReply,
  detectMessageLanguage,
  localizeStylistReply,
  resetLanguageLocalizationClientForTests,
  setLanguageLocalizationClientForTests,
} from '../src/services/languageService.js';
import {
  resetAudioRateLimitsForTests,
  transcribeAudioClip,
} from '../src/services/audioTranscriptionService.js';
import { orchestrateMultiAgentRequest } from '../src/services/multiAgentCoordinator.js';

test('1. Registry defines Auto + all 10 required languages with Dogri as first-class language', () => {
  const expected = ['en', 'hi', 'hinglish', 'doi', 'pa', 'ur', 'ta', 'te', 'bn', 'mr'];
  assert.deepEqual([...SUPPORTED_LANGUAGE_CODES], expected);
  assert.equal(LANGUAGE_PREFERENCE_VALUES[0], 'auto');
  assert.equal(LANGUAGE_PREFERENCE_VALUES.length, 11);
  assert.equal(LANGUAGE_REGISTRY.doi.label, 'Dogri');
  assert.equal(LANGUAGE_REGISTRY.doi.script, 'Devanagari');
  assert.equal(LANGUAGE_REGISTRY.doi.ttsLocale, 'doi-IN');
});

test('2. Automatic language detection classifies all 10 languages accurately without collapsing Dogri into Hindi', () => {
  assert.equal(detectMessageLanguage('Suggest a smart casual office outfit').language, 'en');
  assert.equal(detectMessageLanguage('आज मुझे शादी के लिए क्या पहनना चाहिए?').language, 'hi');
  assert.equal(detectMessageLanguage('Aaj office ke liye kya pehnun bhai?').language, 'hinglish');
  // Dogri in Devanagari MUST classify as `doi`, NOT `hi`
  assert.equal(detectMessageLanguage('तुस मिगी दस्सो अज्ज वियाह आस्तै केह् पानां ऐ?').language, 'doi');
  // Dogri in Roman script MUST classify as `doi`, NOT `hinglish`
  assert.equal(detectMessageLanguage('Tussi migi dasso viyah vaste keh paana').language, 'doi');
  assert.equal(detectMessageLanguage('ਅੱਜ ਮੈਨੂੰ ਵਿਆਹ ਲਈ ਕੀ ਪਾਉਣਾ ਚਾਹੀਦਾ ਹੈ?').language, 'pa');
  assert.equal(detectMessageLanguage('آج مجھے شادی کے لیے کیا پہننا چاہیے؟').language, 'ur');
  assert.equal(detectMessageLanguage('இன்று அலுவலகத்திற்கு என்ன அணிவது?').language, 'ta');
  assert.equal(detectMessageLanguage('ఈరోజు ఆఫీస్‌కు ఏమి వేసుకోవాలి?').language, 'te');
  assert.equal(detectMessageLanguage('আজ অফিসের জন্য কী পরব?').language, 'bn');
  assert.equal(detectMessageLanguage('आज लग्नासाठी कोणते कपडे घालू? मला सांगा').language, 'mr');
});

test('3. Manual language selection overrides automatic detection; short neutral replies preserve continuity', () => {
  const manualOverride = detectMessageLanguage('Suggest a wedding outfit', {
    preferredLanguage: 'doi',
    previousLanguage: 'en',
  });
  assert.equal(manualOverride.language, 'doi');
  assert.equal(manualOverride.source, 'manual');

  const continued = detectMessageLanguage('ok', {
    preferredLanguage: 'auto',
    previousLanguage: 'hinglish',
  });
  assert.equal(continued.language, 'hinglish');
  assert.equal(continued.source, 'continuity');
});

test('4. localizeStylistReply uses client when available and falls back cleanly to authentic Dogri/native template', async () => {
  setLanguageLocalizationClientForTests(async ({ targetLanguage }) => {
    if (targetLanguage === 'doi') {
      return 'तुंहाड़े आस्तै सफेद कमीज़ कन्नै नीली पैंट बड़ी चंगी लग्गदी ऐ।';
    }
    throw new Error('simulated failure');
  });

  try {
    const dogri = await localizeStylistReply({
      reply: 'Pair your White Shirt with Navy Chinos.',
      targetLanguage: 'doi',
      outfit: { title: 'Classic Office Look' },
    });
    assert.equal(dogri.language, 'doi');
    assert.match(dogri.text, /चंगी लग्गदी ऐ/);

    const fallbackTa = await localizeStylistReply({
      reply: 'Pair your White Shirt with Navy Chinos.',
      targetLanguage: 'ta',
      outfit: { title: 'Classic Office Look' },
    });
    assert.equal(fallbackTa.localizedBy, 'fallback_template');
    assert.match(fallbackTa.text, /Classic Office Look/);
  } finally {
    resetLanguageLocalizationClientForTests();
  }

  const dogriFallback = buildFallbackLocalizedReply('doi', 'Wear White Shirt.', {
    title: 'वियाह दा सोहणा जोड़ा',
  });
  assert.match(dogriFallback, /तुंहाड़े आस्तै/);
});

test('5. Multi-agent coordinator preserves structured outfit cards, garment refs, and guidance across Dogri & Hinglish replies', async () => {
  const snapshot = {
    userId: 'user-ml',
    garments: [
      {
        _id: 'g1',
        userId: 'user-ml',
        name: 'White Linen Shirt',
        category: 'Shirt',
        color: 'White',
        fabric: 'Linen',
        imageUrl: 'https://example.com/shirt.jpg',
        seasons: ['All-Season'],
        occasions: ['Office', 'Casual'],
      },
      {
        _id: 'g2',
        userId: 'user-ml',
        name: 'Navy Chinos',
        category: 'Trousers',
        color: 'Navy',
        fabric: 'Cotton',
        imageUrl: 'https://example.com/chinos.jpg',
        seasons: ['All-Season'],
        occasions: ['Office', 'Casual'],
      },
    ],
    wearHistory: [],
    savedOutfits: [],
    categoryCounts: { Shirt: 1, Trousers: 1 },
    unwornGarments: [],
    mostWornGarments: [],
  };

  setLanguageLocalizationClientForTests(async ({ targetLanguage }) =>
    targetLanguage === 'doi'
      ? 'तुंहाड़े ऑफिस आस्तै सफेद शर्ट ते नेवी चिनोज़ बड़ा सोहणा जोड़ा ऐ।'
      : 'Office ke liye White Linen Shirt aur Navy Chinos best rahega.'
  );

  try {
    const res = await orchestrateMultiAgentRequest(
      'user-ml',
      {
        prompt: 'तुस मिगी दस्सो ऑफिस आस्तै केह् पानां ऐ?',
        preferredLanguage: 'auto',
        previousLanguage: 'en',
      },
      {
        loadWardrobeSnapshot: async () => snapshot,
        getOrCreateUserProfile: async () => ({ preferredLanguage: 'auto' }),
        ConversationModel: null,
        runStylistAgent: async () => ({
          reply: 'Pair your White Linen Shirt with Navy Chinos.',
          outfit: {
            title: 'Office Tailored',
            occasion: 'Office',
            items: snapshot.garments.map((g) => ({ garment: g })),
            fabricGuidance: { status: 'good', summary: 'Breathable linen + cotton.' },
            accessoryGuidance: { items: [{ kind: 'watch', label: 'Classic Watch' }] },
            fragranceGuidance: { profile: 'Fresh Woody' },
          },
          alternatives: [],
        }),
      }
    );

    assert.equal(res.detectedLanguage, 'doi');
    assert.equal(res.replyLanguage, 'doi');
    assert.match(res.reply, /सोहणा जोड़ा/);
    assert.ok(res.outfit);
    assert.equal(res.outfit.items.length, 2);
    assert.equal(res.outfit.items[0].garment.imageUrl, 'https://example.com/shirt.jpg');
    assert.ok(res.outfit.fabricGuidance);
    assert.ok(res.outfit.accessoryGuidance);
    assert.ok(res.outfit.fragranceGuidance);
  } finally {
    resetLanguageLocalizationClientForTests();
  }
});

test('6. Audio transcription passes Dogri verbatim directive without collapsing into Hindi', async () => {
  resetAudioRateLimitsForTests();
  let capturedInstruction = '';
  const fakeBuffer = Buffer.alloc(1024, 0x11);

  const res = await transcribeAudioClip({
    userId: 'user-doi',
    audioBuffer: fakeBuffer,
    mimeType: 'audio/m4a',
    preferredLanguage: 'doi',
    clientOverride: {
      generateContent: async (requestBody) => {
        capturedInstruction = requestBody?.system_instruction?.parts?.[0]?.text || '';
        return {
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify({ transcript: 'तुस मिगी दस्सो केह् पानां ऐ' }) },
                ],
              },
            },
          ],
        };
      },
    },
  });

  assert.equal(res.ok, true);
  assert.equal(res.transcript, 'तुस मिगी दस्सो केह् पानां ऐ');
  assert.match(capturedInstruction, /Dogri/i);
  assert.match(capturedInstruction, /do NOT substitute or normalize into Hindi/i);
});

test('7. Switching between Hindi, Hinglish, English, and Dogri works automatically and ignores stale profile language', async () => {
  const snapshot = {
    userId: 'user-switch',
    garments: [
      { _id: 'g1', name: 'White Shirt', category: 'Shirt', color: 'White', imageUrl: 'https://example.com/s.jpg' },
      { _id: 'g2', name: 'Navy Chinos', category: 'Trousers', color: 'Navy', imageUrl: 'https://example.com/c.jpg' },
    ],
    wearHistory: [],
    savedOutfits: [],
    categoryCounts: { Shirt: 1, Trousers: 1 },
    unwornGarments: [],
    mostWornGarments: [],
  };

  setLanguageLocalizationClientForTests(async ({ targetLanguage }) => `[${targetLanguage}] ok`);
  try {
    const turns = [
      { prompt: 'आज ऑफिस के लिए क्या पहनूं?', expected: 'hi' },
      { prompt: 'Aaj office ke liye kya pehnun bhai?', expected: 'hinglish' },
      { prompt: 'Suggest a smart casual office outfit', expected: 'en' },
      { prompt: 'तुस मिगी दस्सो अज्ज वियाह आस्तै केह् पानां ऐ?', expected: 'doi' },
    ];

    let prev = 'en';
    for (const turn of turns) {
      const res = await orchestrateMultiAgentRequest(
        'user-switch',
        { prompt: turn.prompt, previousLanguage: prev },
        {
          loadWardrobeSnapshot: async () => snapshot,
          // Even if a legacy profile has a saved manual language, auto-detection runs
          getOrCreateUserProfile: async () => ({ preferredLanguage: 'en' }),
          ConversationModel: null,
          runStylistAgent: async () => ({
            reply: 'Pair White Shirt with Navy Chinos.',
            outfit: { title: 'Office Look', occasion: 'Office', items: snapshot.garments.map((g) => ({ garment: g })) },
          }),
        }
      );
      assert.equal(res.preferredLanguage, 'auto');
      assert.equal(res.detectedLanguage, turn.expected);
      assert.equal(res.replyLanguage, turn.expected);
      assert.ok(res.outfit);
      prev = res.detectedLanguage;
    }
  } finally {
    resetLanguageLocalizationClientForTests();
  }
});

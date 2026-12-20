import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  STYLIST_LANGUAGE_OPTIONS,
  getLanguageOption,
  resolveAvailableTtsVoice,
} from '../src/utils/languages.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

const readFrontendFile = (relPath) =>
  fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');

test('STYLIST_LANGUAGE_OPTIONS includes Auto and all 10 required languages including Dogri', () => {
  const codes = STYLIST_LANGUAGE_OPTIONS.map((o) => o.code);
  assert.deepEqual(codes, [
    'auto',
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
  assert.equal(getLanguageOption('doi').label, 'Dogri');
  assert.equal(getLanguageOption('dgo').code, 'doi');
});

test('resolveAvailableTtsVoice matches installed device voices and NEVER substitutes Hindi for Dogri', () => {
  const voicesWithoutDogri = [
    { identifier: 'en-in-1', language: 'en-IN', name: 'English India' },
    { identifier: 'hi-in-1', language: 'hi-IN', name: 'Hindi India' },
    { identifier: 'ta-in-1', language: 'ta-IN', name: 'Tamil India' },
  ];

  const enRes = resolveAvailableTtsVoice('en', voicesWithoutDogri);
  assert.equal(enRes.supported, true);
  assert.equal(enRes.locale, 'en-IN');

  const hiRes = resolveAvailableTtsVoice('hi', voicesWithoutDogri);
  assert.equal(hiRes.supported, true);
  assert.equal(hiRes.locale, 'hi-IN');

  const doiRes = resolveAvailableTtsVoice('doi', voicesWithoutDogri);
  assert.equal(doiRes.supported, false);
  assert.equal(doiRes.locale, null);
  assert.match(doiRes.notice, /Dogri voice output is not installed/i);

  const voicesWithDogri = [
    ...voicesWithoutDogri,
    { identifier: 'doi-in-1', language: 'doi-IN', name: 'Dogri India' },
  ];
  const doiSupported = resolveAvailableTtsVoice('doi', voicesWithDogri);
  assert.equal(doiSupported.supported, true);
  assert.equal(doiSupported.locale, 'doi-IN');
});

test('OutfitsAssistantComposer and outfits.tsx remove manual language selector and keep auto-detection + TTS checks', () => {
  const composer = readFrontendFile('src/components/vybe/OutfitsAssistantComposer.tsx');
  assert.equal(/STYLIST_LANGUAGE_OPTIONS/.test(composer), false);
  assert.equal(/ACTIVE ·/.test(composer), false);
  assert.equal(/onSelectLanguage/.test(composer), false);
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(composer), false);

  const outfits = readFrontendFile('src/app/(tabs)/outfits.tsx');
  assert.equal(/handleSelectLanguage/.test(outfits), false);
  assert.equal(/onSelectLanguage/.test(outfits), false);
  assert.match(outfits, /getAvailableVoicesAsync/);
  assert.match(outfits, /resolveAvailableTtsVoice/);
  assert.match(outfits, /preferredLanguage:\s*'auto'/);
  assert.match(outfits, /<OutfitsAssistantThread/);
});

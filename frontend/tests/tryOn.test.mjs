import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BUILTIN_STUDIO_MODELS,
  buildTryOnContextKey,
  consumePendingTryOnSeed,
  mapTryOnErrorMessage,
  setPendingTryOnSeed,
  validatePersonalTryOnSelection,
} from '../src/utils/tryOn.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');

test('1. Built-in studio model assets exist cleanly on disk and seed transfer consumes once', () => {
  assert.equal(BUILTIN_STUDIO_MODELS.length, 2);
  assert.ok(
    fs.existsSync(resolve(frontendRoot, 'assets/tryon-models/model-woman-studio.jpg'))
  );
  assert.ok(
    fs.existsSync(resolve(frontendRoot, 'assets/tryon-models/model-man-studio.jpg'))
  );

  setPendingTryOnSeed(
    {
      title: 'Evening Casual',
      occasion: 'Casual',
      score: 92,
      explanation: 'Balanced look',
      source: 'rule-engine',
      combinationKey: 'c1',
      items: [
        {
          slot: 'top',
          garment: {
            _id: 'g1',
            name: 'White Shirt',
            category: 'Shirt',
            color: 'White',
            imageUrl: 'https://cdn.example.com/1.jpg',
            wearCount: 0,
            lastWornAt: null,
          },
        },
        {
          slot: 'bottom',
          garment: {
            _id: 'g2',
            name: 'Navy Trousers',
            category: 'Trousers',
            color: 'Navy',
            imageUrl: 'https://cdn.example.com/2.jpg',
            wearCount: 0,
            lastWornAt: null,
          },
        },
      ],
      missingItems: [],
    },
    'Bengaluru'
  );

  const seed = consumePendingTryOnSeed();
  assert.ok(seed);
  assert.equal(seed.title, 'Evening Casual');
  assert.deepEqual(seed.garmentIds, ['g1', 'g2']);
  assert.equal(seed.location, 'Bengaluru');
  assert.equal(consumePendingTryOnSeed(), null);
});

test('2. Personal full-body photo validator rejects oversized, invalid MIME, and undersized images cleanly', () => {
  assert.equal(validatePersonalTryOnSelection({ uri: '' }).ok, false);
  assert.equal(
    validatePersonalTryOnSelection({
      uri: 'file:///photo.gif',
      mimeType: 'image/gif',
    }).ok,
    false
  );
  assert.equal(
    validatePersonalTryOnSelection({
      uri: 'file:///photo.jpg',
      mimeType: 'image/jpeg',
      fileSize: 6 * 1024 * 1024,
    }).ok,
    false
  );
  assert.equal(
    validatePersonalTryOnSelection({
      uri: 'file:///photo.jpg',
      mimeType: 'image/jpeg',
      fileSize: 200 * 1024,
      width: 180,
      height: 240,
    }).ok,
    false
  );
  assert.equal(
    validatePersonalTryOnSelection({
      uri: 'file:///photo.jpg',
      mimeType: 'image/jpeg',
      fileSize: 450 * 1024,
      width: 720,
      height: 1280,
    }).ok,
    true
  );
});

test('3. Context key prevents stale previews across model swaps and garment edits, and error mapper stays helpful', () => {
  const keyA = buildTryOnContextKey({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    personalPhotoUri: null,
    garmentIds: ['g1', 'g2'],
  });
  const keyB = buildTryOnContextKey({
    modelType: 'builtin',
    builtinModelId: 'studio-man',
    personalPhotoUri: null,
    garmentIds: ['g1', 'g2'],
  });
  const keyAdded = buildTryOnContextKey({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    personalPhotoUri: null,
    garmentIds: ['g1', 'g2', 'g3'],
  });

  assert.notEqual(keyA, keyB);
  assert.notEqual(keyA, keyAdded);

  assert.match(
    mapTryOnErrorMessage({ code: 'TRYON_CONSENT_REQUIRED' }),
    /consent/i
  );
  assert.match(
    mapTryOnErrorMessage({ code: 'TRYON_PROVIDER_NOT_CONFIGURED' }),
    /WEARO_API_KEY/
  );
  assert.match(
    mapTryOnErrorMessage({ code: 'TRYON_INSUFFICIENT_CREDITS' }),
    /credits/i
  );
  assert.match(
    mapTryOnErrorMessage({ code: 'TRYON_PROVIDER_AUTH_ERROR' }),
    /authentication/i
  );
  assert.match(
    mapTryOnErrorMessage({ code: 'TRYON_TIMEOUT' }),
    /timed out/i
  );
});

test('4. Try-On Studio screens, 4-group completion panel, consent checks, and Outfits card wiring are complete', () => {
  const tryOnScreenSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/tryon.tsx'),
    'utf8'
  );
  const panelSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/TryOnCompletionPanel.tsx'),
    'utf8'
  );
  const cardSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  const outfitsSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/outfits.tsx'),
    'utf8'
  );

  // Entry point from OutfitRecommendationCard & outfits.tsx
  assert.match(cardSource, /onTryOn/);
  assert.match(cardSource, /Try On/);
  assert.match(outfitsSource, /openTryOnStudio/);
  assert.match(outfitsSource, /router\.push\('\/tryon'\)/);

  // Stale preview guard, consent checkboxes, delete controls, responsive layout
  assert.match(tryOnScreenSource, /validPreviewUri/);
  assert.match(tryOnScreenSource, /!photoConsentGranted \|\| !fitDisclaimerAccepted/);
  assert.match(tryOnScreenSource, /handleDeletePersonalPhoto/);
  assert.match(tryOnScreenSource, /handleDeletePreviewOrJob/);
  assert.match(tryOnScreenSource, /AI VIRTUAL TRY-ON PREVIEW/);
  assert.match(tryOnScreenSource, /VybeBreakpoints\.tablet/);

  // 4-group Myntra-style panel with SerpApi ShoppingMissingItemRow
  assert.match(panelSource, /A · IN THIS LOOK/);
  assert.match(panelSource, /B · AVAILABLE IN YOUR WARDROBE/);
  assert.match(panelSource, /C · MISSING ESSENTIALS/);
  assert.match(panelSource, /D · OPTIONAL ADDITIONS/);
  assert.match(panelSource, /ShoppingMissingItemRow/);

  // Fixed top safe-area bar + single-inset bottom ScreenContainer (no double insets)
  assert.match(tryOnScreenSource, /useSafeAreaInsets/);
  assert.match(tryOnScreenSource, /fixedTopBar/);
  assert.match(tryOnScreenSource, /edges=\{\['bottom'\]\}/);

  // Duplicate submission protection & >=150s long-running Wearo polling deadline
  assert.match(tryOnScreenSource, /generatingRef\.current/);
  assert.match(tryOnScreenSource, /Date\.now\(\) \+ 210_000/);

  // Multipart upload uses expo-file-system File / File.downloadFileAsync (no raw { uri, name, type } FormDataPart)
  const vybeApiSource = fs.readFileSync(
    resolve(frontendRoot, 'src/services/vybeApi.ts'),
    'utf8'
  );
  assert.match(vybeApiSource, /File\.downloadFileAsync/);
  assert.match(vybeApiSource, /new File\(payload\.personImageUri\)/);
  assert.doesNotMatch(vybeApiSource, /uri:\s*payload\.personImageUri/);
});

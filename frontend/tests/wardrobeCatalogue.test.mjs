import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  resolveFrontendCategoryFraming,
  resolveGarmentCatalogueDisplay,
} from '../src/utils/cataloguePresentation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

test('resolveFrontendCategoryFraming maps garment categories to fashion-catalogue framing', () => {
  assert.equal(resolveFrontendCategoryFraming('T-shirt').framing, 'upper_body');
  assert.equal(resolveFrontendCategoryFraming('T-shirt').contentPosition, 'top');
  assert.equal(resolveFrontendCategoryFraming('Trousers').framing, 'lower_body');
  assert.equal(resolveFrontendCategoryFraming('Shorts').framing, 'waist_to_knee');
  assert.equal(resolveFrontendCategoryFraming('Hoodie').framing, 'three_quarter');
  assert.equal(resolveFrontendCategoryFraming('Shoes').framing, 'footwear');
  assert.equal(resolveFrontendCategoryFraming('Shoes').aspectRatio, 4 / 3);
});

test('resolveGarmentCatalogueDisplay prefers model-worn image when ready, supports Original toggle, and falls back on unavailable/failed', () => {
  const readyGarment = {
    _id: '1',
    name: 'White Oxford Shirt',
    category: 'Shirt',
    color: 'White',
    imageUrl: 'https://cdn.example.com/orig.jpg',
    catalogueImageUrl: 'https://cdn.example.com/model.jpg',
    cataloguePresentationStatus: 'ready',
    wearCount: 2,
    lastWornAt: null,
  };

  const defaultDisplay = resolveGarmentCatalogueDisplay(readyGarment, false);
  assert.equal(defaultDisplay.isModelWorn, true);
  assert.equal(defaultDisplay.displayUri, 'https://cdn.example.com/model.jpg');

  const originalToggle = resolveGarmentCatalogueDisplay(readyGarment, true);
  assert.equal(originalToggle.isModelWorn, false);
  assert.equal(originalToggle.displayUri, 'https://cdn.example.com/orig.jpg');

  const fallbackDisplay = resolveGarmentCatalogueDisplay(
    { ...readyGarment, cataloguePresentationStatus: 'unavailable', catalogueImageUrl: null },
    false
  );
  assert.equal(fallbackDisplay.isModelWorn, false);
  assert.equal(fallbackDisplay.isUnavailable, true);
  assert.equal(fallbackDisplay.displayUri, 'https://cdn.example.com/orig.jpg');
});

test('Wardrobe catalogue UI components preserve design-system invariants and Model/Original toggle', () => {
  const cardSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src', 'components', 'vybe', 'GarmentCard.tsx'),
    'utf8'
  );
  const detailSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src', 'app', 'garment', '[id].tsx'),
    'utf8'
  );

  const wardrobeSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src', 'app', '(tabs)', 'wardrobe.tsx'),
    'utf8'
  );

  assert.match(cardSrc, /resolveGarmentCatalogueDisplay/);
  assert.match(cardSrc, /contentPosition/);
  assert.match(cardSrc, /onLoad=\{handleImageLoad\}/);
  assert.match(cardSrc, /aspectRatio:\s*effectiveAspectRatio/);
  assert.doesNotMatch(cardSrc, /#[0-9a-fA-F]{3,8}\b/);
  assert.match(wardrobeSrc, /My Wardrobe/);
  assert.match(wardrobeSrc, /Your pieces\. Your style\./);
  assert.match(wardrobeSrc, /categoryChipsRow/);
  assert.match(wardrobeSrc, /masonryColumns/);
  assert.match(wardrobeSrc, /masonryBoard/);
  assert.match(wardrobeSrc, /VybeColors\.canvasWarm/);
  assert.match(wardrobeSrc, /VybeColors\.atelierOlive/);
  assert.doesNotMatch(wardrobeSrc, /#[0-9a-fA-F]{3,8}\b/);
  assert.match(detailSrc, /Model View/);
  assert.match(detailSrc, /Original Photo/);
  assert.match(detailSrc, /Retry Model View/);
});

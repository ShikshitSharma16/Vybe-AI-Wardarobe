import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildTryOnContextKey,
  getTryOnSession,
  isCategorySupportedByWearo,
  isValidHttpsProductUrl,
  patchTryOnSession,
  resetTryOnSession,
} from '../src/utils/tryOn.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

const readFrontendFile = (relPath) =>
  fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');

test('persistent session store retains photo/model, latest result, and unowned items until explicit reset', () => {
  resetTryOnSession();
  patchTryOnSession({
    modelType: 'personal',
    personalPhotoUri: 'file:///user/portrait.jpg',
    photoConsentGranted: true,
    fitDisclaimerAccepted: true,
    selectedGarmentIds: ['g1'],
    latestResultUri: 'https://api.example.com/result.jpg',
    unownedItems: [
      {
        tempId: 'temp-1',
        name: 'Navy Blazer',
        category: 'Jacket',
        color: 'Navy',
        imageUrl: 'https://cdn.example.com/blazer.jpg',
        ownership: 'unowned',
      },
    ],
  });

  // Switch outfit without losing base photo or previous successful result
  patchTryOnSession({ selectedGarmentIds: ['g2', 'g3'] });
  const afterSwitch = getTryOnSession();
  assert.equal(afterSwitch.personalPhotoUri, 'file:///user/portrait.jpg');
  assert.equal(afterSwitch.latestResultUri, 'https://api.example.com/result.jpg');
  assert.equal(afterSwitch.unownedItems.length, 1);

  // Explicit reset clears session completely
  const afterReset = resetTryOnSession();
  assert.equal(afterReset.modelType, 'builtin');
  assert.equal(afterReset.personalPhotoUri, null);
  assert.equal(afterReset.latestResultUri, null);
  assert.equal(afterReset.unownedItems.length, 0);
});

test('category support check distinguishes Wearo-supported clothing from unsupported accessories', () => {
  assert.equal(isCategorySupportedByWearo('Shirt'), true);
  assert.equal(isCategorySupportedByWearo('Jacket'), true);
  assert.equal(isCategorySupportedByWearo('Trousers'), true);
  assert.equal(isCategorySupportedByWearo('Tie'), false);
  assert.equal(isCategorySupportedByWearo('Watch'), false);
  assert.equal(isCategorySupportedByWearo('Pocket Square'), false);
  assert.equal(isCategorySupportedByWearo('Shoes'), false);
});

test('context key includes unowned items and URL validator accepts https only', () => {
  const k1 = buildTryOnContextKey({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    personalPhotoUri: null,
    garmentIds: ['g1'],
    unownedItemIds: ['u1'],
  });
  const k2 = buildTryOnContextKey({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    personalPhotoUri: null,
    garmentIds: ['g1'],
    unownedItemIds: ['u2'],
  });
  assert.notEqual(k1, k2);
  assert.equal(isValidHttpsProductUrl('https://cdn.example.com/a.jpg'), true);
  assert.equal(isValidHttpsProductUrl('http://cdn.example.com/a.jpg'), false);
});

test('tryon.tsx wires persistent session, original/result toggle, unowned items, wishlist, and design tokens', () => {
  const src = readFrontendFile('src/app/tryon.tsx');
  assert.match(src, /getTryOnSession\(\)/);
  assert.match(src, /patchTryOnSession\(/);
  assert.match(src, /Try-On Result/);
  assert.match(src, /Original Photo/);
  assert.match(src, /NOT IN WARDROBE/);
  assert.match(src, /Save Wishlist/);
  assert.match(src, /Find Similar/);
  assert.match(src, /Add Unowned Item/);
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(src), false);
  assert.equal(/\bAlert\.alert\b/.test(src), false);
});

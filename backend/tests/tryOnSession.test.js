import test from 'node:test';
import assert from 'node:assert/strict';

import { parseAndValidateUnownedItems } from '../src/controllers/tryOnController.js';
import { validateTryOnGenerationInputs } from '../src/services/virtualTryOnService.js';

test('1. parseAndValidateUnownedItems accepts valid public https temporary items without creating DB records', () => {
  const res = parseAndValidateUnownedItems(
    JSON.stringify([
      {
        tempId: 'temp-blazer-1',
        name: 'Navy Wool Blazer',
        category: 'Blazer',
        color: 'Navy',
        imageUrl: 'https://cdn.example.com/blazer.jpg',
      },
      {
        tempId: 'temp-tie-1',
        name: 'Silk Burgundy Tie',
        category: 'Tie',
        color: 'Burgundy',
        imageUrl: 'https://cdn.example.com/tie.jpg',
      },
    ])
  );

  assert.equal(res.ok, true);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].ownership, 'unowned');
  assert.equal(res.items[0].isTemporary, true);
});

test('2. parseAndValidateUnownedItems rejects http, file, localhost, private IP, missing fields, and >10 items', () => {
  assert.equal(
    parseAndValidateUnownedItems([{ name: 'Shirt', category: 'Shirt', imageUrl: 'http://example.com/s.jpg' }]).ok,
    false
  );
  assert.equal(
    parseAndValidateUnownedItems([{ name: 'Shirt', category: 'Shirt', imageUrl: 'file:///local/s.jpg' }]).ok,
    false
  );
  assert.equal(
    parseAndValidateUnownedItems([{ name: 'Shirt', category: 'Shirt', imageUrl: 'https://localhost/s.jpg' }]).ok,
    false
  );
  assert.equal(
    parseAndValidateUnownedItems([{ name: 'Shirt', category: 'Shirt', imageUrl: 'https://192.168.1.10/s.jpg' }]).ok,
    false
  );
  assert.equal(
    parseAndValidateUnownedItems([{ name: '', category: 'Shirt', imageUrl: 'https://cdn.example.com/s.jpg' }]).ok,
    false
  );
  const eleven = Array.from({ length: 11 }, (_, i) => ({
    name: `Item ${i}`,
    category: 'Shirt',
    imageUrl: 'https://cdn.example.com/s.jpg',
  }));
  assert.equal(parseAndValidateUnownedItems(eleven).ok, false);
});

test('3. Mixed owned + unowned outfit separates Wearo-supported clothing from unsupported accessories honestly', () => {
  const mixed = [
    { _id: 'owned-1', name: 'White Oxford Shirt', category: 'Shirt', imageUrl: 'https://cdn.example.com/shirt.jpg' },
    { _id: 'temp-1', name: 'Navy Blazer', category: 'Blazer', imageUrl: 'https://cdn.example.com/blazer.jpg', ownership: 'unowned' },
    { _id: 'temp-2', name: 'Silk Tie', category: 'Tie', imageUrl: 'https://cdn.example.com/tie.jpg', ownership: 'unowned' },
    { _id: 'temp-3', name: 'Classic Watch', category: 'Watch', imageUrl: 'https://cdn.example.com/watch.jpg', ownership: 'unowned' },
  ];

  const validation = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-man',
    selectedGarments: mixed,
    photoConsentGranted: true,
    fitDisclaimerAccepted: true,
  });

  assert.equal(validation.ok, true);
  assert.equal(validation.supportedItems.length, 2);
  assert.equal(validation.unsupportedItems.length, 2);
  assert.ok(validation.unsupportedItems.some((i) => i.name === 'Silk Tie'));
  assert.ok(validation.unsupportedItems.some((i) => i.name === 'Classic Watch'));
});

test('4. Unsupported-only unowned accessories are honestly rejected instead of faking a render', () => {
  const validation = validateTryOnGenerationInputs({
    modelType: 'builtin',
    builtinModelId: 'studio-woman',
    selectedGarments: [
      { _id: 'temp-tie', name: 'Silk Tie', category: 'Tie', imageUrl: 'https://cdn.example.com/tie.jpg' },
    ],
    photoConsentGranted: true,
    fitDisclaimerAccepted: true,
  });

  assert.equal(validation.ok, false);
  assert.ok(validation.unsupportedItems.length === 1);
});

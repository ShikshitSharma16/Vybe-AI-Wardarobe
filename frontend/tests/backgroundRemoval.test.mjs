import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('cataloguePresentation detects removebg-bd and legacy rembg transparent cutouts', () => {
  const src = fs.readFileSync(
    path.join(rootDir, 'src/utils/cataloguePresentation.ts'),
    'utf8'
  );
  assert.match(src, /providerKey === 'removebg-bd'/);
  assert.match(src, /startsWith\('rembg-'\)/);
  assert.match(src, /isCutout/);
  assert.match(src, /contentFit:\s*isCutout\s*\?\s*\('contain'/);
});

test('GarmentCard renders transparent cutouts with contain fit and centered framing', () => {
  const src = fs.readFileSync(
    path.join(rootDir, 'src/components/vybe/GarmentCard.tsx'),
    'utf8'
  );
  assert.match(src, /contentFit=\{catalogue\.isCutout\s*\?\s*'contain'\s*:\s*'cover'\}/);
  assert.match(src, /contentPosition=\{catalogue\.isCutout\s*\?\s*'center'/);
});

test('Garment detail screen preserves transparent cutouts with contain fit', () => {
  const src = fs.readFileSync(
    path.join(rootDir, 'src/app/garment/[id].tsx'),
    'utf8'
  );
  assert.match(src, /!catalogueDisplay\?\.isCutout\s*\?\s*'cover'\s*:\s*'contain'/);
});

test('Garment type exposes optional catalogueProvider metadata', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/types/vybe.ts'), 'utf8');
  assert.match(src, /catalogueProvider\?:\s*string\s*\|\s*null;/);
});

test('OutfitRecommendationCard, history, and TryOnCompletionPanel use resolveGarmentCatalogueDisplay instead of raw imageUrl', () => {
  for (const rel of [
    'src/components/vybe/OutfitRecommendationCard.tsx',
    'src/app/history.tsx',
    'src/components/vybe/TryOnCompletionPanel.tsx',
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.match(src, /resolveGarmentCatalogueDisplay/);
    assert.doesNotMatch(src, /item\.garment\.imageUrl/);
    assert.doesNotMatch(src, /g\.imageUrl/);
  }
});

test('formatGarmentDisplayName normalizes typos, spacing, and avoids duplicate category/color lines', async () => {
  const { formatGarmentDisplayName } = await import(
    '../src/utils/cataloguePresentation.ts'
  );
  assert.equal(formatGarmentDisplayName({ name: 'Blue Tshirt', category: 'T-shirt', color: 'Blue' }), 'Blue T-shirt');
  assert.equal(formatGarmentDisplayName({ name: 'Brown Washed Hoddie', category: 'Hoodie', color: 'Brown' }), 'Brown Washed Hoodie');
  assert.equal(formatGarmentDisplayName({ name: 'Bkack Formal Trousers', category: 'Trousers', color: 'Black' }), 'Black Formal Trousers');
  assert.equal(formatGarmentDisplayName({ name: 'Grey baggy trackpant', category: 'Trackpants', color: 'Grey' }), 'Grey Baggy Trackpants');
});

test('GarmentCard renders uniform 3:4 cards with single display name inside card', () => {
  const src = fs.readFileSync(path.join(rootDir, 'src/components/vybe/GarmentCard.tsx'), 'utf8');
  assert.match(src, /aspectRatio:\s*3\s*\/\s*4/);
  assert.match(src, /formatGarmentDisplayName\(garment\)/);
  assert.doesNotMatch(src, /\{garment\.category\}\s*·\s*\{garment\.color\}/);
});

test('OutfitsAssistantComposer uses unified rounded chat bar without detached label', () => {
  const src = fs.readFileSync(
    path.join(rootDir, 'src/components/vybe/OutfitsAssistantComposer.tsx'),
    'utf8'
  );
  assert.match(src, /styles\.inputBar/);
  assert.match(src, /styles\.sendCircle/);
  assert.doesNotMatch(src, /FOLLOW-UP/);
  assert.doesNotMatch(src, /ASK STYLIST/);
});

test('formatShortOutfitName produces short modern 2-3 word names without awkward adjectives', async () => {
  const { formatShortOutfitName } = await import(
    '../src/utils/cataloguePresentation.ts'
  );
  assert.equal(
    formatShortOutfitName({
      title: 'White T-shirt with Black Trousers',
      occasion: 'casual',
      items: [{ garment: { color: 'White' } }, { garment: { color: 'Black' } }],
    }),
    'Minimal Edit'
  );
  assert.equal(
    formatShortOutfitName({
      title: 'Black Shirt and Blue Jeans Outfit',
      occasion: 'casual',
      items: [{ garment: { color: 'Black' } }, { garment: { color: 'Blue' } }],
    }),
    'Urban Casual'
  );
  assert.equal(
    formatShortOutfitName({
      title: 'Big White Blue Outfit',
      occasion: 'casual',
      items: [{ garment: { color: 'White' } }, { garment: { color: 'Blue' } }],
    }),
    'Clean Classic'
  );
});

test('AI chat bubbles and voice panel have no golden/bronze outline borders', () => {
  const thread = fs.readFileSync(
    path.join(rootDir, 'src/components/vybe/OutfitsAssistantThread.tsx'),
    'utf8'
  );
  const voice = fs.readFileSync(
    path.join(rootDir, 'src/components/vybe/VoiceStylistPanel.tsx'),
    'utf8'
  );
  assert.doesNotMatch(thread, /borderLeftColor:\s*VybeColors\.champagneBronze/);
  assert.doesNotMatch(voice, /borderColor:\s*VybeAlpha\.goldBorder35/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');

test('1. Fabric taxonomy and Belt/Bracelet/Pocket Square categories exist cleanly', () => {
  const vybeSource = fs.readFileSync(
    resolve(frontendRoot, 'src/constants/vybe.ts'),
    'utf8'
  );
  for (const fabric of ['Cotton', 'Linen', 'Wool', 'Silk', 'Denim', 'Unknown']) {
    assert.match(vybeSource, new RegExp(`'${fabric}'`));
  }
  for (const cat of ['Belt', 'Bracelet', 'Pocket Square']) {
    assert.match(vybeSource, new RegExp(`'${cat}'`));
  }
});

test('2. Garment forms wire fabric selector & AI suggestion, and OutfitRecommendationCard renders progressive stylist notes & pairings', () => {
  const addSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/(tabs)/add.tsx'),
    'utf8'
  );
  const editSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/garment/[id].tsx'),
    'utf8'
  );
  const cardSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  const missingRowSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/ShoppingMissingItemRow.tsx'),
    'utf8'
  );

  assert.match(addSource, /GARMENT_FABRICS/);
  assert.match(addSource, /suggestGarmentFabric/);
  assert.match(editSource, /GARMENT_FABRICS/);
  assert.match(editSource, /suggestGarmentFabric/);
  assert.match(cardSource, /Fabric · Accessories · Fragrance/);
  assert.match(cardSource, /fragranceGuidance/);
  assert.match(missingRowSource, /pairsWithSummary/);
});

test('3. Profile screen exposes Fragrance Preferences UI with preferred, avoided, and owned fragrance persistence', () => {
  const vybeSource = fs.readFileSync(
    resolve(frontendRoot, 'src/constants/vybe.ts'),
    'utf8'
  );
  const profileSource = fs.readFileSync(
    resolve(frontendRoot, 'src/app/my-style.tsx'),
    'utf8'
  );

  for (const note of ['Fresh', 'Citrus', 'Woody', 'Aquatic', 'Floral', 'Spicy', 'Amber', 'Other']) {
    assert.match(vybeSource, new RegExp(`'${note}'`));
  }
  assert.match(profileSource, /FRAGRANCE_NOTES/);
  assert.match(profileSource, /PREFERRED NOTES/);
  assert.match(profileSource, /NOTES TO AVOID/);
  assert.match(profileSource, /OWNED FRAGRANCES/);
  assert.match(profileSource, /fragrancePreferences:/);
});

test('4. OutfitRecommendationCard exposes Confirmed/Estimated/Not specified fabric states, accessory Find Products, and Fragrance discovery', () => {
  const cardSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );

  assert.match(cardSource, /Not specified/);
  assert.match(cardSource, /Estimated/);
  assert.match(cardSource, /Confirmed/);
  assert.match(cardSource, /router\.push\(`\/garment\/\$\{gf\.garmentId\}`\)/);
  assert.match(cardSource, /slot: 'fragrance'/);
  assert.match(cardSource, /Owned · /);
});

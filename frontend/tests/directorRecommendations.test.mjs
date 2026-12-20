import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

const readFrontendFile = (relPath) =>
  fs.readFileSync(path.join(FRONTEND_ROOT, relPath), 'utf8');

test('vybe.ts exports quality evaluation, ROI metrics, and pending import types', () => {
  const typesSource = readFrontendFile('src/types/vybe.ts');
  assert.match(typesSource, /export interface GarmentQualityEvaluation/);
  assert.match(typesSource, /export interface GarmentRoiMetrics/);
  assert.match(typesSource, /export interface WardrobeRoiSummary/);
  assert.match(typesSource, /export interface PendingWardrobeImport/);
});

test('vybeApi.ts exposes purchase import and pending import review methods', () => {
  const apiSource = readFrontendFile('src/services/vybeApi.ts');
  assert.match(apiSource, /importPurchaseOrder:\s*\(/);
  assert.match(apiSource, /getPendingWardrobeImports:\s*\(/);
  assert.match(apiSource, /resolvePendingWardrobeImport:\s*\(/);
});

test('garment detail screen renders Quality & Value card without hardcoded colors or Alert.alert', () => {
  const garmentDetail = readFrontendFile('src/app/garment/[id].tsx');
  assert.match(garmentDetail, /QUALITY &amp; VALUE/);
  assert.match(garmentDetail, /Missing \(not penalized\):/);
  assert.match(garmentDetail, /Cost per wear:/);
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(garmentDetail), false);
  assert.equal(/\bAlert\.alert\b/.test(garmentDetail), false);
});

test('shopping-intelligence renders ROI summary and pending imports review cleanly', () => {
  const shopping = readFrontendFile('src/app/shopping-intelligence.tsx');
  assert.match(shopping, /WARDROBE VALUE \(ROI\)/);
  assert.match(shopping, /PENDING IMPORTS/);
  assert.match(shopping, /resolvePendingWardrobeImport/);
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(shopping), false);
  assert.equal(/\bAlert\.alert\b/.test(shopping), false);
});

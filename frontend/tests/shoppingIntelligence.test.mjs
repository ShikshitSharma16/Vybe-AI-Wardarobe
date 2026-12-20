import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

test('Shopping Intelligence screen uses Atelier design tokens and avoids raw inputs/alerts/hardcoded colors', () => {
  const screenPath = path.join(FRONTEND_ROOT, 'src', 'app', 'shopping-intelligence.tsx');
  const source = fs.readFileSync(screenPath, 'utf8');

  assert.match(source, /ScreenContainer/);
  assert.match(source, /SectionCard/);
  assert.match(source, /VybeButton/);
  assert.match(source, /VybeTextInput/);
  assert.match(source, /ToastBanner/);
  assert.match(source, /VybeColors/);

  assert.doesNotMatch(source, /<TextInput\b/);
  assert.doesNotMatch(source, /Alert\.alert\b/);
  assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/);
  assert.doesNotMatch(source, /rgba?\s*\(/i);
});

test('Shopping Intelligence route is registered in _layout.tsx, linked from my-activity.tsx, and wired in vybeApi.ts', () => {
  const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', '_layout.tsx'), 'utf8');
  const activitySrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'app', 'my-activity.tsx'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src', 'services', 'vybeApi.ts'), 'utf8');

  assert.match(layoutSrc, /name="shopping-intelligence"/);
  assert.match(activitySrc, /\/shopping-intelligence/);
  assert.match(apiSrc, /getShoppingIntelligenceOverview/);
  assert.match(apiSrc, /startGmailPurchaseConnect/);
  assert.match(apiSrc, /syncGmailPurchases/);
  assert.match(apiSrc, /searchBudgetAwareSales/);
});

test('Shopping Intelligence handles Android link opening safely, labels retailer search links honestly, and explains Gmail backend setup', () => {
  const screenSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, 'src', 'app', 'shopping-intelligence.tsx'),
    'utf8'
  );

  assert.match(screenSrc, /Linking\.canOpenURL/);
  assert.match(screenSrc, /Linking\.openURL/);
  assert.match(screenSrc, /Unable to open link/);
  assert.match(screenSrc, /RETAILER SEARCH LINKS \(NOT INDIVIDUAL PRODUCTS\)/);
  assert.match(screenSrc, /GOOGLE_CLIENT_ID/);
  assert.match(screenSrc, /Smart Shopping, Smarter Style\./);
  assert.match(screenSrc, /Discover\. Compare\. Save\./);
  assert.match(screenSrc, /Recommended for You/);
  assert.match(screenSrc, /RETAILER SEARCH SHORTCUTS/);
  assert.match(screenSrc, /Shop Deals/);
});

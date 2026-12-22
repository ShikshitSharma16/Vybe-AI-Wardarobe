import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  VYBE_BRAND,
  VybeAlpha,
  VybeBreakpoints,
  VybeColors,
  VybeElevation,
  VybeFonts,
  VybeIconSizes,
  VybeLayout,
  VybeMotion,
  VybeRadii,
  VybeSpacing,
  VybeThemes,
  VybeTypeScale,
  getVybeSurfaceTheme,
} from '../src/constants/vybeTokens.ts';
import {
  formatConciseStylistMessage,
  isExplicitDetailRequest,
} from '../src/utils/assistantPresentation.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(__dirname, '..');
const repoRoot = resolve(frontendRoot, '..');

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, exts, out);
    else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
  }
  return out;
}

test('1. Centralized design tokens expose complete Studio Gallery light and Carbon dark themes', () => {
  assert.equal(VYBE_BRAND.name, 'VYBE');
  assert.equal(VYBE_BRAND.tagline, 'Simple. Stylish. Smart.');

  assert.equal(VybeColors.canvas, '#F6F7F9');
  assert.equal(VybeColors.champagne, '#E5D7C4');
  assert.equal(VybeColors.softGold, '#B8864B');
  assert.equal(VybeColors.warmTaupe, '#D5DAE2');
  assert.equal(VybeColors.mutedSage, '#8A909B');
  assert.equal(VybeColors.charcoal, '#2E3138');
  assert.equal(VybeColors.obsidian, '#111214');

  assert.equal(VybeThemes.light.mode, 'light');
  assert.equal(VybeThemes.dark.mode, 'dark');
  assert.equal(VybeThemes.dark.canvas, VybeColors.obsidian);
  assert.equal(getVybeSurfaceTheme('light').canvas, VybeColors.canvas);
  assert.equal(getVybeSurfaceTheme('dark').canvas, VybeColors.obsidian);
  assert.ok(VybeAlpha.goldBorder35);
  assert.ok(VybeElevation.elevatedHero);
  assert.ok(VybeIconSizes.md > 0);
  assert.ok(VybeMotion.fast > 0);
  assert.ok(VybeBreakpoints.standardPhone === 412);
  assert.ok(VybeLayout.touchTargetMin >= 44);
  assert.ok(VybeSpacing.screenGutter >= 16);
  assert.ok(VybeRadii.pill === 999);
  assert.ok(VybeFonts.serifBold && VybeFonts.sansRegular && VybeFonts.monoMedium);
  assert.ok(VybeTypeScale.price && VybeTypeScale.metadata && VybeTypeScale.supporting);
});

test('2. No hardcoded hex or rgba colors are scattered outside centralized constants/vybeTokens.ts', () => {
  const srcRoot = resolve(frontendRoot, 'src');
  const tokensFile = resolve(srcRoot, 'constants/vybeTokens.ts');
  const files = walkFiles(srcRoot, ['.ts', '.tsx']).filter((f) => f !== tokensFile);

  const offending = [];
  const hexOrRgb = /#[0-9A-Fa-f]{3,8}\b|rgba?\(/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const matches = content.match(hexOrRgb);
    if (matches && matches.length > 0) {
      offending.push({ file, matches });
    }
  }

  assert.deepEqual(
    offending,
    [],
    `Found uncentralized color literals: ${JSON.stringify(offending)}`
  );
});

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.toString('hex', 0, 8), '89504e470d0a1a0a', `Expected valid PNG signature: ${filePath}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test('3. Approved B3 production branding assets, Expo config paths, and brand component integration are valid', () => {
  assert.equal(VYBE_BRAND.selectedLogoMode, 'b3-hanger-monogram');

  const appJson = JSON.parse(
    fs.readFileSync(resolve(frontendRoot, 'app.json'), 'utf8')
  );
  assert.equal(appJson.expo.icon, './assets/images/icon.png');
  assert.equal(appJson.expo.ios?.icon, './assets/images/icon.png');
  assert.equal(appJson.expo.web?.favicon, './assets/images/favicon.png');
  assert.equal(appJson.expo.android?.adaptiveIcon?.backgroundColor, '#141513');
  assert.equal(
    appJson.expo.android?.adaptiveIcon?.foregroundImage,
    './assets/images/android-icon-foreground.png'
  );
  assert.equal(
    appJson.expo.android?.adaptiveIcon?.backgroundImage,
    './assets/images/android-icon-background.png'
  );
  assert.equal(
    appJson.expo.android?.adaptiveIcon?.monochromeImage,
    './assets/images/android-icon-monochrome.png'
  );

  const splashPlugin = appJson.expo.plugins.find(
    (p) => Array.isArray(p) && p[0] === 'expo-splash-screen'
  );
  assert.ok(splashPlugin);
  assert.equal(splashPlugin[1].backgroundColor, '#141513');
  assert.equal(splashPlugin[1].image, './assets/images/splash-icon.png');
  assert.equal(splashPlugin[1].dark?.backgroundColor, '#141513');
  assert.equal(splashPlugin[1].dark?.image, './assets/images/splash-icon.png');

  const expectedProductionAssets = [
    ['assets/images/icon.png', 1024, 1024],
    ['assets/images/splash-icon.png', 512, 512],
    ['assets/images/android-icon-foreground.png', 512, 512],
    ['assets/images/android-icon-background.png', 512, 512],
    ['assets/images/android-icon-monochrome.png', 432, 432],
    ['assets/images/favicon.png', 48, 48],
    ['assets/images/vybe-mark-light.png', 480, 480],
    ['assets/images/vybe-mark-dark.png', 480, 480],
  ];

  for (const [relPath, w, h] of expectedProductionAssets) {
    const absPath = resolve(frontendRoot, relPath);
    assert.ok(fs.existsSync(absPath), `Missing production asset: ${relPath}`);
    assert.deepEqual(readPngDimensions(absPath), { width: w, height: h });
  }

  // Approved master SVG and historical concept/review masters remain intact
  const approvedMasterPath = resolve(
    frontendRoot,
    'assets/brand/refinement-review/b3-final-refined.svg'
  );
  assert.ok(fs.existsSync(approvedMasterPath));
  const masterSvg = fs.readFileSync(approvedMasterPath, 'utf8');
  assert.match(masterSvg, /viewBox="0 0 240 240"/);
  assert.match(masterSvg, /#C5A675/);

  for (const name of [
    'concept-a-atelier-crest.svg',
    'concept-b-hanger-monogram.svg',
    'concept-c-obsidian-prism.svg',
    'concept-d-thread-signal.svg',
    'refinement-review/b1-original-refined.svg',
    'refinement-review/b2-luxury-geometric.svg',
    'refinement-review/b3-futuristic-minimal.svg',
    'refinement-review/b3-final-refined.svg',
  ]) {
    assert.ok(
      fs.existsSync(resolve(frontendRoot, 'assets/brand', name)),
      `Missing brand concept master: ${name}`
    );
  }

  const brandMarkSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/VybeBrandMark.tsx'),
    'utf8'
  );
  assert.match(brandMarkSource, /vybe-mark-light\.png/);
  assert.match(brandMarkSource, /vybe-mark-dark\.png/);
  assert.match(brandMarkSource, /tone === 'dark'/);
});

test('4. Reusable design-system components, dark Voice studio, skeletons, and docs exist', () => {
  for (const component of [
    'VybeBrandMark.tsx',
    'VybeButton.tsx',
    'VybeTextInput.tsx',
    'VybeIllustration.tsx',
    'SkeletonLoader.tsx',
    'ConfirmationDialog.tsx',
    'BottomSheetModal.tsx',
    'ToastBanner.tsx',
    'VoiceStylistPanel.tsx',
    'WeatherContextStrip.tsx',
    'VybeSplashOverlay.tsx',
    'OutfitsModeTabs.tsx',
    'OutfitsGenerateSection.tsx',
    'OutfitsAssistantComposer.tsx',
    'OutfitsAssistantThread.tsx',
    'OutfitsSavedSection.tsx',
  ]) {
    assert.ok(
      fs.existsSync(resolve(frontendRoot, 'src/components/vybe', component)),
      `Missing component: ${component}`
    );
  }

  const splashSource = fs.readFileSync(
    resolve(frontendRoot, 'src/components/vybe/VybeSplashOverlay.tsx'),
    'utf8'
  );
  assert.match(splashSource, /setVisible\(false\)/);
  assert.match(splashSource, /VybeBrandMark/);

  const docPath = resolve(repoRoot, 'docs/VYBE_DESIGN_SYSTEM.md');
  assert.ok(fs.existsSync(docPath));
  const docContent = fs.readFileSync(docPath, 'utf8');
  assert.match(docContent, /Try-On Studio/);
  assert.match(docContent, /Simple\. Stylish\. Smart\./);
});

test('5. Corrective UI invariants: zero raw TextInput, zero Alert.alert, light-first policy, contain framing, and unclipped thread hold', () => {
  const srcRoot = resolve(frontendRoot, 'src');
  const vybeInputFile = resolve(srcRoot, 'components/vybe/VybeTextInput.tsx');
  const files = walkFiles(srcRoot, ['.ts', '.tsx']);

  const rawTextInputs = [];
  const rawAlerts = [];

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    if (file !== vybeInputFile && /<TextInput\b/.test(content)) {
      rawTextInputs.push(file);
    }
    if (/\bAlert\.alert\s*\(/.test(content)) {
      rawAlerts.push(file);
    }
  }

  assert.deepEqual(rawTextInputs, [], `Unexpected raw <TextInput>: ${rawTextInputs.join(', ')}`);
  assert.deepEqual(rawAlerts, [], `Unexpected Alert.alert(): ${rawAlerts.join(', ')}`);

  const appJson = JSON.parse(
    fs.readFileSync(resolve(frontendRoot, 'app.json'), 'utf8')
  );
  assert.equal(appJson.expo.userInterfaceStyle, 'light');

  const garmentCardSource = fs.readFileSync(
    resolve(srcRoot, 'components/vybe/GarmentCard.tsx'),
    'utf8'
  );
  const outfitCardSource = fs.readFileSync(
    resolve(srcRoot, 'components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  const threadSource = fs.readFileSync(
    resolve(srcRoot, 'components/vybe/OutfitsAssistantThread.tsx'),
    'utf8'
  );

  assert.match(garmentCardSource, /imageFit = 'contain'/);
  assert.match(garmentCardSource, /contentFit=\{imageFit\}/);
  assert.match(outfitCardSource, /contentFit="contain"/);
  assert.doesNotMatch(threadSource, /maxHeight:\s*340/);
});

test('6. Text-minimal, visual-first UI invariants and concise Stylist formatting preserve info without walls of prose', () => {
  const srcRoot = resolve(frontendRoot, 'src');
  const cardSource = fs.readFileSync(
    resolve(srcRoot, 'components/vybe/OutfitRecommendationCard.tsx'),
    'utf8'
  );
  const indexSource = fs.readFileSync(
    resolve(srcRoot, 'app/(tabs)/index.tsx'),
    'utf8'
  );
  const outfitsSource = fs.readFileSync(
    resolve(srcRoot, 'app/(tabs)/outfits.tsx'),
    'utf8'
  );
  const rowSource = fs.readFileSync(
    resolve(srcRoot, 'components/vybe/ShoppingMissingItemRow.tsx'),
    'utf8'
  );

  // Explanatory prose sections removed from cards and headers
  assert.doesNotMatch(cardSource, /WHY THIS WORKS/);
  assert.doesNotMatch(cardSource, /Styling &amp; Climate Notes/);
  assert.doesNotMatch(indexSource, /lookRationale/);
  assert.doesNotMatch(outfitsSource, /conciergeHint/);
  assert.doesNotMatch(rowSource, /missingReason/);
  assert.match(indexSource, /contentFit="contain"/);

  // Concise AI Stylist helper condenses verbose multi-sentence replies by default, keeps detail when asked
  assert.equal(isExplicitDetailRequest('Why does this jacket fit?'), true);
  assert.equal(isExplicitDetailRequest('Suggest an outfit for dinner'), false);

  const verboseReply =
    'Based on your current wardrobe, this outfit works well because the neutral white shirt complements the grey trousers. The blue jacket creates a structured silhouette with crisp contrast. White sneakers keep the overall proportions balanced for daytime wear.';
  const concise = formatConciseStylistMessage(verboseReply, {
    userPrompt: 'Suggest an outfit',
    hasVisualOutfit: true,
  });
  assert.equal(concise.wasCondensed, true);
  assert.ok(concise.text.length < verboseReply.length);

  const detailed = formatConciseStylistMessage(verboseReply, {
    userPrompt: 'Explain why these colors work together',
    hasVisualOutfit: true,
  });
  assert.equal(detailed.wasCondensed, false);
  assert.equal(detailed.text, verboseReply);
});

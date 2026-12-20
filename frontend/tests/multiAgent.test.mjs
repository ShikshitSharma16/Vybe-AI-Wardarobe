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

test('vybe.ts exports MultiAgentOrchestrateResponse and specialist agent types', () => {
  const typesSource = readFrontendFile('src/types/vybe.ts');
  assert.match(typesSource, /export type SpecialistAgentName =/);
  assert.match(typesSource, /export interface AgentTraceEntry/);
  assert.match(typesSource, /export interface DegradedAgentNotice/);
  assert.match(typesSource, /export interface WardrobeAgentInsights/);
  assert.match(typesSource, /export interface ShoppingAgentRecommendations/);
  assert.match(typesSource, /export interface MultiAgentOrchestrateResponse/);
});

test('vybeApi.ts exposes orchestrateMultiAgent targeting /api/agents/orchestrate', () => {
  const apiSource = readFrontendFile('src/services/vybeApi.ts');
  assert.match(apiSource, /orchestrateMultiAgent:\s*\(/);
  assert.match(apiSource, /requestJson<MultiAgentOrchestrateResponse>\(\s*'\/api\/agents\/orchestrate'/);
});

test('AI Stylist in outfits.tsx integrates orchestrateMultiAgent while preserving Voice Chat and thread', () => {
  const outfitsSource = readFrontendFile('src/app/(tabs)/outfits.tsx');
  assert.match(outfitsSource, /vybeApi\.orchestrateMultiAgent\(/);
  assert.match(outfitsSource, /multiAgentResult\.agentsInvoked\.map/);
  assert.match(outfitsSource, /WARDROBE INSIGHTS/);
  assert.match(outfitsSource, /BUDGET CONTEXT/);
  assert.match(outfitsSource, /BUDGET-SAFE PICKS/);
  assert.match(outfitsSource, /Partial response:/);
  assert.match(outfitsSource, /<OutfitsAssistantComposer/);
  assert.match(outfitsSource, /<OutfitsAssistantThread/);
  assert.match(outfitsSource, /recommendedOutfit:\s*orchestrated\.outfit/);
  assert.match(outfitsSource, /alternatives:\s*orchestrated\.alternatives/);
  assert.match(outfitsSource, /weather:\s*orchestrated\.weather/);
  assert.match(outfitsSource, /g\?\.item\s*\|\|\s*g\?\.label/);
});

test('outfits.tsx uses Vybe design tokens and avoids hardcoded hex/rgba colors or Alert.alert', () => {
  const outfitsSource = readFrontendFile('src/app/(tabs)/outfits.tsx');
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(outfitsSource), false);
  assert.equal(/rgba?\(/i.test(outfitsSource), false);
  assert.equal(/\bAlert\.alert\b/.test(outfitsSource), false);
});

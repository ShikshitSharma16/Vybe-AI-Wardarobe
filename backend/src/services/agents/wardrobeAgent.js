import Garment from '../../models/Garment.js';
import Outfit from '../../models/Outfit.js';
import WearHistory from '../../models/WearHistory.js';
import { buildUserFilter } from '../../middleware/userContext.js';
import { resolveCategoryFraming } from '../garmentCatalogueService.js';
import {
  evaluateFabricCompatibility,
  evaluateWardrobeScores,
  findOwnedPairingsForMissingItem,
} from '../stylistIntelligenceService.js';
import { computeWardrobeRoiSummary } from '../budgetIntelligenceService.js';

const ESSENTIAL_SLOTS = [
  { key: 'top', label: 'Topwear (Shirt / T-shirt)', match: /(shirt|t-shirt|tshirt|top|kurta|polo|blouse)/i },
  { key: 'bottom', label: 'Bottomwear (Trousers / Jeans)', match: /(trouser|jean|pant|chino|trackpant|jogger|short)/i },
  { key: 'outerwear', label: 'Outerwear (Jacket / Blazer / Hoodie)', match: /(jacket|blazer|coat|hoodie|sweater|cardigan|sweatshirt)/i },
  { key: 'shoes', label: 'Footwear (Shoes / Sneakers)', match: /(shoe|sneaker|boot|loafer|sandal|footwear)/i },
];

export const loadWardrobeSnapshot = async (
  userId,
  {
    GarmentModel = Garment,
    WearHistoryModel = WearHistory,
    OutfitModel = Outfit,
  } = {}
) => {
  const userFilter = buildUserFilter(userId);
  const [garments, wearHistory, savedOutfits] = await Promise.all([
    GarmentModel.find(userFilter).sort({ createdAt: -1 }).lean(),
    WearHistoryModel.find(userFilter).sort({ wornAt: -1 }).limit(10).lean(),
    OutfitModel.find(userFilter).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  return {
    garments: Array.isArray(garments) ? garments : [],
    wearHistory: Array.isArray(wearHistory) ? wearHistory : [],
    savedOutfits: Array.isArray(savedOutfits) ? savedOutfits : [],
  };
};

/**
 * Wardrobe Specialist Agent
 *
 * Analyzes authenticated user's inventory, category coverage, unworn/most-worn
 * rotation, missing wardrobe essentials, and owned-item compatibility pairings.
 */
export const runWardrobeAgent = async (
  ctx,
  { requestedItems = [], occasion = null } = {}
) => {
  const garments = Array.isArray(ctx?.wardrobeSnapshot?.garments)
    ? ctx.wardrobeSnapshot.garments
    : [];
  const savedOutfits = Array.isArray(ctx?.wardrobeSnapshot?.savedOutfits)
    ? ctx.wardrobeSnapshot.savedOutfits
    : [];
  const promptLower = String(ctx?.prompt || '').toLowerCase();

  const categoryCounts = {};
  const unwornItems = [];
  let mostWorn = null;

  for (const g of garments) {
    const cat = String(g.category || 'Other').trim();
    categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;

    const wearCount = Number(g.wearCount || 0);
    if (wearCount === 0) {
      unwornItems.push({
        id: String(g._id || ''),
        name: g.name,
        category: cat,
        color: g.color || '',
        framing: resolveCategoryFraming(cat).framing,
      });
    }
    if (!mostWorn || wearCount > Number(mostWorn.wearCount || 0)) {
      mostWorn = g;
    }
  }

  const missingEssentials = ESSENTIAL_SLOTS.filter(
    (slot) => !garments.some((g) => slot.match.test(String(g.category || g.name || '')))
  ).map((slot) => ({
    slot: slot.key,
    item: slot.label,
    reason: `No ${slot.label.toLowerCase()} found in your wardrobe.`,
  }));

  // Context-aware gap detection (e.g., winter wedding / formal event)
  const contextualGaps = [];
  if (/(winter|cold|wedding|formal|office)/i.test(promptLower)) {
    const hasOuterwear = garments.some((g) =>
      /(jacket|blazer|coat|sweater|hoodie)/i.test(String(g.category || g.name || ''))
    );
    if (!hasOuterwear) {
      contextualGaps.push({
        slot: 'outerwear',
        item: /(wedding|formal|office)/i.test(promptLower) ? 'Tailored Blazer' : 'Warm Jacket',
        reason: 'Recommended for cooler weather or formal layering.',
      });
    }
    if (/(wedding|formal|office)/i.test(promptLower)) {
      const hasFormalShoes = garments.some((g) =>
        /(oxford|derby|loafer|formal\s*shoe|dress\s*shoe)/i.test(String(g.name || g.subcategory || ''))
      );
      if (!hasFormalShoes) {
        contextualGaps.push({
          slot: 'shoes',
          item: 'Formal Leather Shoes',
          reason: 'Completes formal or wedding attire cleanly.',
        });
      }
    }
  }

  const combinedGaps = [...missingEssentials];
  for (const cg of contextualGaps) {
    if (!combinedGaps.some((g) => g.slot === cg.slot)) {
      combinedGaps.push(cg);
    }
  }

  // Pairings for requested or missing items
  const targetForPairings =
    requestedItems[0] ||
    combinedGaps[0] ||
    (garments[0] ? { item: garments[0].name, category: garments[0].category } : null);

  const pairings = targetForPairings
    ? findOwnedPairingsForMissingItem(targetForPairings, garments)
    : [];

  const fabricCompatibility = garments.length >= 2
    ? evaluateFabricCompatibility(garments.slice(0, 3), {
        occasion: occasion || 'Casual',
        season: 'All-Season',
      })
    : null;

  const scoreSummary = evaluateWardrobeScores(garments);
  const roiSummary = computeWardrobeRoiSummary(garments);

  const summaryParts = [
    `Your wardrobe has ${garments.length} piece(s) across ${Object.keys(categoryCounts).length} categories (${unwornItems.length} unworn, ${savedOutfits.length} saved looks).`,
  ];
  if (scoreSummary.averageScore !== null) {
    summaryParts.push(`Avg quality score: ${scoreSummary.averageScore}/100.`);
  }
  if (roiSummary.utilizationRatePct !== null) {
    summaryParts.push(`Utilization: ${roiSummary.utilizationRatePct}%.`);
  }
  if (combinedGaps.length > 0) {
    summaryParts.push(
      `Identified gaps: ${combinedGaps.map((g) => g.item).join(', ')}.`
    );
  } else if (garments.length > 0) {
    summaryParts.push('Core wardrobe categories are covered.');
  }

  return {
    agent: 'wardrobe',
    ok: true,
    summary: summaryParts.join(' '),
    insights: {
      totalItems: garments.length,
      unwornCount: unwornItems.length,
      savedOutfitsCount: savedOutfits.length,
      categoryCounts,
      unwornSample: unwornItems.slice(0, 4),
      mostWorn: mostWorn
        ? {
            name: mostWorn.name,
            category: mostWorn.category,
            wearCount: Number(mostWorn.wearCount || 0),
          }
        : null,
      missingEssentials: combinedGaps,
      pairings: pairings.slice(0, 3),
      fabricSummary: fabricCompatibility?.summary || null,
      averageQualityScore: scoreSummary.averageScore,
      utilizationRatePct: roiSummary.utilizationRatePct,
      averageCostPerWearInr: roiSummary.averageCostPerWearInr,
      underusedCount: roiSummary.underusedItems.length,
    },
  };
};

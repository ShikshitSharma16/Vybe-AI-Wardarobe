import {
  buildDirectQueryRetailerLinks,
  findWardrobeAwareDeals,
  getUserSpendingAndBudgetSummary,
  scorePurchaseCandidateRoi,
} from '../budgetIntelligenceService.js';
import { listPurchaseRecords } from '../purchaseHistoryService.js';

const normalizeText = (v) => String(v || '').trim().toLowerCase();

const isAlreadyPurchasedRecently = (itemName, recentPurchases = []) => {
  const target = normalizeText(itemName);
  if (!target) return false;
  const tokens = target.split(/\s+/).filter((t) => t.length >= 3);
  return recentPurchases.some((rec) => {
    if (rec.status === 'Cancelled' || rec.status === 'Refunded') return false;
    return (rec.items || []).some((it) => {
      const bought = normalizeText(it.name);
      return tokens.length > 0 && tokens.every((tok) => bought.includes(tok));
    });
  });
};

const isOwnedInWardrobe = (itemName, garments = []) => {
  const target = normalizeText(itemName);
  if (!target) return false;
  const tokens = target.split(/\s+/).filter((t) => t.length >= 3);
  return garments.some((g) => {
    const owned = `${normalizeText(g.name)} ${normalizeText(g.category)} ${normalizeText(g.color)}`;
    return tokens.length > 0 && tokens.every((tok) => owned.includes(tok));
  });
};

/**
 * Shopping Specialist Agent
 *
 * Enforces budget limits, avoids duplicate/already-owned purchases, validates
 * verified discounts, and calls SerpApi ONLY when shopping discovery is requested.
 */
export const runShoppingAgent = async (
  ctx,
  {
    missingItems = [],
    shouldSearchLiveCatalog = false,
    searchQuery = null,
    category = 'Topwear',
    onlyVerifiedDiscounts = false,
    deps = {},
  } = {}
) => {
  const userId = ctx.userId;
  const garments = Array.isArray(ctx?.wardrobeSnapshot?.garments)
    ? ctx.wardrobeSnapshot.garments
    : [];

  const getSummaryFn = deps.getUserSpendingAndBudgetSummary || getUserSpendingAndBudgetSummary;
  const listPurchasesFn = deps.listPurchaseRecords || listPurchaseRecords;
  const findDealsFn = deps.findWardrobeAwareDeals || findWardrobeAwareDeals;

  const [{ spending, budget }, recentPurchases] = await Promise.all([
    getSummaryFn(userId, deps.modelOverrides),
    listPurchasesFn(userId, { limit: 25 }, deps.modelOverrides),
  ]);

  // Filter out missing items that are already owned in wardrobe or recently purchased
  const filteredMissing = [];
  const suppressedDuplicates = [];

  for (const m of missingItems) {
    const label = typeof m === 'string' ? m : m?.item || m?.label || m?.name || '';
    if (!label) continue;
    if (isOwnedInWardrobe(label, garments) || isAlreadyPurchasedRecently(label, recentPurchases)) {
      suppressedDuplicates.push(label);
    } else {
      filteredMissing.push(m);
    }
  }

  const firstMissing = filteredMissing[0];
  const effectiveQuery =
    String(searchQuery || '').trim() ||
    (typeof firstMissing === 'string'
      ? firstMissing
      : firstMissing?.searchQuery || firstMissing?.item || firstMissing?.label || '');

  const remainingBudgetInr =
    budget.remainingMonthlyBudgetInr ?? budget.activeMonthlyBudgetInr ?? null;

  let dealsResult = null;
  if (shouldSearchLiveCatalog && effectiveQuery) {
    dealsResult = await findDealsFn(
      userId,
      {
        query: effectiveQuery,
        category: filteredMissing[0]?.category || category,
        maxBudgetInr: remainingBudgetInr,
        onlyVerifiedDiscounts,
      },
      deps.dealOverrides
    );
  }

  const missingCategoryHints = filteredMissing
    .map((m) => (typeof m === 'string' ? m : m?.category || m?.item || m?.label || ''))
    .filter(Boolean);

  const deals = Array.isArray(dealsResult?.deals)
    ? dealsResult.deals
        .filter(
          (d) =>
            remainingBudgetInr === null ||
            d.priceInr === null ||
            d.priceInr <= remainingBudgetInr
        )
        .map((d) => ({
          ...d,
          roi: scorePurchaseCandidateRoi(d, {
            garments,
            remainingBudgetInr,
            missingCategories: missingCategoryHints,
            isDuplicateRisk: isOwnedInWardrobe(d.title || '', garments),
          }),
        }))
        .sort((a, b) => (b.roi?.roiScore || 0) - (a.roi?.roiScore || 0))
    : [];

  const retailerSearchLinks =
    dealsResult?.retailerSearchLinks ||
    (effectiveQuery
      ? buildDirectQueryRetailerLinks(effectiveQuery, { maxInr: remainingBudgetInr })
      : []);

  const summaryParts = [];
  if (budget.activeMonthlyBudgetInr !== null) {
    summaryParts.push(
      `Monthly budget: ₹${budget.activeMonthlyBudgetInr.toLocaleString('en-IN')} (₹${(budget.remainingMonthlyBudgetInr ?? 0).toLocaleString('en-IN')} remaining).`
    );
  } else {
    summaryParts.push(
      `Current month spend: ₹${(spending.currentMonthSpentInr || 0).toLocaleString('en-IN')} (no monthly cap set yet).`
    );
  }
  if (suppressedDuplicates.length > 0) {
    summaryParts.push(
      `Skipped already owned/purchased items: ${suppressedDuplicates.join(', ')}.`
    );
  }
  if (shouldSearchLiveCatalog && dealsResult) {
    summaryParts.push(
      deals.length > 0
        ? `Found ${deals.length} budget-safe product option(s) for "${effectiveQuery}".`
        : `No live product matches under budget for "${effectiveQuery}"; retailer search links are provided.`
    );
  }

  return {
    agent: 'shopping',
    ok: true,
    summary: summaryParts.join(' '),
    budgetContext: {
      activeMonthlyBudgetInr: budget.activeMonthlyBudgetInr,
      currentMonthSpentInr: budget.currentMonthSpentInr,
      remainingMonthlyBudgetInr: budget.remainingMonthlyBudgetInr,
      recentPurchasesCount: recentPurchases.length,
    },
    shoppingRecommendations: {
      query: effectiveQuery || null,
      liveSearchExecuted: Boolean(shouldSearchLiveCatalog && effectiveQuery),
      providerStatus: dealsResult?.providerStatus || (shouldSearchLiveCatalog ? 'ok' : 'not_requested'),
      providerMessage: dealsResult?.providerMessage || null,
      suppressedDuplicates,
      deals,
      retailerSearchLinks,
    },
  };
};

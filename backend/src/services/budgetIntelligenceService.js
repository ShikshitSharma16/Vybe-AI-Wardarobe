import Garment from '../models/Garment.js';
import { PurchaseRecord } from '../models/PurchaseRecord.js';
import UserProfile from '../models/UserProfile.js';
import { searchSerpApiShoppingProducts } from './catalogProviderService.js';
import {
  extractValidatedInrPrice,
  fetchApprovedCatalogProducts,
} from './shoppingService.js';
import {
  buildPairsWithSummaryText,
  findOwnedPairingsForMissingItem,
} from './stylistIntelligenceService.js';

const CONFIRMED_SPEND_STATUSES = new Set(['Confirmed', 'Delivered', 'Partially refunded']);

const getSeasonFromMonthIndex = (monthIndex) => {
  // 0=Jan..11=Dec
  if (monthIndex === 10 || monthIndex === 11 || monthIndex === 0 || monthIndex === 1) {
    return 'Winter';
  }
  if (monthIndex >= 2 && monthIndex <= 5) {
    return 'Summer';
  }
  return 'Monsoon';
};

const roundToNearest250 = (amount) => {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.max(500, Math.round(amount / 250) * 250);
};

/**
 * Analyzes a user's purchase history into confirmed, pending, and refunded/cancelled
 * totals while keeping currencies strictly separated (never 1:1 converting foreign FX).
 */
export const analyzeSpendingHistory = (records = [], { now = new Date() } = {}) => {
  const cutoff12m = new Date(now);
  cutoff12m.setFullYear(cutoff12m.getFullYear() - 1);
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const currencyTotals = {};
  const monthlyMap = new Map();
  const categoryMap = new Map();
  const retailerMap = new Map();
  const seasonalMap = new Map([
    ['Winter', { season: 'Winter', totalInr: 0, orderCount: 0 }],
    ['Summer', { season: 'Summer', totalInr: 0, orderCount: 0 }],
    ['Monsoon', { season: 'Monsoon', totalInr: 0, orderCount: 0 }],
  ]);

  let confirmedInrTotal = 0;
  let pendingInrTotal = 0;
  let refundedOrCancelledInrTotal = 0;
  let currentMonthSpentInr = 0;
  let confirmedInrOrderCount = 0;
  let needsReviewCount = 0;
  let foreignCurrencyCount = 0;

  for (const rec of records) {
    if (!rec) continue;
    const currency = String(rec.currency || 'INR').toUpperCase();
    const orderDate = rec.orderDate ? new Date(rec.orderDate) : new Date(rec.createdAt || now);
    const isWithin12m = !Number.isNaN(orderDate.getTime()) && orderDate >= cutoff12m;
    const monthKey = !Number.isNaN(orderDate.getTime())
      ? `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, '0')}`
      : currentMonthKey;

    if (!currencyTotals[currency]) {
      currencyTotals[currency] = {
        currency,
        confirmedNet: 0,
        pending: 0,
        refundedOrCancelled: 0,
        orderCount: 0,
      };
    }

    const totalAmt = Math.max(0, Number(rec.totalAmount) || 0);
    const refundedAmt = Math.max(0, Number(rec.refundedAmount) || 0);
    const netAmt =
      rec.netAmount !== undefined && rec.netAmount !== null
        ? Math.max(0, Number(rec.netAmount) || 0)
        : Math.max(0, totalAmt - refundedAmt);

    if (rec.status === 'Needs review') {
      needsReviewCount += 1;
    }

    if (currency !== 'INR') {
      foreignCurrencyCount += 1;
    }

    if (CONFIRMED_SPEND_STATUSES.has(rec.status)) {
      currencyTotals[currency].confirmedNet += netAmt;
      currencyTotals[currency].orderCount += 1;
      if (rec.status === 'Partially refunded') {
        currencyTotals[currency].refundedOrCancelled += refundedAmt;
      }

      if (currency === 'INR' && isWithin12m) {
        confirmedInrTotal += netAmt;
        confirmedInrOrderCount += 1;
        if (monthKey === currentMonthKey) {
          currentMonthSpentInr += netAmt;
        }

        const mEntry = monthlyMap.get(monthKey) || { month: monthKey, totalInr: 0, orderCount: 0 };
        mEntry.totalInr += netAmt;
        mEntry.orderCount += 1;
        monthlyMap.set(monthKey, mEntry);

        const rName = rec.retailer || 'Unknown Retailer';
        const rEntry = retailerMap.get(rName) || { retailer: rName, totalInr: 0, orderCount: 0 };
        rEntry.totalInr += netAmt;
        rEntry.orderCount += 1;
        retailerMap.set(rName, rEntry);

        const season = getSeasonFromMonthIndex(orderDate.getMonth());
        const sEntry = seasonalMap.get(season);
        sEntry.totalInr += netAmt;
        sEntry.orderCount += 1;

        const items = Array.isArray(rec.items) && rec.items.length > 0 ? rec.items : null;
        if (items) {
          const itemSum = items.reduce((acc, it) => acc + Math.max(0, Number(it.lineTotal ?? it.unitPrice ?? 0)), 0);
          for (const it of items) {
            const cat = it.category || 'Apparel';
            const share =
              itemSum > 0
                ? (Math.max(0, Number(it.lineTotal ?? it.unitPrice ?? 0)) / itemSum) * netAmt
                : netAmt / items.length;
            const cEntry = categoryMap.get(cat) || { category: cat, totalInr: 0, count: 0 };
            cEntry.totalInr += share;
            cEntry.count += 1;
            categoryMap.set(cat, cEntry);
          }
        } else {
          const cEntry = categoryMap.get('Apparel') || { category: 'Apparel', totalInr: 0, count: 0 };
          cEntry.totalInr += netAmt;
          cEntry.count += 1;
          categoryMap.set('Apparel', cEntry);
        }
      } else if (currency === 'INR' && rec.status === 'Partially refunded') {
        refundedOrCancelledInrTotal += refundedAmt;
      }
    } else if (rec.status === 'Pending verification') {
      currencyTotals[currency].pending += totalAmt;
      if (currency === 'INR' && isWithin12m) {
        pendingInrTotal += totalAmt;
      }
    } else if (rec.status === 'Cancelled' || rec.status === 'Refunded') {
      currencyTotals[currency].refundedOrCancelled += totalAmt;
      if (currency === 'INR' && isWithin12m) {
        refundedOrCancelledInrTotal += totalAmt;
      }
    }
  }

  const monthlySeries = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
  const activeMonthsCount = monthlySeries.length;
  const averageMonthlySpendInr =
    activeMonthsCount > 0 ? Math.round(confirmedInrTotal / activeMonthsCount) : 0;
  const averageOrderValueInr =
    confirmedInrOrderCount > 0 ? Math.round(confirmedInrTotal / confirmedInrOrderCount) : 0;
  const purchaseFrequencyPerMonth =
    activeMonthsCount > 0 ? Math.round((confirmedInrOrderCount / activeMonthsCount) * 10) / 10 : 0;

  const categoryBreakdown = Array.from(categoryMap.values())
    .map((entry) => ({
      category: entry.category,
      totalInr: Math.round(entry.totalInr),
      count: entry.count,
      sharePct: confirmedInrTotal > 0 ? Math.round((entry.totalInr / confirmedInrTotal) * 100) : 0,
    }))
    .sort((a, b) => b.totalInr - a.totalInr);

  const retailerBreakdown = Array.from(retailerMap.values())
    .map((entry) => ({
      retailer: entry.retailer,
      totalInr: Math.round(entry.totalInr),
      orderCount: entry.orderCount,
    }))
    .sort((a, b) => b.totalInr - a.totalInr);

  let dataCoverage;
  if (confirmedInrOrderCount < 2) {
    dataCoverage = {
      level: 'insufficient',
      confirmedOrderCount: confirmedInrOrderCount,
      activeMonthsCount,
      message: 'Fewer than 2 confirmed INR purchases recorded. Sync Gmail or add manual entries for richer insights.',
    };
  } else if (activeMonthsCount < 3) {
    dataCoverage = {
      level: 'partial',
      confirmedOrderCount: confirmedInrOrderCount,
      activeMonthsCount,
      message: `Based on ${confirmedInrOrderCount} confirmed orders across ${activeMonthsCount} active month(s).`,
    };
  } else {
    dataCoverage = {
      level: 'good',
      confirmedOrderCount: confirmedInrOrderCount,
      activeMonthsCount,
      message: `Based on ${confirmedInrOrderCount} confirmed orders across ${activeMonthsCount} active months.`,
    };
  }

  return {
    currentMonthKey,
    currentMonthSpentInr: Math.round(currentMonthSpentInr),
    last12MonthsSpentInr: Math.round(confirmedInrTotal),
    pendingInrTotal: Math.round(pendingInrTotal),
    refundedOrCancelledInrTotal: Math.round(refundedOrCancelledInrTotal),
    averageMonthlySpendInr,
    averageOrderValueInr,
    purchaseFrequencyPerMonth,
    confirmedInrOrderCount,
    activeMonthsCount,
    needsReviewCount,
    foreignCurrencyCount,
    currencyTotals: Object.values(currencyTotals),
    monthlySeries,
    categoryBreakdown,
    retailerBreakdown,
    seasonalTrends: Array.from(seasonalMap.values()),
    dataCoverage,
  };
};

/**
 * Computes suggested monthly budget, remaining budget, and category allocations
 * using only verified purchase history + user-configured UserProfile budgets.
 */
export const computeBudgetIntelligence = (spending, userProfile = null) => {
  let suggestedMonthlyBudgetInr = null;
  let suggestionReason = null;

  if (spending.confirmedInrOrderCount >= 2 && spending.monthlySeries.length > 0) {
    const monthlyTotals = spending.monthlySeries.map((m) => m.totalInr).sort((a, b) => a - b);
    const mid = Math.floor(monthlyTotals.length / 2);
    const medianMonthly =
      monthlyTotals.length % 2 === 0
        ? (monthlyTotals[mid - 1] + monthlyTotals[mid]) / 2
        : monthlyTotals[mid];
    // Blend median and mean to avoid single-month outlier spikes
    const blended = medianMonthly * 0.6 + spending.averageMonthlySpendInr * 0.4;
    suggestedMonthlyBudgetInr = roundToNearest250(blended);
    suggestionReason = `Suggested from ${spending.confirmedInrOrderCount} confirmed INR orders across ${spending.activeMonthsCount} active month(s) (avg ₹${spending.averageMonthlySpendInr.toLocaleString('en-IN')}/mo).`;
  }

  const userMonthlyBudgetInr =
    userProfile?.overallBudgetInr && Number(userProfile.overallBudgetInr) > 0
      ? Math.round(Number(userProfile.overallBudgetInr))
      : null;

  const activeMonthlyBudgetInr = userMonthlyBudgetInr ?? suggestedMonthlyBudgetInr ?? null;
  const remainingMonthlyBudgetInr =
    activeMonthlyBudgetInr !== null
      ? Math.max(0, activeMonthlyBudgetInr - spending.currentMonthSpentInr)
      : null;
  const budgetUtilizationPct =
    activeMonthlyBudgetInr && activeMonthlyBudgetInr > 0
      ? Math.round((spending.currentMonthSpentInr / activeMonthlyBudgetInr) * 100)
      : null;

  const rawCatBudgets =
    userProfile?.categoryBudgetsInr instanceof Map
      ? Object.fromEntries(userProfile.categoryBudgetsInr.entries())
      : userProfile?.categoryBudgetsInr && typeof userProfile.categoryBudgetsInr === 'object'
        ? userProfile.categoryBudgetsInr
        : {};

  return {
    suggestedMonthlyBudgetInr,
    suggestionReason,
    userMonthlyBudgetInr,
    activeMonthlyBudgetInr,
    currentMonthSpentInr: spending.currentMonthSpentInr,
    remainingMonthlyBudgetInr,
    budgetUtilizationPct,
    categoryBudgetsInr: rawCatBudgets,
    insufficientHistoryPrompt:
      suggestedMonthlyBudgetInr === null
        ? 'Insufficient purchase history for an automatic estimate. Connect Gmail or enter a monthly budget manually.'
        : null,
  };
};

export const getUserSpendingAndBudgetSummary = async (
  userId,
  { PurchaseModel = PurchaseRecord, UserProfileModel = UserProfile } = {}
) => {
  const [records, profile] = await Promise.all([
    PurchaseModel.find({ userId }).sort({ orderDate: -1 }).lean(),
    UserProfileModel.findOne({ userId }).lean(),
  ]);
  const spending = analyzeSpendingHistory(records);
  const budget = computeBudgetIntelligence(spending, profile);
  return { spending, budget, recordCount: records.length };
};

export const updateUserShoppingBudget = async (
  userId,
  { monthlyBudgetInr, categoryBudgetsInr },
  { UserProfileModel = UserProfile } = {}
) => {
  const update = {};
  if (monthlyBudgetInr !== undefined) {
    if (monthlyBudgetInr === null || monthlyBudgetInr === '') {
      update.overallBudgetInr = null;
    } else {
      const parsed = Number(monthlyBudgetInr);
      if (!Number.isFinite(parsed) || parsed < 0) {
        const err = new Error('Monthly budget must be a valid non-negative INR amount.');
        err.statusCode = 400;
        throw err;
      }
      update.overallBudgetInr = Math.round(parsed);
    }
  }
  if (categoryBudgetsInr && typeof categoryBudgetsInr === 'object') {
    const cleaned = {};
    for (const [key, val] of Object.entries(categoryBudgetsInr)) {
      const n = Number(val);
      if (Number.isFinite(n) && n >= 0) {
        cleaned[String(key).trim().slice(0, 40)] = Math.round(n);
      }
    }
    update.categoryBudgetsInr = cleaned;
  }

  const profile = await UserProfileModel.findOneAndUpdate(
    { userId },
    { $set: update },
    { upsert: true, new: true }
  ).lean();

  return profile;
};

/**
 * Computes discount metrics ONLY when both current and original prices are
 * verified numeric INR values and originalPriceInr > priceInr.
 */
const parsePositiveInr = (val) => {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }
  if (typeof val === 'string') {
    if (/(\$|€|£|USD|EUR|GBP|AUD|CAD)/i.test(val)) return null;
    const cleaned = val.replace(/[₹,\s]|rs\.?|inr/gi, '');
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  return null;
};

export const validateVerifiedDiscount = (product) => {
  const priceInr =
    extractValidatedInrPrice(product) ??
    parsePositiveInr(product?.priceInr ?? product?.price);
  const originalPriceInr =
    parsePositiveInr(
      product?.originalPriceInr ?? product?.originalPrice ?? product?.extracted_old_price
    );

  if (
    priceInr !== null &&
    originalPriceInr !== null &&
    originalPriceInr > priceInr
  ) {
    const savingsInr = Math.round(originalPriceInr - priceInr);
    const discountPercent = Math.round((savingsInr / originalPriceInr) * 100);
    if (discountPercent >= 1 && discountPercent <= 90) {
      return {
        isVerifiedDiscount: true,
        priceInr,
        originalPriceInr,
        discountPercent,
        savingsInr,
        badgeLabel: `${discountPercent}% OFF (Save ₹${savingsInr.toLocaleString('en-IN')})`,
      };
    }
  }

  return {
    isVerifiedDiscount: false,
    priceInr,
    originalPriceInr: null,
    discountPercent: 0,
    savingsInr: 0,
    badgeLabel: null,
  };
};

const isLikelyDuplicateOfWardrobe = (productTitle, targetCategory, wardrobeGarments = []) => {
  const titleLower = String(productTitle || '').toLowerCase();
  const catLower = String(targetCategory || '').toLowerCase();
  if (!titleLower) return false;

  for (const g of wardrobeGarments) {
    const gCat = String(g.category || '').toLowerCase();
    const gSub = String(g.subcategory || '').toLowerCase();
    const gColor = String(g.color || '').toLowerCase();
    const gName = String(g.name || '').toLowerCase();
    if (!gName && !gSub) continue;

    const sameCategory =
      (catLower && gCat && (gCat.includes(catLower) || catLower.includes(gCat))) ||
      (gSub && titleLower.includes(gSub));

    if (sameCategory && gColor && titleLower.includes(gColor)) {
      return true;
    }
  }
  return false;
};

const CATEGORY_TO_SHOPPING_SLOT = {
  topwear: 'top',
  top: 'top',
  shirt: 'top',
  't-shirt': 'top',
  tshirt: 'top',
  tee: 'top',
  polo: 'top',
  kurta: 'top',
  blouse: 'top',
  bottomwear: 'bottom',
  bottom: 'bottom',
  trousers: 'bottom',
  jeans: 'bottom',
  pants: 'bottom',
  trackpants: 'bottom',
  joggers: 'bottom',
  chinos: 'bottom',
  shorts: 'bottom',
  skirt: 'bottom',
  outerwear: 'outerwear',
  jacket: 'outerwear',
  coat: 'outerwear',
  blazer: 'outerwear',
  hoodie: 'outerwear',
  sweater: 'outerwear',
  cardigan: 'outerwear',
  sweatshirt: 'outerwear',
  footwear: 'shoes',
  shoes: 'shoes',
  sneakers: 'shoes',
  boots: 'shoes',
  loafers: 'shoes',
  sandals: 'shoes',
  heels: 'shoes',
  accessories: 'accessory',
  accessory: 'accessory',
  tie: 'accessory',
  'pocket square': 'accessory',
  belt: 'accessory',
  watch: 'accessory',
  bracelet: 'accessory',
  bag: 'accessory',
  sunglasses: 'accessory',
  cap: 'accessory',
  hat: 'accessory',
  scarf: 'accessory',
  jewellery: 'accessory',
  jewelry: 'accessory',
  socks: 'accessory',
  fragrance: 'fragrance',
  perfume: 'fragrance',
  cologne: 'fragrance',
  deo: 'fragrance',
  dress: 'one-piece',
  'one-piece': 'one-piece',
  suit: 'one-piece',
  jumpsuit: 'one-piece',
};

const inferSlotFromText = (text = '') => {
  const lower = String(text || '').toLowerCase();
  if (/\b(watch|watches|tie|ties|pocket square|belt|belts|bracelet|chain|ring|necklace|earring|jewellery|jewelry|sunglass|sunglasses|cap|hat|scarf|wallet|bag|bags|backpack|socks)\b/.test(lower)) {
    return 'accessory';
  }
  if (/\b(shoe|shoes|sneaker|sneakers|boot|boots|loafer|loafers|sandal|sandals|heel|heels|footwear|slipper)\b/.test(lower)) {
    return 'shoes';
  }
  if (/\b(perfume|fragrance|cologne|eau de|edp|edt|deo|mist)\b/.test(lower)) {
    return 'fragrance';
  }
  if (/\b(jacket|coat|blazer|hoodie|sweater|cardigan|sweatshirt|outerwear|puffer|trench|windcheater)\b/.test(lower)) {
    return 'outerwear';
  }
  if (/\b(jean|jeans|trouser|trousers|pant|pants|trackpant|trackpants|jogger|joggers|chino|chinos|short|shorts|skirt|cargo)\b/.test(lower)) {
    return 'bottom';
  }
  if (/\b(dress|kurta|kurti|saree|jumpsuit|sherwani|suit)\b/.test(lower)) {
    return 'one-piece';
  }
  if (/\b(shirt|t-shirt|tshirt|tee|top|polo|blouse)\b/.test(lower)) {
    return 'top';
  }
  return null;
};

export const normalizeShoppingSearchQuery = (raw = '') => {
  let q = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!q) return '';
  // Minimal safe typo corrections observed in real searches
  q = q
    .replace(/\bbkack\b/gi, 'black')
    .replace(/\bshrit\b/gi, 'shirt')
    .replace(/\bjackte\b/gi, 'jacket')
    .replace(/\bwtach\b/gi, 'watch');
  return q;
};

export const mapDealCategoryToShoppingSlot = (category = '', query = '') => {
  const key = String(category || '').trim().toLowerCase();
  // Always let explicit accessory/outerwear/footwear/etc. query terms override generic categories
  const querySlot = inferSlotFromText(query);
  if (querySlot && (!key || key === 'apparel' || key === 'all' || key === 'other' || key === 'topwear')) {
    return querySlot;
  }
  if (CATEGORY_TO_SHOPPING_SLOT[key]) {
    return CATEGORY_TO_SHOPPING_SLOT[key];
  }
  return querySlot || inferSlotFromText(key) || null;
};

/**
 * Builds transparent retailer search URLs directly from the user's exact query,
 * preserving spaces, apostrophes, and special characters via safe URL encoding.
 */
export const buildDirectQueryRetailerLinks = (query, { maxInr = null } = {}) => {
  const cleanQuery = String(query || '').trim() || 'clothing';
  const encodedQuery = encodeURIComponent(cleanQuery);
  const myntraSlug =
    cleanQuery
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'fashion';
  const priceMaxParam =
    maxInr && Number.isFinite(Number(maxInr)) && Number(maxInr) > 0
      ? Math.round(Number(maxInr))
      : null;

  return [
    {
      retailer: 'Amazon India',
      label: 'Search on Amazon India',
      query: cleanQuery,
      url: `https://www.amazon.in/s?k=${encodedQuery}${priceMaxParam ? `&high-price=${priceMaxParam}` : ''}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Flipkart',
      label: 'Search on Flipkart',
      query: cleanQuery,
      url: `https://www.flipkart.com/search?q=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Myntra',
      label: 'Search on Myntra',
      query: cleanQuery,
      url: `https://www.myntra.com/${encodeURIComponent(myntraSlug)}?rawQuery=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
    {
      retailer: 'Ajio',
      label: 'Search on Ajio',
      query: cleanQuery,
      url: `https://www.ajio.com/search/?text=${encodedQuery}`,
      linkType: 'search_link',
      isDirectProductLink: false,
    },
  ];
};

/**
 * User-initiated Wardrobe- & Budget-Aware Sale/Deal Search.
 * Reuses existing SerpApi catalog provider (`searchSerpApiShoppingProducts`),
 * wardrobe pairings (`findOwnedPairingsForMissingItem`), and verified discount checks.
 */
export const findWardrobeAwareDeals = async (
  userId,
  {
    query = '',
    category = 'Apparel',
    maxBudgetInr = null,
    onlyVerifiedDiscounts = false,
  } = {},
  {
    PurchaseModel = PurchaseRecord,
    UserProfileModel = UserProfile,
    GarmentModel = Garment,
    fetchLiveCatalogFn = null,
    catalogFetcherOverride = null,
  } = {}
) => {
  const [{ budget }, wardrobeGarments] = await Promise.all([
    getUserSpendingAndBudgetSummary(userId, { PurchaseModel, UserProfileModel }),
    GarmentModel.find({ userId }).lean(),
  ]);

  const explicitMaxInr =
    maxBudgetInr && Number(maxBudgetInr) > 0 ? Math.round(Number(maxBudgetInr)) : null;
  const effectiveMaxInr =
    explicitMaxInr ??
    budget.remainingMonthlyBudgetInr ??
    budget.activeMonthlyBudgetInr ??
    null;

  const ownedCategories = new Set(
    wardrobeGarments.map((g) => String(g.category || '').toLowerCase()).filter(Boolean)
  );
  const gapHints = ['topwear', 'bottomwear', 'outerwear', 'footwear', 'accessories'].filter(
    (c) => !ownedCategories.has(c)
  );

  const searchQuery =
    normalizeShoppingSearchQuery(query) ||
    (gapHints[0] ? `${gapHints[0]} men women` : `${category} india`);
  const shoppingSlot = mapDealCategoryToShoppingSlot(category, searchQuery);

  let catalogRes;
  if (typeof fetchLiveCatalogFn === 'function') {
    catalogRes = await fetchLiveCatalogFn({
      itemName: searchQuery,
      slot: shoppingSlot,
      label: searchQuery,
      searchQuery,
      userId,
      effectiveBudget: explicitMaxInr ? { maxInr: explicitMaxInr } : null,
    });
  } else {
    const activeFetcher =
      typeof catalogFetcherOverride === 'function'
        ? catalogFetcherOverride
        : ({ slot: fSlot, label: fLabel, occasion: fOccasion, query: fQuery, fallbackQuery: fFallback, effectiveBudget: fBudget }) =>
            searchSerpApiShoppingProducts({
              slot: fSlot,
              label: fLabel,
              occasion: fOccasion,
              query: fQuery,
              fallbackQuery: fFallback,
              effectiveBudget: fBudget,
              userId,
            });

    catalogRes = await fetchApprovedCatalogProducts({
      slot: shoppingSlot,
      label: searchQuery,
      searchQuery,
      occasion: null,
      budgetPreference: 'flexible',
      overallBudgetInr: explicitMaxInr,
      catalogFetcher: activeFetcher,
    });
  }

  const rawProducts = Array.isArray(catalogRes?.products) ? catalogRes.products : [];
  const enrichedDeals = [];
  let filteredOutDuplicates = 0;
  let filteredOutOverBudget = 0;

  const applyStrictBudgetFilter = explicitMaxInr !== null || Boolean(onlyVerifiedDiscounts);
  const budgetCapForFiltering = applyStrictBudgetFilter ? effectiveMaxInr : null;

  for (const prod of rawProducts) {
    const discount = validateVerifiedDiscount(prod);
    if (onlyVerifiedDiscounts && !discount.isVerifiedDiscount) {
      continue;
    }
    if (budgetCapForFiltering !== null && discount.priceInr !== null && discount.priceInr > budgetCapForFiltering) {
      filteredOutOverBudget += 1;
      continue;
    }
    if (isLikelyDuplicateOfWardrobe(prod.title || prod.name, category, wardrobeGarments)) {
      filteredOutDuplicates += 1;
      continue;
    }

    const pairings = findOwnedPairingsForMissingItem(
      { item: prod.title || searchQuery, slot: shoppingSlot, category },
      wardrobeGarments
    );
    const pairsWithSummary = buildPairsWithSummaryText(pairings);

    enrichedDeals.push({
      id: prod.id || prod.product_id || `${prod.retailer || 'deal'}-${enrichedDeals.length}`,
      title: prod.title || prod.name || 'Product',
      retailer: prod.retailer || prod.source || 'Retailer',
      url: prod.url || prod.link || null,
      imageUrl: prod.imageUrl || prod.thumbnail || null,
      priceInr: discount.priceInr,
      originalPriceInr: discount.originalPriceInr,
      discountPercent: discount.discountPercent,
      savingsInr: discount.savingsInr,
      isVerifiedDiscount: discount.isVerifiedDiscount,
      badgeLabel: discount.badgeLabel,
      productStatusLabel: discount.isVerifiedDiscount
        ? 'Verified discount'
        : 'Verified product (no discount data)',
      withinBudget: effectiveMaxInr === null || (discount.priceInr !== null && discount.priceInr <= effectiveMaxInr),
      pairsWithOwned: pairings,
      pairsWithSummary,
    });
  }

  enrichedDeals.sort((a, b) => {
    if (a.isVerifiedDiscount !== b.isVerifiedDiscount) {
      return a.isVerifiedDiscount ? -1 : 1;
    }
    return b.discountPercent - a.discountPercent;
  });

  return {
    query: searchQuery,
    category,
    effectiveMaxInr,
    budgetContext: {
      activeMonthlyBudgetInr: budget.activeMonthlyBudgetInr,
      remainingMonthlyBudgetInr: budget.remainingMonthlyBudgetInr,
      currentMonthSpentInr: budget.currentMonthSpentInr,
    },
    wardrobeGapHints: gapHints,
    providerStatus: catalogRes?.integrationStatus || catalogRes?.providerStatus || 'ok',
    providerMessage: catalogRes?.note || catalogRes?.providerMessage || null,
    deals: enrichedDeals,
    retailerSearchLinks: buildDirectQueryRetailerLinks(searchQuery, { maxInr: effectiveMaxInr }),
    filteredOutDuplicates,
    filteredOutOverBudget,
  };
};

const ROI_SLOT_GROUP = (category = '') => {
  const c = String(category || '').toLowerCase();
  if (/(shirt|t-shirt|tshirt|tee|top|polo|kurta|blouse)/.test(c)) return 'top';
  if (/(trouser|jean|pant|trackpant|jogger|chino|short|skirt)/.test(c)) return 'bottom';
  if (/(jacket|coat|blazer|hoodie|sweater|cardigan|sweatshirt)/.test(c)) return 'outer';
  if (/(shoe|sneaker|boot|loafer|sandal|heel|footwear)/.test(c)) return 'footwear';
  return 'accessory';
};

/**
 * Transparent ROI metrics for a single garment.
 * Never invents purchase prices or wear counts; returns `null` when data is unavailable.
 */
export const computeGarmentRoiMetrics = (garment = {}, allGarments = []) => {
  if (!garment || typeof garment !== 'object') return null;

  const hasPrice =
    garment.purchasePrice !== null &&
    garment.purchasePrice !== undefined &&
    Number.isFinite(Number(garment.purchasePrice)) &&
    Number(garment.purchasePrice) >= 0;
  const purchasePriceInr = hasPrice ? Math.round(Number(garment.purchasePrice) * 100) / 100 : null;
  const wearCount =
    garment.wearCount !== null &&
    garment.wearCount !== undefined &&
    Number.isFinite(Number(garment.wearCount))
      ? Math.max(0, Math.round(Number(garment.wearCount)))
      : 0;

  let costPerWearInr = null;
  let cpwStatus = 'missing_price';
  if (hasPrice && wearCount > 0) {
    costPerWearInr = Math.round((purchasePriceInr / wearCount) * 100) / 100;
    cpwStatus = 'calculated';
  } else if (hasPrice && wearCount === 0) {
    cpwStatus = 'unworn';
  }

  // Versatility: how many complementary pieces exist in the user's wardrobe
  const ownId = garment._id ? String(garment._id) : null;
  const ownGroup = ROI_SLOT_GROUP(garment.category);
  const peers = (Array.isArray(allGarments) ? allGarments : []).filter(
    (g) => g && (!ownId || String(g._id || '') !== ownId)
  );
  const compatiblePeers = peers.filter(
    (p) => ROI_SLOT_GROUP(p.category) !== ownGroup
  ).length;

  let valueLabel = 'Insufficient data';
  if (costPerWearInr !== null) {
    if (costPerWearInr <= 150) valueLabel = 'Strong value';
    else if (costPerWearInr <= 400) valueLabel = 'Moderate value';
    else valueLabel = 'Underused value';
  } else if (cpwStatus === 'unworn') {
    valueLabel = 'Unworn — wear to unlock ROI';
  }

  const missingData = [];
  if (!hasPrice) missingData.push('purchasePrice');
  if (wearCount === 0) missingData.push('wearHistory');

  return {
    purchasePriceInr,
    wearCount,
    costPerWearInr,
    cpwStatus,
    compatiblePeers,
    valueLabel,
    missingData,
  };
};

/**
 * Computes wardrobe-level utilization & ROI summary strictly from recorded data.
 */
export const computeWardrobeRoiSummary = (garments = []) => {
  const list = Array.isArray(garments) ? garments : [];
  const totalItems = list.length;
  const wornItems = list.filter((g) => Number(g?.wearCount || 0) > 0).length;
  const unwornItems = totalItems - wornItems;
  const utilizationRatePct =
    totalItems > 0 ? Math.round((wornItems / totalItems) * 100) : null;

  const metrics = list.map((g) => ({
    garmentId: String(g?._id || ''),
    name: g?.name || '',
    category: g?.category || '',
    ...computeGarmentRoiMetrics(g, list),
  }));

  const calculatedCpw = metrics.filter((m) => m.costPerWearInr !== null);
  const averageCostPerWearInr =
    calculatedCpw.length > 0
      ? Math.round(
          (calculatedCpw.reduce((s, m) => s + m.costPerWearInr, 0) / calculatedCpw.length) * 100
        ) / 100
      : null;

  const bestValueItems = [...calculatedCpw]
    .sort((a, b) => a.costPerWearInr - b.costPerWearInr)
    .slice(0, 3);

  const underusedItems = metrics
    .filter((m) => m.wearCount === 0 || (m.costPerWearInr !== null && m.costPerWearInr > 400))
    .slice(0, 5);

  const totalTrackedSpendInr = metrics.reduce(
    (sum, m) => sum + (m.purchasePriceInr ?? 0),
    0
  );

  return {
    totalItems,
    wornItems,
    unwornItems,
    utilizationRatePct,
    pricedItemsCount: metrics.filter((m) => m.purchasePriceInr !== null).length,
    totalTrackedSpendInr:
      metrics.some((m) => m.purchasePriceInr !== null)
        ? Math.round(totalTrackedSpendInr * 100) / 100
        : null,
    averageCostPerWearInr,
    bestValueItems,
    underusedItems,
  };
};

/**
 * Scores a shopping product candidate on ROI (gap fill + versatility + budget fit + verified discount).
 * Never recommends a product merely because it is discounted.
 */
export const scorePurchaseCandidateRoi = (
  candidate = {},
  {
    garments = [],
    remainingBudgetInr = null,
    missingCategories = [],
    isDuplicateRisk = false,
  } = {}
) => {
  if (isDuplicateRisk) {
    return {
      roiScore: 15,
      fillsGap: false,
      withinBudget: false,
      duplicateRisk: true,
      reasons: ['Similar item already exists in your wardrobe.'],
    };
  }

  let score = 45;
  const reasons = [];
  const normCat = String(candidate.category || '').toLowerCase();
  const fillsGap = missingCategories.some((mc) =>
    String(mc || '').toLowerCase().includes(normCat) ||
    normCat.includes(String(mc || '').toLowerCase())
  );
  if (fillsGap) {
    score += 25;
    reasons.push('Fills an identified wardrobe gap.');
  }

  const pairingsCount = Array.isArray(candidate.pairsWithOwned)
    ? candidate.pairsWithOwned.length
    : 0;
  if (pairingsCount > 0) {
    score += Math.min(18, pairingsCount * 6);
    reasons.push(`Pairs with ${pairingsCount} owned garment(s).`);
  }

  const price = Number(candidate.priceInr);
  const hasPrice = Number.isFinite(price) && price > 0;
  const withinBudget =
    remainingBudgetInr === null || (hasPrice && price <= remainingBudgetInr);
  if (hasPrice && remainingBudgetInr !== null) {
    if (withinBudget) {
      score += 10;
      reasons.push('Fits within remaining monthly budget.');
    } else {
      score -= 20;
      reasons.push('Exceeds remaining monthly budget.');
    }
  }

  if (candidate.isVerifiedDiscount && fillsGap && withinBudget) {
    score += 5;
    reasons.push('Verified discount on a needed gap item.');
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  return {
    roiScore: clamped,
    fillsGap,
    withinBudget,
    duplicateRisk: false,
    ownedCount: Array.isArray(garments) ? garments.length : 0,
    reasons,
  };
};

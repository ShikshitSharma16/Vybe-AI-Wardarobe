import {
  analyzeSpendingHistory,
  computeWardrobeRoiSummary,
  findWardrobeAwareDeals,
  getUserSpendingAndBudgetSummary,
  updateUserShoppingBudget,
} from '../services/budgetIntelligenceService.js';
import Garment from '../models/Garment.js';
import {
  completeGmailOAuthCallback,
  createGmailAuthUrl,
  disconnectGmailSource,
  getGmailConfigStatus,
  isGmailOAuthConfigured,
  syncGmailPurchasesForUser,
} from '../services/gmailPurchaseService.js';
import { createUserWindowRateLimiter } from '../services/llmStylingService.js';
import {
  createManualPurchaseRecord,
  deletePurchaseRecord,
  importPurchaseAndSyncWardrobe,
  listPendingWardrobeImports,
  listPurchaseRecords,
  listSourceStatuses,
  resolvePendingWardrobeImport,
} from '../services/purchaseHistoryService.js';

const syncRateLimiter = createUserWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 });

export const getShoppingIntelligenceOverview = async (req, res, next) => {
  try {
    const userId = req.userId;
    const [summary, sources, purchases, pendingImports, garments] = await Promise.all([
      getUserSpendingAndBudgetSummary(userId),
      listSourceStatuses(userId),
      listPurchaseRecords(userId, { limit: 100 }),
      listPendingWardrobeImports(userId),
      Garment.find({ userId }).lean(),
    ]);

    res.json({
      gmailConfigured: isGmailOAuthConfigured(),
      gmailConfigStatus: getGmailConfigStatus(),
      sources,
      spending: summary.spending,
      budget: summary.budget,
      purchases,
      pendingImports,
      roiSummary: computeWardrobeRoiSummary(garments),
    });
  } catch (err) {
    next(err);
  }
};

export const listUserPurchases = async (req, res, next) => {
  try {
    const { status, source, limit } = req.query || {};
    const purchases = await listPurchaseRecords(req.userId, { status, source, limit });
    const spending = analyzeSpendingHistory(purchases);
    res.json({ purchases, spending });
  } catch (err) {
    next(err);
  }
};

export const addManualPurchase = async (req, res, next) => {
  try {
    const result = await createManualPurchaseRecord(req.userId, req.body);
    const summary = await getUserSpendingAndBudgetSummary(req.userId);
    res.status(result.action === 'created' ? 201 : 200).json({
      purchase: result.record,
      action: result.action,
      spending: summary.spending,
      budget: summary.budget,
    });
  } catch (err) {
    next(err);
  }
};

export const removePurchase = async (req, res, next) => {
  try {
    const deleted = await deletePurchaseRecord(req.userId, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Purchase record not found.' });
    }
    const summary = await getUserSpendingAndBudgetSummary(req.userId);
    res.json({ deleted: true, spending: summary.spending, budget: summary.budget });
  } catch (err) {
    next(err);
  }
};

export const saveMonthlyBudget = async (req, res, next) => {
  try {
    const { monthlyBudgetInr, categoryBudgetsInr } = req.body || {};
    await updateUserShoppingBudget(req.userId, { monthlyBudgetInr, categoryBudgetsInr });
    const summary = await getUserSpendingAndBudgetSummary(req.userId);
    res.json({ spending: summary.spending, budget: summary.budget });
  } catch (err) {
    next(err);
  }
};

export const startGmailConnect = async (req, res, next) => {
  try {
    const { authUrl } = createGmailAuthUrl(req.userId);
    res.json({ authUrl, configured: true });
  } catch (err) {
    if (err.code === 'GMAIL_NOT_CONFIGURED') {
      const status = getGmailConfigStatus();
      return res.status(503).json({
        configured: false,
        code: 'GMAIL_NOT_CONFIGURED',
        missingVars: status.missingVars,
        error:
          'Gmail OAuth is not configured on this backend server. Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in backend/.env and restart the server.',
      });
    }
    next(err);
  }
};

export const handleGmailOAuthCallback = async (req, res) => {
  const { code, state, error } = req.query || {};
  if (error) {
    return res
      .status(400)
      .send('<html><body><h3>Gmail connection cancelled.</h3><p>You can close this window and return to VYBE.</p></body></html>');
  }
  if (!code || !state) {
    return res
      .status(400)
      .send('<html><body><h3>Missing OAuth code or state.</h3><p>Please retry connecting Gmail from VYBE.</p></body></html>');
  }

  try {
    const result = await completeGmailOAuthCallback({ code: String(code), state: String(state) });
    return res.status(200).send(
      `<html><body style="font-family:sans-serif;padding:24px;"><h3>Gmail connected to VYBE</h3><p>Account: ${String(result.accountEmail || 'Connected')}</p><p>Initial 12-month import complete (${result.syncResult?.importedCount || 0} added). You may close this window and return to VYBE.</p></body></html>`
    );
  } catch (err) {
    return res
      .status(err.statusCode || 400)
      .send(`<html><body><h3>Gmail connection failed</h3><p>${String(err.message || 'Please try again.')}</p></body></html>`);
  }
};

export const triggerGmailSync = async (req, res, next) => {
  try {
    const gate = syncRateLimiter.consume(req.userId);
    if (!gate.allowed) {
      return res.status(429).json({
        error: 'Too many sync requests. Please wait a moment before syncing again.',
        retryAfterSeconds: gate.retryAfterSeconds,
      });
    }
    const syncResult = await syncGmailPurchasesForUser(req.userId);
    const [summary, sources, purchases] = await Promise.all([
      getUserSpendingAndBudgetSummary(req.userId),
      listSourceStatuses(req.userId),
      listPurchaseRecords(req.userId, { limit: 100 }),
    ]);
    res.json({ syncResult, sources, spending: summary.spending, budget: summary.budget, purchases });
  } catch (err) {
    next(err);
  }
};

export const disconnectGmail = async (req, res, next) => {
  try {
    const deleteRecords = Boolean(req.body?.deleteRecords);
    const result = await disconnectGmailSource(req.userId, { deleteRecords });
    const [summary, sources] = await Promise.all([
      getUserSpendingAndBudgetSummary(req.userId),
      listSourceStatuses(req.userId),
    ]);
    res.json({ ...result, sources, spending: summary.spending, budget: summary.budget });
  } catch (err) {
    next(err);
  }
};

export const searchBudgetAwareSales = async (req, res, next) => {
  try {
    const { query, category, maxBudgetInr, onlyVerifiedDiscounts } = req.body || {};
    const result = await findWardrobeAwareDeals(req.userId, {
      query,
      category,
      maxBudgetInr,
      onlyVerifiedDiscounts: Boolean(onlyVerifiedDiscounts),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
};

export const importPurchaseOrder = async (req, res, next) => {
  try {
    const result = await importPurchaseAndSyncWardrobe(req.userId, req.body || {});
    res.status(result.duplicatePurchase ? 200 : 201).json({
      success: true,
      ...result,
    });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};

export const getPendingImports = async (req, res, next) => {
  try {
    const pendingImports = await listPendingWardrobeImports(req.userId);
    res.json({ success: true, count: pendingImports.length, pendingImports });
  } catch (err) {
    next(err);
  }
};

export const resolvePendingImport = async (req, res, next) => {
  try {
    const { purchaseId, itemIndex } = req.params;
    const { action, overrides } = req.body || {};
    const result = await resolvePendingWardrobeImport(req.userId, {
      purchaseId,
      itemIndex,
      action,
      overrides: overrides || {},
    });
    res.json({ success: true, ...result });
  } catch (err) {
    if (err?.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};

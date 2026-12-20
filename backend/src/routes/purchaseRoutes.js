import { Router } from 'express';
import { requireAuth } from '../middleware/userContext.js';
import {
  addManualPurchase,
  disconnectGmail,
  getPendingImports,
  getShoppingIntelligenceOverview,
  handleGmailOAuthCallback,
  importPurchaseOrder,
  listUserPurchases,
  removePurchase,
  resolvePendingImport,
  saveMonthlyBudget,
  searchBudgetAwareSales,
  startGmailConnect,
  triggerGmailSync,
} from '../controllers/purchaseController.js';

const router = Router();

// OAuth redirect callback from Google (authenticated via HMAC-signed state bound to userId)
router.get('/sources/gmail/callback', handleGmailOAuthCallback);

// All remaining purchase, source, budget, and sale intelligence endpoints require JWT auth
router.use(requireAuth);

router.get('/overview', getShoppingIntelligenceOverview);
router.get('/', listUserPurchases);
router.post('/manual', addManualPurchase);
router.post('/import', importPurchaseOrder);
router.get('/imports/pending', getPendingImports);
router.post('/imports/:purchaseId/items/:itemIndex/resolve', resolvePendingImport);
router.delete('/:id', removePurchase);
router.put('/budget', saveMonthlyBudget);
router.post('/sources/gmail/connect', startGmailConnect);
router.post('/sources/gmail/sync', triggerGmailSync);
router.post('/sources/gmail/disconnect', disconnectGmail);
router.post('/sales/search', searchBudgetAwareSales);

export default router;

import crypto from 'node:crypto';
import { PurchaseRecord, PURCHASE_STATUSES } from '../models/PurchaseRecord.js';
import { ConnectedSource } from '../models/ConnectedSource.js';
import Garment from '../models/Garment.js';

/**
 * Source Adapter Registry
 *
 * Defines the canonical integration contract for every purchase-history source.
 * Only Gmail OAuth (`gmail.readonly`) and authenticated Manual Entry are active
 * today; official retailer APIs, Android Companion notifications, and SMS
 * adapters have explicit, zero-cost extension contracts.
 */
export const SOURCE_ADAPTERS = {
  gmail: {
    sourceType: 'gmail',
    label: 'Gmail Receipts (OAuth)',
    mode: 'automatic',
    supported: true,
    requiresOAuth: true,
    scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    description:
      'Imports the last 12 months of wardrobe & shopping order confirmations, invoices, shipping updates, and refunds, then syncs incrementally.',
  },
  retailer_api: {
    sourceType: 'retailer_api',
    label: 'Official Retailer APIs',
    mode: 'automatic',
    supported: false,
    requiresOAuth: false,
    scopes: [],
    description:
      'Amazon India, Myntra, Flipkart, and Ajio do not offer free public consumer order-history APIs. Use Gmail receipt sync or manual entry.',
  },
  android_notification: {
    sourceType: 'android_notification',
    label: 'Android Shopping Companion',
    mode: 'automatic',
    supported: false,
    requiresOAuth: false,
    scopes: [],
    description:
      'Reserved adapter for user-consented Android order notification capture in a future Companion build.',
  },
  sms: {
    sourceType: 'sms',
    label: 'SMS Order Alerts',
    mode: 'automatic',
    supported: false,
    requiresOAuth: false,
    scopes: [],
    description:
      'Reserved adapter for user-consented SMS merchant transaction parsing.',
  },
  retailer_export: {
    sourceType: 'retailer_export',
    label: 'Order Export Import',
    mode: 'import',
    supported: true,
    requiresOAuth: false,
    scopes: [],
    description:
      'Import structured order JSON exported from supported sources. Verified complete clothing items auto-add to your wardrobe; incomplete items wait for review.',
  },
  manual: {
    sourceType: 'manual',
    label: 'Manual Purchase Entry',
    mode: 'manual',
    supported: true,
    requiresOAuth: false,
    scopes: [],
    description:
      'Fallback entry for cash, offline store, or unlinked purchases. Clearly marked as manual.',
  },
};

const STATUS_PROGRESSION_RANK = {
  'Needs review': 1,
  'Pending verification': 2,
  Confirmed: 3,
  Delivered: 4,
  'Partially refunded': 5,
  Refunded: 6,
  Cancelled: 7,
};

const normalizeToken = (value) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const normalizeCategoryName = (rawCategory, itemName = '') => {
  const combined = `${rawCategory || ''} ${itemName || ''}`.toLowerCase();
  if (/(shoe|sneaker|boot|loafer|sandal|heel|slipper|footwear)/.test(combined)) {
    return 'Footwear';
  }
  if (/(jacket|coat|blazer|hoodie|sweater|cardigan|sweatshirt|outerwear)/.test(combined)) {
    return 'Outerwear';
  }
  if (/(jean|trouser|pant|trackpant|jogger|chino|short|skirt|bottom)/.test(combined)) {
    return 'Bottomwear';
  }
  if (/(shirt|t-shirt|tshirt|tee|top|kurta|polo|dress|blouse)/.test(combined)) {
    return 'Topwear';
  }
  if (/(watch|belt|sunglass|cap|hat|bag|wallet|scarf|tie|bracelet|sock|accessory)/.test(combined)) {
    return 'Accessories';
  }
  if (/(perfume|fragrance|cologne|eau de|mist|deo)/.test(combined)) {
    return 'Fragrance';
  }
  return rawCategory && String(rawCategory).trim() ? String(rawCategory).trim() : 'Apparel';
};

export const buildPurchaseDedupKey = ({
  source = 'manual',
  retailer = '',
  orderId = null,
  orderDate = new Date(),
  totalAmount = 0,
  items = [],
}) => {
  const normRetailer = normalizeToken(retailer) || 'unknown';
  const normOrderId = orderId ? String(orderId).trim().toUpperCase().replace(/\s+/g, '') : '';
  if (normOrderId) {
    return `order::${normRetailer}::${normOrderId}`;
  }
  const dateObj = orderDate instanceof Date ? orderDate : new Date(orderDate);
  const dateKey = Number.isNaN(dateObj.getTime())
    ? 'unknown-date'
    : dateObj.toISOString().slice(0, 10);
  const firstItem = normalizeToken(items?.[0]?.name || '');
  const roundedTotal = Math.round(Number(totalAmount || 0) * 100);
  const digest = crypto
    .createHash('sha256')
    .update(`${source}|${normRetailer}|${dateKey}|${roundedTotal}|${firstItem}`)
    .digest('hex')
    .slice(0, 20);
  return `fallback::${normRetailer}::${digest}`;
};

export const computeNetAmount = ({ totalAmount = 0, refundedAmount = 0, status = 'Confirmed' }) => {
  const total = Math.max(0, Number(totalAmount) || 0);
  const refunded = Math.max(0, Number(refundedAmount) || 0);
  if (status === 'Cancelled' || status === 'Refunded') {
    return 0;
  }
  return Math.max(0, Math.round((total - refunded) * 100) / 100);
};

const mergeLineItems = (existingItems = [], incomingItems = [], incomingStatus = 'Confirmed') => {
  if (!Array.isArray(incomingItems) || incomingItems.length === 0) {
    return existingItems;
  }
  if (!Array.isArray(existingItems) || existingItems.length === 0) {
    return incomingItems;
  }

  const byKey = new Map();
  for (const item of existingItems) {
    const key = normalizeToken(item.name);
    byKey.set(key, { ...item });
  }

  for (const inc of incomingItems) {
    const key = normalizeToken(inc.name);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...inc });
      continue;
    }
    const nextStatus =
      (STATUS_PROGRESSION_RANK[inc.status || incomingStatus] || 0) >=
      (STATUS_PROGRESSION_RANK[prev.status] || 0)
        ? inc.status || incomingStatus
        : prev.status;

    byKey.set(key, {
      ...prev,
      category: prev.category && prev.category !== 'Other' ? prev.category : inc.category,
      subcategory: prev.subcategory || inc.subcategory || '',
      color: prev.color || inc.color || '',
      quantity: Math.max(Number(prev.quantity || 1), Number(inc.quantity || 1)),
      unitPrice: prev.unitPrice ?? inc.unitPrice ?? null,
      lineTotal: prev.lineTotal ?? inc.lineTotal ?? null,
      status: nextStatus,
      refundedAmount: Math.max(Number(prev.refundedAmount || 0), Number(inc.refundedAmount || 0)),
      sku: prev.sku || inc.sku || '',
    });
  }

  return Array.from(byKey.values());
};

const resolveMergedStatus = (existingStatus, incomingStatus, totalAmount, refundedAmount) => {
  if (incomingStatus === 'Cancelled' || existingStatus === 'Cancelled') {
    return 'Cancelled';
  }
  if (incomingStatus === 'Refunded' || (totalAmount > 0 && refundedAmount >= totalAmount)) {
    return 'Refunded';
  }
  if (incomingStatus === 'Partially refunded' || refundedAmount > 0) {
    return 'Partially refunded';
  }
  const existingRank = STATUS_PROGRESSION_RANK[existingStatus] || 0;
  const incomingRank = STATUS_PROGRESSION_RANK[incomingStatus] || 0;
  if (incomingRank >= existingRank) {
    return PURCHASE_STATUSES.includes(incomingStatus) ? incomingStatus : existingStatus;
  }
  return existingStatus;
};

/**
 * Upserts a parsed purchase record into MongoDB, merging confirmation,
 * shipment, delivery, cancellation, and partial/full refund updates into
 * a single canonical order record per user.
 */
export const upsertPurchaseRecord = async (
  userId,
  payload,
  { PurchaseModel = PurchaseRecord } = {}
) => {
  if (!userId) {
    throw new Error('userId is required to store a purchase record');
  }

  const normalizedItems = (Array.isArray(payload.items) ? payload.items : [])
    .filter((item) => item && String(item.name || '').trim())
    .map((item) => ({
      name: String(item.name).trim().slice(0, 200),
      category: normalizeCategoryName(item.category, item.name),
      subcategory: item.subcategory ? String(item.subcategory).trim().slice(0, 60) : '',
      color: item.color ? String(item.color).trim().slice(0, 40) : '',
      quantity: Math.max(1, Number(item.quantity) || 1),
      unitPrice:
        item.unitPrice !== undefined && item.unitPrice !== null && Number.isFinite(Number(item.unitPrice))
          ? Math.max(0, Number(item.unitPrice))
          : null,
      lineTotal:
        item.lineTotal !== undefined && item.lineTotal !== null && Number.isFinite(Number(item.lineTotal))
          ? Math.max(0, Number(item.lineTotal))
          : null,
      status: PURCHASE_STATUSES.includes(item.status)
        ? item.status
        : PURCHASE_STATUSES.includes(payload.status)
          ? payload.status
          : 'Confirmed',
      refundedAmount: Math.max(0, Number(item.refundedAmount) || 0),
      sku: item.sku ? String(item.sku).trim().slice(0, 80) : '',
    }));

  const totalAmount = Math.max(0, Number(payload.totalAmount) || 0);
  const refundedAmount = Math.max(0, Number(payload.refundedAmount) || 0);
  const status = PURCHASE_STATUSES.includes(payload.status) ? payload.status : 'Confirmed';
  const dedupKey = payload.dedupKey || buildPurchaseDedupKey({ ...payload, totalAmount, items: normalizedItems });

  const existing = await PurchaseModel.findOne({ userId, dedupKey });

  if (!existing) {
    const netAmount = computeNetAmount({ totalAmount, refundedAmount, status });
    const created = await PurchaseModel.create({
      userId,
      source: payload.source || 'manual',
      sourceLabel: payload.sourceLabel || SOURCE_ADAPTERS[payload.source || 'manual']?.label || 'Manual entry',
      sourceMessageId: payload.sourceMessageId || null,
      sourceThreadId: payload.sourceThreadId || null,
      dedupKey,
      retailer: String(payload.retailer || 'Unknown Retailer').trim().slice(0, 100),
      orderId: payload.orderId ? String(payload.orderId).trim().slice(0, 120) : null,
      orderDate: payload.orderDate ? new Date(payload.orderDate) : new Date(),
      currency: String(payload.currency || 'INR').trim().toUpperCase().slice(0, 8),
      items: normalizedItems,
      subtotalAmount:
        payload.subtotalAmount !== undefined && payload.subtotalAmount !== null
          ? Math.max(0, Number(payload.subtotalAmount) || 0)
          : null,
      shippingAmount: Math.max(0, Number(payload.shippingAmount) || 0),
      taxAmount: Math.max(0, Number(payload.taxAmount) || 0),
      discountAmount: Math.max(0, Number(payload.discountAmount) || 0),
      totalAmount,
      refundedAmount,
      netAmount,
      status,
      extractionConfidence: payload.extractionConfidence || (payload.source === 'manual' ? 'high' : 'medium'),
      verificationStatus:
        payload.verificationStatus ||
        (status === 'Needs review' ? 'needs_review' : payload.source === 'manual' ? 'manual' : 'verified'),
      needsReviewReason: payload.needsReviewReason || null,
      notes: payload.notes || null,
      statusHistory: [
        {
          status,
          updatedAt: new Date(),
          sourceMessageId: payload.sourceMessageId || null,
          note: payload.statusNote || '',
        },
      ],
    });

    return { record: created, action: 'created' };
  }

  // Merge update into existing order record
  const mergedTotal =
    totalAmount > 0 && (existing.totalAmount === 0 || existing.extractionConfidence === 'low')
      ? totalAmount
      : existing.totalAmount || totalAmount;
  const mergedRefunded = Math.max(Number(existing.refundedAmount || 0), refundedAmount);
  const mergedStatus = resolveMergedStatus(existing.status, status, mergedTotal, mergedRefunded);
  const mergedItems = mergeLineItems(existing.items, normalizedItems, mergedStatus);
  const mergedNet = computeNetAmount({
    totalAmount: mergedTotal,
    refundedAmount: mergedRefunded,
    status: mergedStatus,
  });

  existing.totalAmount = mergedTotal;
  existing.refundedAmount = mergedRefunded;
  existing.netAmount = mergedNet;
  existing.status = mergedStatus;
  existing.items = mergedItems;
  if (payload.shippingAmount > 0 && existing.shippingAmount === 0) {
    existing.shippingAmount = Number(payload.shippingAmount);
  }
  if (payload.taxAmount > 0 && existing.taxAmount === 0) {
    existing.taxAmount = Number(payload.taxAmount);
  }
  if (payload.discountAmount > 0 && existing.discountAmount === 0) {
    existing.discountAmount = Number(payload.discountAmount);
  }
  if (existing.extractionConfidence === 'low' && payload.extractionConfidence === 'high') {
    existing.extractionConfidence = 'high';
    existing.verificationStatus = 'verified';
    existing.needsReviewReason = null;
  }

  const alreadyRecordedMsg =
    payload.sourceMessageId &&
    Array.isArray(existing.statusHistory) &&
    existing.statusHistory.some(
      (entry) => entry.sourceMessageId === payload.sourceMessageId && entry.status === mergedStatus
    );

  if (!alreadyRecordedMsg) {
    existing.statusHistory = [
      ...(existing.statusHistory || []),
      {
        status: mergedStatus,
        updatedAt: new Date(),
        sourceMessageId: payload.sourceMessageId || null,
        note: payload.statusNote || '',
      },
    ];
  }

  await existing.save();
  return { record: existing, action: 'updated' };
};

export const createManualPurchaseRecord = async (
  userId,
  input,
  { PurchaseModel = PurchaseRecord } = {}
) => {
  const retailer = String(input?.retailer || '').trim();
  const totalAmount = Number(input?.totalAmount);
  if (!retailer) {
    const err = new Error('Retailer name is required for manual purchase entry.');
    err.statusCode = 400;
    throw err;
  }
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    const err = new Error('A valid positive purchase total is required.');
    err.statusCode = 400;
    throw err;
  }

  const items = Array.isArray(input?.items) && input.items.length > 0
    ? input.items
    : [
        {
          name: String(input?.itemName || `${retailer} purchase`).trim(),
          category: input?.category || 'Apparel',
          quantity: 1,
          unitPrice: totalAmount,
          lineTotal: totalAmount,
        },
      ];

  const status = PURCHASE_STATUSES.includes(input?.status) ? input.status : 'Confirmed';

  return upsertPurchaseRecord(
    userId,
    {
      source: 'manual',
      sourceLabel: 'Manual entry',
      retailer,
      orderId: input?.orderId || null,
      orderDate: input?.orderDate || new Date(),
      currency: input?.currency || 'INR',
      items,
      shippingAmount: Number(input?.shippingAmount) || 0,
      taxAmount: Number(input?.taxAmount) || 0,
      discountAmount: Number(input?.discountAmount) || 0,
      totalAmount,
      refundedAmount: Number(input?.refundedAmount) || 0,
      status,
      extractionConfidence: 'high',
      verificationStatus: 'manual',
      notes: input?.notes ? String(input.notes).trim().slice(0, 300) : null,
    },
    { PurchaseModel }
  );
};

export const listPurchaseRecords = async (
  userId,
  { status = null, source = null, limit = 100 } = {},
  { PurchaseModel = PurchaseRecord } = {}
) => {
  const filter = { userId };
  if (status && PURCHASE_STATUSES.includes(status)) {
    filter.status = status;
  }
  if (source) {
    filter.source = source;
  }
  return PurchaseModel.find(filter)
    .sort({ orderDate: -1, createdAt: -1 })
    .limit(Math.min(250, Math.max(1, Number(limit) || 100)))
    .lean();
};

export const deletePurchaseRecord = async (
  userId,
  recordId,
  { PurchaseModel = PurchaseRecord } = {}
) => {
  const deleted = await PurchaseModel.findOneAndDelete({ _id: recordId, userId });
  return Boolean(deleted);
};

export const deleteAllPurchasesForSource = async (
  userId,
  sourceType,
  { PurchaseModel = PurchaseRecord } = {}
) => {
  const result = await PurchaseModel.deleteMany({ userId, source: sourceType });
  return result?.deletedCount || 0;
};

export const listSourceStatuses = async (
  userId,
  { ConnectedSourceModel = ConnectedSource, PurchaseModel = PurchaseRecord } = {}
) => {
  const [connections, counts] = await Promise.all([
    ConnectedSourceModel.find({ userId }).lean(),
    PurchaseModel.aggregate([
      { $match: { userId } },
      { $group: { _id: '$source', count: { $sum: 1 } } },
    ]),
  ]);

  const byType = new Map(connections.map((c) => [c.sourceType, c]));
  const countBySource = new Map(counts.map((c) => [c._id, c.count]));

  return Object.values(SOURCE_ADAPTERS).map((adapter) => {
    const conn = byType.get(adapter.sourceType);
    return {
      sourceType: adapter.sourceType,
      label: adapter.label,
      mode: adapter.mode,
      supported: adapter.supported,
      requiresOAuth: adapter.requiresOAuth,
      description: adapter.description,
      status: conn?.status || (adapter.supported ? 'disconnected' : 'unavailable'),
      accountEmail: conn?.accountEmail || null,
      connectedAt: conn?.connectedAt || null,
      lastSyncedAt: conn?.lastSyncedAt || null,
      initial12MonthImportCompleted: Boolean(conn?.initial12MonthImportCompleted),
      lastSyncSummary: conn?.lastSyncSummary || null,
      recordCount: countBySource.get(adapter.sourceType) || 0,
    };
  });
};

const isSafeHttpsImageUrl = (url) => {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const assessPurchaseItemForWardrobe = (item = {}, purchaseRecord = {}) => {
  const status = item.status || purchaseRecord.status || 'Confirmed';
  const name = String(item.name || '').trim();
  const normalizedCat = normalizeCategoryName(item.category, name);
  const color = String(item.color || '').trim();
  const imageUrl = String(item.imageUrl || '').trim();
  const confidence = purchaseRecord.extractionConfidence || 'medium';
  const isCancelledOrRefunded = status === 'Cancelled' || status === 'Refunded';
  const isFragrance = normalizedCat === 'Fragrance';

  const missingFields = [];
  if (!name) missingFields.push('name');
  if (!normalizedCat || normalizedCat === 'Apparel' || normalizedCat === 'Other') {
    missingFields.push('category');
  }
  if (!color) missingFields.push('color');
  if (!isSafeHttpsImageUrl(imageUrl)) missingFields.push('imageUrl');

  const eligibleForAutoCreate =
    !isCancelledOrRefunded &&
    !isFragrance &&
    confidence !== 'low' &&
    missingFields.length === 0;

  return {
    eligibleForAutoCreate,
    isCancelledOrRefunded,
    isFragrance,
    confidence,
    missingFields,
    normalizedCategory: normalizedCat,
  };
};

export const findDuplicateGarmentForPurchaseItem = ({
  item = {},
  purchaseRecord = {},
  existingGarments = [],
} = {}) => {
  const orderId = String(purchaseRecord.orderId || '').trim();
  const sku = String(item.sku || '').trim();
  const normName = normalizeToken(item.name || '');
  const normCat = normalizeToken(normalizeCategoryName(item.category, item.name));
  const normColor = normalizeToken(item.color || '');
  const recordIdStr = purchaseRecord._id ? String(purchaseRecord._id) : null;

  for (const g of existingGarments) {
    if (!g) continue;
    if (orderId && g.sourceOrderId && String(g.sourceOrderId).trim() === orderId) {
      if (sku && g.sourceSku && String(g.sourceSku).trim() === sku) return g;
      if (normName && normalizeToken(g.name) === normName) return g;
    }
    if (recordIdStr && g.purchaseRecordId && String(g.purchaseRecordId) === recordIdStr) {
      if (normName && normalizeToken(g.name) === normName) return g;
    }
    if (
      normName &&
      normCat &&
      normColor &&
      normalizeToken(g.name) === normName &&
      normalizeToken(g.category) === normCat &&
      normalizeToken(g.color) === normColor
    ) {
      return g;
    }
  }
  return null;
};

/**
 * Validates and imports a structured purchase order, auto-creating wardrobe
 * garments ONLY when attribute reliability is high/complete, and routing
 * incomplete/uncertain items to pending_review. Never invents images or prices.
 */
export const importPurchaseAndSyncWardrobe = async (
  userId,
  payload = {},
  {
    PurchaseModel = PurchaseRecord,
    GarmentModel = Garment,
  } = {}
) => {
  if (!userId || typeof userId !== 'string') {
    const err = new Error('Authenticated userId is required.');
    err.statusCode = 401;
    throw err;
  }

  const retailer = String(payload.retailer || '').trim();
  if (!retailer) {
    const err = new Error('Retailer name is required for import.');
    err.statusCode = 400;
    throw err;
  }

  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) {
    const err = new Error('At least one clothing line item is required for import.');
    err.statusCode = 400;
    throw err;
  }

  const source = ['gmail', 'retailer_export', 'manual'].includes(payload.source)
    ? payload.source
    : 'retailer_export';
  const orderId = payload.orderId ? String(payload.orderId).trim().slice(0, 120) : null;
  const orderDate = payload.orderDate ? new Date(payload.orderDate) : new Date();
  if (Number.isNaN(orderDate.getTime())) {
    const err = new Error('Invalid orderDate provided.');
    err.statusCode = 400;
    throw err;
  }

  const normalizedItems = rawItems.slice(0, 25).map((raw) => {
    const name = String(raw?.name || '').trim().slice(0, 200);
    const quantity = Math.max(1, Math.round(Number(raw?.quantity) || 1));
    const unitPrice =
      raw?.unitPrice !== undefined && raw?.unitPrice !== null && Number.isFinite(Number(raw.unitPrice))
        ? Math.max(0, Number(raw.unitPrice))
        : null;
    const lineTotal =
      raw?.lineTotal !== undefined && raw?.lineTotal !== null && Number.isFinite(Number(raw.lineTotal))
        ? Math.max(0, Number(raw.lineTotal))
        : unitPrice !== null
          ? Math.round(unitPrice * quantity * 100) / 100
          : null;
    return {
      name,
      category: String(raw?.category || 'Other').trim().slice(0, 60),
      subcategory: String(raw?.subcategory || '').trim().slice(0, 60),
      color: String(raw?.color || '').trim().slice(0, 40),
      quantity,
      unitPrice,
      lineTotal,
      status: PURCHASE_STATUSES.includes(raw?.status) ? raw.status : 'Confirmed',
      refundedAmount: Math.max(0, Number(raw?.refundedAmount) || 0),
      sku: String(raw?.sku || '').trim().slice(0, 80),
      brand: String(raw?.brand || '').trim().slice(0, 80),
      size: String(raw?.size || '').trim().slice(0, 24),
      fabric: String(raw?.fabric || '').trim().slice(0, 60),
      imageUrl: isSafeHttpsImageUrl(raw?.imageUrl) ? String(raw.imageUrl).trim().slice(0, 500) : '',
      linkedGarmentId: null,
      wardrobeImportStatus: 'not_imported',
    };
  }).filter((it) => it.name.length > 0);

  if (normalizedItems.length === 0) {
    const err = new Error('No valid items with a product name were found in the import.');
    err.statusCode = 400;
    throw err;
  }

  const computedTotal = normalizedItems.reduce((sum, it) => sum + (it.lineTotal || 0), 0);
  const totalAmount =
    payload.totalAmount !== undefined &&
    payload.totalAmount !== null &&
    Number.isFinite(Number(payload.totalAmount))
      ? Math.max(0, Number(payload.totalAmount))
      : computedTotal;
  const status = PURCHASE_STATUSES.includes(payload.status) ? payload.status : 'Confirmed';
  const currency = String(payload.currency || 'INR').trim().toUpperCase().slice(0, 8);
  const extractionConfidence = ['high', 'medium', 'low'].includes(payload.extractionConfidence)
    ? payload.extractionConfidence
    : 'high';

  const dedupKey = buildPurchaseDedupKey({
    source,
    retailer,
    orderId,
    orderDate,
    totalAmount,
    items: normalizedItems,
  });

  const existingRecord = await PurchaseModel.findOne({ userId, dedupKey });
  if (existingRecord) {
    return {
      duplicatePurchase: true,
      purchase: existingRecord,
      autoCreatedGarments: [],
      pendingReviewItems: [],
      skippedDuplicates: [],
    };
  }

  const existingGarments = await GarmentModel.find({ userId }).lean();
  const autoCreatedGarments = [];
  const pendingReviewItems = [];
  const skippedDuplicates = [];

  const purchaseDoc = await PurchaseModel.create({
    userId,
    source,
    sourceLabel: source === 'retailer_export' ? 'Order export import' : source,
    dedupKey,
    retailer,
    orderId,
    orderDate,
    currency,
    items: normalizedItems,
    totalAmount,
    refundedAmount: Math.max(0, Number(payload.refundedAmount) || 0),
    netAmount: computeNetAmount({
      totalAmount,
      refundedAmount: Math.max(0, Number(payload.refundedAmount) || 0),
      status,
    }),
    status,
    extractionConfidence,
    verificationStatus: extractionConfidence === 'low' ? 'needs_review' : 'verified',
    notes: payload.notes ? String(payload.notes).trim().slice(0, 300) : null,
    statusHistory: [{ status, updatedAt: new Date(), note: `Imported from ${source}` }],
  });

  for (let i = 0; i < purchaseDoc.items.length; i += 1) {
    const item = purchaseDoc.items[i];
    const dup = findDuplicateGarmentForPurchaseItem({
      item,
      purchaseRecord: purchaseDoc,
      existingGarments,
    });
    if (dup) {
      item.linkedGarmentId = dup._id || null;
      item.wardrobeImportStatus = 'confirmed';
      skippedDuplicates.push({ itemIndex: i, name: item.name, existingGarmentId: String(dup._id || '') });
      continue;
    }

    const assessment = assessPurchaseItemForWardrobe(item, purchaseDoc);
    if (assessment.isCancelledOrRefunded || assessment.isFragrance) {
      item.wardrobeImportStatus = 'not_imported';
      continue;
    }

    if (assessment.eligibleForAutoCreate) {
      const created = await GarmentModel.create({
        userId,
        name: item.name,
        category: assessment.normalizedCategory,
        color: item.color,
        brand: item.brand || '',
        fabric: item.fabric || '',
        subcategory: item.subcategory || '',
        size: item.size || '',
        imageUrl: item.imageUrl,
        purchasePrice: item.unitPrice ?? item.lineTotal ?? null,
        purchaseDate: orderDate,
        retailer,
        source,
        condition: 'new',
        purchaseRecordId: purchaseDoc._id,
        sourceOrderId: orderId,
        sourceSku: item.sku || null,
        cataloguePresentationStatus: 'unavailable',
      });
      item.linkedGarmentId = created._id;
      item.wardrobeImportStatus = 'auto_created';
      existingGarments.push(created);
      autoCreatedGarments.push(created);
    } else {
      item.wardrobeImportStatus = 'pending_review';
      pendingReviewItems.push({
        purchaseId: String(purchaseDoc._id),
        itemIndex: i,
        name: item.name,
        category: assessment.normalizedCategory,
        missingFields: assessment.missingFields,
      });
    }
  }

  if (typeof purchaseDoc.save === 'function') {
    await purchaseDoc.save();
  }

  return {
    duplicatePurchase: false,
    purchase: purchaseDoc,
    autoCreatedGarments,
    pendingReviewItems,
    skippedDuplicates,
  };
};

export const listPendingWardrobeImports = async (
  userId,
  { PurchaseModel = PurchaseRecord } = {}
) => {
  const records = await PurchaseModel.find({
    userId,
    'items.wardrobeImportStatus': 'pending_review',
  })
    .sort({ orderDate: -1 })
    .lean();

  const pending = [];
  for (const rec of records) {
    (rec.items || []).forEach((it, idx) => {
      if (it.wardrobeImportStatus === 'pending_review') {
        const assessment = assessPurchaseItemForWardrobe(it, rec);
        pending.push({
          purchaseId: String(rec._id),
          itemIndex: idx,
          retailer: rec.retailer,
          orderId: rec.orderId,
          orderDate: rec.orderDate,
          currency: rec.currency,
          source: rec.source,
          item: it,
          missingFields: assessment.missingFields,
        });
      }
    });
  }
  return pending;
};

export const resolvePendingWardrobeImport = async (
  userId,
  { purchaseId, itemIndex, action, overrides = {} },
  { PurchaseModel = PurchaseRecord, GarmentModel = Garment } = {}
) => {
  if (!['confirm', 'reject'].includes(action)) {
    const err = new Error('Action must be either "confirm" or "reject".');
    err.statusCode = 400;
    throw err;
  }

  const purchaseDoc = await PurchaseModel.findOne({ _id: purchaseId, userId });
  if (!purchaseDoc) {
    const err = new Error('Purchase record not found for this account.');
    err.statusCode = 404;
    throw err;
  }

  const idx = Number(itemIndex);
  if (!Number.isInteger(idx) || idx < 0 || idx >= (purchaseDoc.items || []).length) {
    const err = new Error('Invalid purchase item index.');
    err.statusCode = 400;
    throw err;
  }

  const item = purchaseDoc.items[idx];
  if (action === 'reject') {
    item.wardrobeImportStatus = 'rejected';
    await purchaseDoc.save();
    return { status: 'rejected', garment: null, purchase: purchaseDoc };
  }

  const finalName = String(overrides.name ?? item.name ?? '').trim();
  const finalCategory = String(
    overrides.category ?? normalizeCategoryName(item.category, finalName)
  ).trim();
  const finalColor = String(overrides.color ?? item.color ?? '').trim();
  const finalImageUrl = String(overrides.imageUrl ?? item.imageUrl ?? '').trim();

  if (!finalName || !finalCategory || !finalColor || !isSafeHttpsImageUrl(finalImageUrl)) {
    const err = new Error(
      'Name, category, color, and a valid https imageUrl are required to confirm a wardrobe garment.'
    );
    err.statusCode = 400;
    throw err;
  }

  const garment = await GarmentModel.create({
    userId,
    name: finalName,
    category: finalCategory,
    color: finalColor,
    brand: String(overrides.brand ?? item.brand ?? '').trim(),
    fabric: String(overrides.fabric ?? item.fabric ?? '').trim(),
    size: String(overrides.size ?? item.size ?? '').trim(),
    subcategory: String(overrides.subcategory ?? item.subcategory ?? '').trim(),
    imageUrl: finalImageUrl,
    purchasePrice:
      overrides.purchasePrice !== undefined && overrides.purchasePrice !== null
        ? Math.max(0, Number(overrides.purchasePrice))
        : item.unitPrice ?? item.lineTotal ?? null,
    purchaseDate: purchaseDoc.orderDate || null,
    retailer: purchaseDoc.retailer || '',
    source: purchaseDoc.source || 'manual',
    condition: 'new',
    purchaseRecordId: purchaseDoc._id,
    sourceOrderId: purchaseDoc.orderId || null,
    sourceSku: item.sku || null,
    cataloguePresentationStatus: 'unavailable',
  });

  item.linkedGarmentId = garment._id;
  item.wardrobeImportStatus = 'confirmed';
  item.name = finalName;
  item.color = finalColor;
  item.category = finalCategory;
  item.imageUrl = finalImageUrl;
  await purchaseDoc.save();

  return { status: 'confirmed', garment, purchase: purchaseDoc };
};

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  completeGmailOAuthCallback,
  createGmailAuthUrl,
  decryptRefreshToken,
  disconnectGmailSource,
  encryptRefreshToken,
  getGmailConfigStatus,
  getGmailOAuthConfig,
  parseGmailPurchaseMessage,
  signGmailOAuthState,
  syncGmailPurchasesForUser,
  verifyGmailOAuthState,
} from '../src/services/gmailPurchaseService.js';
import {
  startGmailConnect,
  handleGmailOAuthCallback,
} from '../src/controllers/purchaseController.js';
import {
  createManualPurchaseRecord,
  deletePurchaseRecord,
  listPurchaseRecords,
  upsertPurchaseRecord,
} from '../src/services/purchaseHistoryService.js';
import {
  analyzeSpendingHistory,
  buildDirectQueryRetailerLinks,
  computeBudgetIntelligence,
  findWardrobeAwareDeals,
  validateVerifiedDiscount,
} from '../src/services/budgetIntelligenceService.js';

const b64u = (str) => Buffer.from(str, 'utf8').toString('base64url');

const createInMemoryPurchaseModel = () => {
  const rows = [];
  let seq = 1;

  const wrap = (doc) => ({
    ...doc,
    async save() {
      const idx = rows.findIndex((r) => r._id === doc._id);
      if (idx >= 0) rows[idx] = { ...this };
      return this;
    },
  });

  return {
    rows,
    async findOne(filter) {
      const found = rows.find((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      return found ? wrap({ ...found }) : null;
    },
    async create(data) {
      const doc = { _id: `pur-${seq++}`, createdAt: new Date(), ...data };
      rows.push(doc);
      return wrap({ ...doc });
    },
    find(filter = {}) {
      const matched = rows.filter((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      const chain = {
        sort() {
          return chain;
        },
        limit(n) {
          chain._limit = n;
          return chain;
        },
        async lean() {
          const slice = chain._limit ? matched.slice(0, chain._limit) : matched;
          return slice.map((r) => ({ ...r }));
        },
      };
      return chain;
    },
    async findOneAndDelete(filter) {
      const idx = rows.findIndex((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      if (idx < 0) return null;
      const [removed] = rows.splice(idx, 1);
      return removed;
    },
    async deleteMany(filter) {
      let deletedCount = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const match = Object.entries(filter).every(([k, v]) => rows[i][k] === v);
        if (match) {
          rows.splice(i, 1);
          deletedCount += 1;
        }
      }
      return { deletedCount };
    },
  };
};

const createInMemorySourceModel = () => {
  const rows = [];
  return {
    rows,
    findOne(filter) {
      const found = rows.find((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      const doc = found ? { ...found } : null;
      return {
        select() {
          return Promise.resolve(doc);
        },
        then(res, rej) {
          return Promise.resolve(doc).then(res, rej);
        },
      };
    },
    async findOneAndUpdate(filter, update, opts = {}) {
      const idx = rows.findIndex((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      const setData = update.$set || {};
      if (idx >= 0) {
        rows[idx] = { ...rows[idx], ...setData };
        return { ...rows[idx] };
      }
      if (opts.upsert) {
        const created = { ...filter, ...setData };
        rows.push(created);
        return { ...created };
      }
      return null;
    },
    async updateOne(filter, update) {
      const idx = rows.findIndex((r) =>
        Object.entries(filter).every(([k, v]) => r[k] === v)
      );
      if (idx >= 0) {
        rows[idx] = { ...rows[idx], ...(update.$set || {}) };
      }
      return { modifiedCount: idx >= 0 ? 1 : 0 };
    },
  };
};

test('Gmail OAuth state signing, CSRF validation, and AES-256-GCM token encryption', () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.GOOGLE_REDIRECT_URI = 'http://localhost:3000/api/purchases/sources/gmail/callback';
  process.env.TOKEN_ENCRYPTION_KEY = 'unit-test-encryption-key-32-bytes';

  const { authUrl, state } = createGmailAuthUrl('user-123');
  assert.match(authUrl, /accounts\.google\.com/);
  assert.match(authUrl, /gmail\.readonly/);

  const verified = verifyGmailOAuthState(state);
  assert.equal(verified.valid, true);
  assert.equal(verified.userId, 'user-123');

  const tampered = verifyGmailOAuthState(`${state}x`);
  assert.equal(tampered.valid, false);

  const expiredState = signGmailOAuthState('user-123', { nowMs: Date.now() - 30 * 60 * 1000 });
  assert.equal(verifyGmailOAuthState(expiredState).valid, false);

  const encrypted = encryptRefreshToken('1//test-refresh-token');
  assert.ok(encrypted.iv && encrypted.authTag && encrypted.ciphertext);
  assert.notEqual(encrypted.ciphertext, '1//test-refresh-token');
  assert.equal(decryptRefreshToken(encrypted), '1//test-refresh-token');
});

test('Gmail parser extracts Indian retailer orders, ignores promo/OTP, and flags PDF-only as Needs review', () => {
  const myntraMsg = {
    id: 'msg-1',
    threadId: 'thr-1',
    payload: {
      headers: [
        { name: 'From', value: 'Myntra <orders@myntra.com>' },
        { name: 'Subject', value: 'Order Confirmed #MYN-998877' },
        { name: 'Date', value: '2026-11-10T10:00:00Z' },
      ],
      mimeType: 'text/plain',
      body: {
        data: b64u('Item: Olive Cotton Chino Trousers ₹1,999\nOrder Total: ₹1,999'),
      },
    },
  };

  const parsed = parseGmailPurchaseMessage(myntraMsg);
  assert.ok(parsed);
  assert.equal(parsed.retailer, 'Myntra');
  assert.equal(parsed.orderId, 'MYN-998877');
  assert.equal(parsed.totalAmount, 1999);
  assert.equal(parsed.status, 'Confirmed');
  assert.equal(parsed.items[0].category, 'Bottomwear');

  const promoMsg = {
    id: 'msg-promo',
    payload: {
      headers: [
        { name: 'From', value: 'Myntra <offers@myntra.com>' },
        { name: 'Subject', value: 'Flat 60% off End of Season Sale starts tonight!' },
      ],
      mimeType: 'text/plain',
      body: { data: b64u('Sale starts at midnight. Unsubscribe from promotions.') },
    },
  };
  assert.equal(parseGmailPurchaseMessage(promoMsg), null);

  const pdfOnlyMsg = {
    id: 'msg-pdf',
    payload: {
      headers: [
        { name: 'From', value: 'Amazon India <auto-confirm@amazon.in>' },
        { name: 'Subject', value: 'Your Amazon.in invoice for Order #404-1234567-7654321' },
      ],
      parts: [
        { mimeType: 'text/plain', body: { data: b64u('Please find attached invoice.') } },
        { mimeType: 'application/pdf', filename: 'invoice.pdf', body: {} },
      ],
    },
  };
  const parsedPdf = parseGmailPurchaseMessage(pdfOnlyMsg);
  assert.equal(parsedPdf.status, 'Needs review');
  assert.equal(parsedPdf.extractionConfidence, 'low');
});

test('Order lifecycle deduplication merges confirmation, delivery, partial refund, and cancellation without duplicating spend', async () => {
  const PurchaseModel = createInMemoryPurchaseModel();

  await upsertPurchaseRecord(
    'u1',
    {
      source: 'gmail',
      sourceMessageId: 'm1',
      retailer: 'Amazon India',
      orderId: '404-1111111-2222222',
      orderDate: '2026-10-05T10:00:00Z',
      totalAmount: 3000,
      status: 'Confirmed',
      items: [{ name: 'White Linen Shirt', category: 'Topwear', lineTotal: 3000 }],
    },
    { PurchaseModel }
  );

  await upsertPurchaseRecord(
    'u1',
    {
      source: 'gmail',
      sourceMessageId: 'm2',
      retailer: 'Amazon India',
      orderId: '404-1111111-2222222',
      orderDate: '2026-10-07T10:00:00Z',
      totalAmount: 3000,
      status: 'Delivered',
      items: [{ name: 'White Linen Shirt', category: 'Topwear', lineTotal: 3000 }],
    },
    { PurchaseModel }
  );

  const partial = await upsertPurchaseRecord(
    'u1',
    {
      source: 'gmail',
      sourceMessageId: 'm3',
      retailer: 'Amazon India',
      orderId: '404-1111111-2222222',
      orderDate: '2026-10-09T10:00:00Z',
      totalAmount: 3000,
      refundedAmount: 1000,
      status: 'Partially refunded',
      items: [{ name: 'White Linen Shirt', category: 'Topwear', lineTotal: 3000 }],
    },
    { PurchaseModel }
  );

  assert.equal(PurchaseModel.rows.length, 1);
  assert.equal(partial.action, 'updated');
  assert.equal(partial.record.status, 'Partially refunded');
  assert.equal(partial.record.netAmount, 2000);
});

test('Gmail OAuth callback, 12-month import, incremental sync, and disconnect+delete flow', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  process.env.GOOGLE_REDIRECT_URI = 'http://localhost:3000/api/purchases/sources/gmail/callback';

  const PurchaseModel = createInMemoryPurchaseModel();
  const ConnectedSourceModel = createInMemorySourceModel();
  const state = signGmailOAuthState('u-gmail');

  const mockFetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({ access_token: 'acc-1', refresh_token: 'ref-1' }),
        { status: 200 }
      );
    }
    if (u.includes('/profile')) {
      return new Response(
        JSON.stringify({ emailAddress: 'shopper@gmail.com', historyId: '100' }),
        { status: 200 }
      );
    }
    if (u.includes('/messages?')) {
      return new Response(
        JSON.stringify({ messages: [{ id: 'gm-1' }] }),
        { status: 200 }
      );
    }
    if (u.includes('/messages/gm-1')) {
      return new Response(
        JSON.stringify({
          id: 'gm-1',
          historyId: '101',
          payload: {
            headers: [
              { name: 'From', value: 'Flipkart <orders@flipkart.com>' },
              { name: 'Subject', value: 'Delivered: Order ID OD99887766' },
              { name: 'Date', value: new Date().toUTCString() },
            ],
            mimeType: 'text/plain',
            body: { data: b64u('Item: Black Running Sneakers ₹2,499\nOrder Total: ₹2,499') },
          },
        }),
        { status: 200 }
      );
    }
    if (u.includes('/history?')) {
      return new Response(
        JSON.stringify({
          historyId: '105',
          history: [{ messagesAdded: [{ message: { id: 'gm-2' } }] }],
        }),
        { status: 200 }
      );
    }
    if (u.includes('/messages/gm-2')) {
      return new Response(
        JSON.stringify({
          id: 'gm-2',
          historyId: '105',
          payload: {
            headers: [
              { name: 'From', value: 'Ajio <orders@ajio.com>' },
              { name: 'Subject', value: 'Order Confirmed #AJ123456' },
              { name: 'Date', value: new Date().toUTCString() },
            ],
            mimeType: 'text/plain',
            body: { data: b64u('Item: Navy Denim Jacket ₹3,200\nOrder Total: ₹3,200') },
          },
        }),
        { status: 200 }
      );
    }
    if (u.includes('oauth2.googleapis.com/revoke') && opts.method === 'POST') {
      return new Response('{}', { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const cb = await completeGmailOAuthCallback(
    { code: 'auth-code-1', state },
    { fetchImpl: mockFetch, ConnectedSourceModel, PurchaseModel }
  );
  assert.equal(cb.accountEmail, 'shopper@gmail.com');
  assert.equal(cb.syncResult.mode, 'initial_12_month');
  assert.equal(cb.syncResult.importedCount, 1);

  const inc = await syncGmailPurchasesForUser('u-gmail', {
    fetchImpl: mockFetch,
    ConnectedSourceModel,
    PurchaseModel,
  });
  assert.equal(inc.mode, 'incremental');
  assert.equal(inc.importedCount, 1);
  assert.equal(PurchaseModel.rows.length, 2);

  // User isolation check
  const otherUserRecords = await listPurchaseRecords('other-user', {}, { PurchaseModel });
  assert.equal(otherUserRecords.length, 0);
  const deletedByOther = await deletePurchaseRecord('other-user', PurchaseModel.rows[0]._id, {
    PurchaseModel,
  });
  assert.equal(deletedByOther, false);

  const disc = await disconnectGmailSource('u-gmail', {
    deleteRecords: true,
    fetchImpl: mockFetch,
    ConnectedSourceModel,
    PurchaseModel,
  });
  assert.equal(disc.disconnected, true);
  assert.equal(disc.deletedRecordsCount, 2);
});

test('Spending analysis separates currencies & statuses and computes realistic budget or insufficient-history prompt', async () => {
  const PurchaseModel = createInMemoryPurchaseModel();
  await createManualPurchaseRecord(
    'u-spend',
    {
      retailer: 'Zara',
      itemName: 'Beige Trench Coat',
      category: 'Outerwear',
      totalAmount: 4500,
      orderDate: '2026-11-05T10:00:00Z',
    },
    { PurchaseModel }
  );

  // Insufficient history (<2 confirmed INR orders)
  const earlySummary = analyzeSpendingHistory(PurchaseModel.rows, {
    now: new Date('2026-12-16T10:00:00Z'),
  });
  const earlyBudget = computeBudgetIntelligence(earlySummary, null);
  assert.equal(earlyBudget.suggestedMonthlyBudgetInr, null);
  assert.ok(earlyBudget.insufficientHistoryPrompt);

  // Add second confirmed order + 1 USD order + 1 Cancelled order
  await createManualPurchaseRecord(
    'u-spend',
    {
      retailer: 'Myntra',
      itemName: 'White Sneakers',
      category: 'Footwear',
      totalAmount: 2500,
      orderDate: '2026-12-03T10:00:00Z',
    },
    { PurchaseModel }
  );
  await upsertPurchaseRecord(
    'u-spend',
    {
      source: 'gmail',
      retailer: 'Uniqlo US',
      orderId: 'US-77',
      orderDate: '2026-12-04T10:00:00Z',
      currency: 'USD',
      totalAmount: 50,
      status: 'Confirmed',
      items: [{ name: 'Crew Neck Tee', category: 'Topwear', lineTotal: 50 }],
    },
    { PurchaseModel }
  );
  await upsertPurchaseRecord(
    'u-spend',
    {
      source: 'gmail',
      retailer: 'Flipkart',
      orderId: 'FK-CANCEL',
      orderDate: '2026-12-06T10:00:00Z',
      currency: 'INR',
      totalAmount: 1999,
      status: 'Cancelled',
      items: [{ name: 'Cancelled Shirt', category: 'Topwear', lineTotal: 1999 }],
    },
    { PurchaseModel }
  );

  const summary = analyzeSpendingHistory(PurchaseModel.rows, {
    now: new Date('2026-12-16T10:00:00Z'),
  });
  // USD 50 and Cancelled 1999 must NOT inflate INR spend (4500 + 2500 = 7000)
  assert.equal(summary.last12MonthsSpentInr, 7000);
  assert.equal(summary.currentMonthSpentInr, 2500);
  assert.equal(summary.refundedOrCancelledInrTotal, 1999);
  assert.equal(summary.foreignCurrencyCount, 1);

  const budget = computeBudgetIntelligence(summary, { overallBudgetInr: 4000 });
  assert.ok(budget.suggestedMonthlyBudgetInr > 0);
  assert.equal(budget.activeMonthlyBudgetInr, 4000);
  assert.equal(budget.remainingMonthlyBudgetInr, 1500);
});

test('Verified discount validation and wardrobe-aware deal filtering', async () => {
  const valid = validateVerifiedDiscount({ priceInr: 1400, originalPriceInr: 2000 });
  assert.equal(valid.isVerifiedDiscount, true);
  assert.equal(valid.discountPercent, 30);
  assert.equal(valid.savingsInr, 600);

  const fake = validateVerifiedDiscount({ priceInr: 2000, originalPriceInr: 1500 });
  assert.equal(fake.isVerifiedDiscount, false);

  const missingOrig = validateVerifiedDiscount({ priceInr: 1200 });
  assert.equal(missingOrig.isVerifiedDiscount, false);

  const PurchaseModel = createInMemoryPurchaseModel();
  const GarmentModel = {
    find: () => ({
      lean: async () => [
        { _id: 'g1', name: 'White Cotton Shirt', category: 'Topwear', color: 'White' },
        { _id: 'g2', name: 'Navy Chino Trousers', category: 'Bottomwear', color: 'Navy' },
      ],
    }),
  };
  const UserProfileModel = {
    findOne: () => ({
      lean: async () => ({ overallBudgetInr: 3000 }),
    }),
  };

  const mockCatalogFn = async () => ({
    providerStatus: 'ok',
    products: [
      {
        id: 'p1',
        title: 'White Classic Shirt',
        retailer: 'Myntra',
        priceInr: 1499,
        originalPriceInr: 2499,
        url: 'https://www.myntra.com/p1',
      },
      {
        id: 'p2',
        title: 'Olive Linen Overshirt',
        retailer: 'Ajio',
        priceInr: 1800,
        originalPriceInr: 3000,
        url: 'https://www.ajio.com/p2',
      },
      {
        id: 'p3',
        title: 'Luxury Wool Blazer',
        retailer: 'Tata CLiQ',
        priceInr: 6500,
        originalPriceInr: 8500,
        url: 'https://www.tatacliq.com/p3',
      },
    ],
  });

  const res = await findWardrobeAwareDeals(
    'u-deals',
    { query: 'linen shirt', category: 'Topwear', onlyVerifiedDiscounts: true },
    {
      PurchaseModel,
      UserProfileModel,
      GarmentModel,
      fetchLiveCatalogFn: mockCatalogFn,
    }
  );

  // p1 filtered as duplicate (White + Topwear), p3 filtered as over budget (>3000), p2 kept!
  assert.equal(res.filteredOutDuplicates, 1);
  assert.equal(res.filteredOutOverBudget, 1);
  assert.equal(res.deals.length, 1);
  assert.equal(res.deals[0].id, 'p2');
  assert.equal(res.deals[0].discountPercent, 40);
});

test('Gmail missing-configuration returns 503 with missingVars, redirect URI stays consistent, and OAuth callback handles errors safely', async () => {
  const prevId = process.env.GOOGLE_CLIENT_ID;
  const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
  const prevRedirect = process.env.GOOGLE_REDIRECT_URI;
  delete process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_SECRET;
  delete process.env.GOOGLE_REDIRECT_URI;

  try {
    const cfgStatus = getGmailConfigStatus();
    assert.equal(cfgStatus.configured, false);
    assert.deepEqual(cfgStatus.missingVars, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']);
    assert.equal(
      getGmailOAuthConfig().redirectUri,
      'http://localhost:3000/api/purchases/sources/gmail/callback'
    );

    let capturedStatus = null;
    let capturedBody = null;
    await startGmailConnect(
      { userId: 'u-1' },
      {
        status(code) {
          capturedStatus = code;
          return this;
        },
        json(body) {
          capturedBody = body;
          return this;
        },
      },
      (err) => {
        throw err;
      }
    );
    assert.equal(capturedStatus, 503);
    assert.equal(capturedBody.code, 'GMAIL_NOT_CONFIGURED');
    assert.equal(capturedBody.configured, false);
    assert.ok(Array.isArray(capturedBody.missingVars));

    // OAuth callback error handling
    let cbStatus = null;
    let cbHtml = '';
    await handleGmailOAuthCallback(
      { query: { error: 'access_denied' } },
      {
        status(code) {
          cbStatus = code;
          return this;
        },
        send(html) {
          cbHtml = html;
          return this;
        },
      }
    );
    assert.equal(cbStatus, 400);
    assert.match(cbHtml, /cancelled/i);
  } finally {
    if (prevId !== undefined) process.env.GOOGLE_CLIENT_ID = prevId;
    if (prevSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = prevSecret;
    if (prevRedirect !== undefined) process.env.GOOGLE_REDIRECT_URI = prevRedirect;
  }
});

test('Retailer fallback search URLs encode spaces, apostrophes, and special characters for Amazon, Flipkart, Myntra, and Ajio', () => {
  const whiteShirtLinks = buildDirectQueryRetailerLinks('white shirt', { maxInr: 2500 });
  assert.equal(whiteShirtLinks.length, 4);
  const byName = Object.fromEntries(whiteShirtLinks.map((l) => [l.retailer, l]));
  assert.equal(byName['Amazon India'].url, 'https://www.amazon.in/s?k=white%20shirt&high-price=2500');
  assert.equal(byName.Flipkart.url, 'https://www.flipkart.com/search?q=white%20shirt');
  assert.equal(byName.Myntra.url, 'https://www.myntra.com/white-shirt?rawQuery=white%20shirt');
  assert.equal(byName.Ajio.url, 'https://www.ajio.com/search/?text=white%20shirt');
  assert.equal(byName.Flipkart.isDirectProductLink, false);

  const mensShoesLinks = buildDirectQueryRetailerLinks("men's shoes & socks", {});
  const shoesByName = Object.fromEntries(mensShoesLinks.map((l) => [l.retailer, l]));
  assert.equal(
    shoesByName.Flipkart.url,
    "https://www.flipkart.com/search?q=men's%20shoes%20%26%20socks"
  );
  assert.equal(
    shoesByName.Ajio.url,
    "https://www.ajio.com/search/?text=men's%20shoes%20%26%20socks"
  );
  assert.match(shoesByName.Myntra.url, /^https:\/\/www\.myntra\.com\/mens-shoes-socks\?rawQuery=/);
});

test('Live catalog search surfaces regular verified products without discounts and handles empty SerpApi results cleanly', async () => {
  const PurchaseModel = createInMemoryPurchaseModel();
  const GarmentModel = { find: () => ({ lean: async () => [] }) };
  const UserProfileModel = { findOne: () => ({ lean: async () => ({ overallBudgetInr: 3000 }) }) };

  // Empty SerpApi results still return encoded retailer fallback links for white shirt
  const emptyRes = await findWardrobeAwareDeals(
    'u-empty',
    { query: 'white shirt', category: 'Topwear' },
    {
      PurchaseModel,
      GarmentModel,
      UserProfileModel,
      catalogFetcherOverride: async () => ({
        integrationStatus: 'ok',
        provider: 'serpapi',
        products: [],
      }),
    }
  );
  assert.equal(emptyRes.deals.length, 0);
  const flipkartFallback = emptyRes.retailerSearchLinks.find((l) => l.retailer === 'Flipkart');
  assert.equal(flipkartFallback.url, 'https://www.flipkart.com/search?q=white%20shirt');

  // Regular verified product without discount appears when onlyVerifiedDiscounts=false
  const regularFetcher = async () => ({
    integrationStatus: 'ok',
    provider: 'serpapi',
    products: [
      {
        title: 'Classic White Cotton Shirt',
        retailer: 'Flipkart',
        price: '₹1,299',
        url: 'https://www.flipkart.com/classic-white-cotton-shirt/p/itm123',
        imageUrl: 'https://rukminim2.flixcart.com/image/white-shirt.jpg',
      },
    ],
  });

  const regularRes = await findWardrobeAwareDeals(
    'u-reg',
    { query: 'white shirt', category: 'Topwear', onlyVerifiedDiscounts: false },
    {
      PurchaseModel,
      GarmentModel,
      UserProfileModel,
      catalogFetcherOverride: regularFetcher,
    }
  );
  assert.equal(regularRes.deals.length, 1);
  assert.equal(regularRes.deals[0].isVerifiedDiscount, false);
  assert.equal(regularRes.deals[0].badgeLabel, null);
  assert.match(regularRes.deals[0].productStatusLabel, /Verified product/);

  // Same non-discounted product is filtered out when onlyVerifiedDiscounts=true
  const discountOnlyRes = await findWardrobeAwareDeals(
    'u-reg',
    { query: 'white shirt', category: 'Topwear', onlyVerifiedDiscounts: true },
    {
      PurchaseModel,
      GarmentModel,
      UserProfileModel,
      catalogFetcherOverride: regularFetcher,
    }
  );
  assert.equal(discountOnlyRes.deals.length, 0);
});

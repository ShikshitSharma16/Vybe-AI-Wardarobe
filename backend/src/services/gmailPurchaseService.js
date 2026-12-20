import crypto from 'node:crypto';
import { ConnectedSource } from '../models/ConnectedSource.js';
import { PurchaseRecord } from '../models/PurchaseRecord.js';
import {
  deleteAllPurchasesForSource,
  normalizeCategoryName,
  upsertPurchaseRecord,
} from './purchaseHistoryService.js';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const GOOGLE_OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_OAUTH_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const GMAIL_API_BASE_URL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export const GMAIL_12_MONTH_QUERY =
  'newer_than:365d (order OR invoice OR receipt OR shipped OR delivered OR refund OR cancelled) (amazon OR myntra OR flipkart OR ajio OR nykaa OR tatacliq OR zara OR uniqlo OR h&m OR puma OR nike OR adidas OR bata OR lifestyle OR westside)';

const RETAILER_PATTERNS = [
  { name: 'Amazon India', regex: /\bamazon(?:\.in|\s+india)?\b/i },
  { name: 'Myntra', regex: /\bmyntra\b/i },
  { name: 'Flipkart', regex: /\bflipkart\b/i },
  { name: 'Ajio', regex: /\bajio\b/i },
  { name: 'Nykaa Fashion', regex: /\bnykaa(?:\s+fashion)?\b/i },
  { name: 'Tata CLiQ', regex: /\btata\s*cliq\b/i },
  { name: 'Zara', regex: /\bzara\b/i },
  { name: 'H&M', regex: /\bh\s*&\s*m\b/i },
  { name: 'Uniqlo', regex: /\buniqlo\b/i },
  { name: 'Puma', regex: /\bpuma\b/i },
  { name: 'Nike', regex: /\bnike\b/i },
  { name: 'Adidas', regex: /\badidas\b/i },
  { name: 'Westside', regex: /\bwestside\b/i },
  { name: 'Lifestyle', regex: /\blifestyle\b/i },
];

const NON_TRANSACTIONAL_PATTERNS = [
  /\b(sale\s+starts|flat\s+\d+%\s+off|wishlist\s+alert|cart\s+waiting|otp\s+is|verification\s+code|newsletter|unsubscribe\s+from\s+promotions)\b/i,
];

const TRANSACTIONAL_SIGNAL_PATTERN =
  /\b(order\s*(?:#|id|no|number)?|invoice|receipt|shipped|dispatched|out\s+for\s+delivery|delivered|refund|cancelled|canceled|amount\s+paid|total\s+paid)\b/i;

const getEncryptionKeyBytes = () => {
  const raw = process.env.TOKEN_ENCRYPTION_KEY || process.env.JWT_SECRET || 'vybe-dev-fallback-key';
  return crypto.createHash('sha256').update(String(raw)).digest();
};

const getStateSecret = () =>
  process.env.OAUTH_STATE_SECRET || process.env.JWT_SECRET || 'vybe-oauth-state-fallback';

export const getGmailOAuthConfig = () => ({
  clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
  redirectUri: (
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/purchases/sources/gmail/callback'
  ).trim(),
});

export const getGmailConfigStatus = () => {
  const cfg = getGmailOAuthConfig();
  const missingVars = [];
  if (!cfg.clientId) missingVars.push('GOOGLE_CLIENT_ID');
  if (!cfg.clientSecret) missingVars.push('GOOGLE_CLIENT_SECRET');
  if (!cfg.redirectUri) missingVars.push('GOOGLE_REDIRECT_URI');
  return {
    configured: missingVars.length === 0,
    missingVars,
    redirectUriConfigured: Boolean((process.env.GOOGLE_REDIRECT_URI || '').trim()),
  };
};

export const isGmailOAuthConfigured = () => getGmailConfigStatus().configured;

export const encryptRefreshToken = (plaintext) => {
  if (!plaintext) return null;
  const key = getEncryptionKeyBytes();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
};

export const decryptRefreshToken = (envelope) => {
  if (!envelope?.iv || !envelope?.authTag || !envelope?.ciphertext) {
    return null;
  }
  const key = getEncryptionKeyBytes();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(envelope.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(envelope.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};

export const signGmailOAuthState = (userId, { nowMs = Date.now() } = {}) => {
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({ userId: String(userId), iat: nowMs, nonce }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStateSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
};

export const verifyGmailOAuthState = (state, { maxAgeMs = 15 * 60 * 1000, nowMs = Date.now() } = {}) => {
  if (!state || typeof state !== 'string' || !state.includes('.')) {
    return { valid: false, reason: 'Malformed OAuth state parameter.' };
  }
  const [payload, sig] = state.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getStateSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid OAuth state signature.' };
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.userId || !parsed?.iat) {
      return { valid: false, reason: 'Incomplete OAuth state payload.' };
    }
    if (nowMs - Number(parsed.iat) > maxAgeMs) {
      return { valid: false, reason: 'OAuth state expired. Please restart Gmail connection.' };
    }
    return { valid: true, userId: String(parsed.userId) };
  } catch {
    return { valid: false, reason: 'Unable to parse OAuth state.' };
  }
};

export const createGmailAuthUrl = (userId) => {
  if (!isGmailOAuthConfigured()) {
    const err = new Error(
      'Gmail OAuth is not configured on this server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI.'
    );
    err.code = 'GMAIL_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }
  const cfg = getGmailOAuthConfig();
  const state = signGmailOAuthState(userId);
  const url = new URL(GOOGLE_OAUTH_AUTH_URL);
  url.searchParams.set('client_id', cfg.clientId);
  url.searchParams.set('redirect_uri', cfg.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', `${GMAIL_READONLY_SCOPE} email`);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('include_granted_scopes', 'true');
  url.searchParams.set('state', state);
  return { authUrl: url.toString(), state };
};

const decodeBase64Url = (data) => {
  if (!data || typeof data !== 'string') return '';
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
};

const stripHtml = (html) =>
  String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8377;|&rupee;/gi, '₹')
    .replace(/\s+/g, ' ')
    .trim();

export const extractGmailBodyAndAttachments = (payload) => {
  let plainText = '';
  let htmlText = '';
  let hasPdfAttachment = false;

  const walk = (part) => {
    if (!part) return;
    const mime = String(part.mimeType || '').toLowerCase();
    const filename = String(part.filename || '').toLowerCase();
    if (mime === 'application/pdf' || filename.endsWith('.pdf')) {
      hasPdfAttachment = true;
    }
    if (part.body?.data) {
      const decoded = decodeBase64Url(part.body.data);
      if (mime === 'text/plain' && !plainText) {
        plainText = decoded;
      } else if (mime === 'text/html' && !htmlText) {
        htmlText = decoded;
      } else if (!plainText && !htmlText) {
        plainText = decoded;
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) {
        walk(child);
      }
    }
  };

  walk(payload);
  const text = plainText.trim() || stripHtml(htmlText);
  return { text, hasPdfAttachment };
};

const detectRetailer = (fromHeader, subject, body) => {
  const combined = `${fromHeader || ''}\n${subject || ''}\n${body || ''}`;
  for (const entry of RETAILER_PATTERNS) {
    if (entry.regex.test(combined)) {
      return entry.name;
    }
  }
  const fromMatch = String(fromHeader || '').match(/^([^<@]+)/);
  if (fromMatch && fromMatch[1].trim()) {
    return fromMatch[1].replace(/["']/g, '').trim().slice(0, 60);
  }
  return 'Online Retailer';
};

const detectCurrencyAndAmount = (text, pattern) => {
  const match = String(text || '').match(pattern);
  if (!match) return null;
  const rawToken = match[1] || '';
  const numeric = Number(String(match[2] || '').replace(/,/g, ''));
  if (!Number.isFinite(numeric)) return null;
  let currency = 'INR';
  if (/\$|usd/i.test(rawToken)) currency = 'USD';
  else if (/€|eur/i.test(rawToken)) currency = 'EUR';
  else if (/£|gbp/i.test(rawToken)) currency = 'GBP';
  return { currency, amount: numeric };
};

const extractOrderId = (text) => {
  const patterns = [
    /order\s*(?:id|no\.?|number|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-]{4,28})/i,
    /\b(OD\d{8,20})\b/i,
    /\b(\d{3}-\d{7}-\d{7})\b/,
    /\b(MYN[-_][A-Z0-9]{4,20})\b/i,
  ];
  for (const regex of patterns) {
    const match = String(text || '').match(regex);
    if (match?.[1]) return match[1].trim();
  }
  return null;
};

const extractLineItemsFromText = (body, subject, fallbackTotal, defaultStatus) => {
  const items = [];
  const lineRegex =
    /(?:^|\n)\s*(?:item|product)\s*[:\-]\s*([^\n₹$€£]{3,120})(?:.*?(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?))?/gim;
  let match;
  while ((match = lineRegex.exec(body)) !== null) {
    const name = match[1].trim().replace(/\s+/g, ' ');
    const unitPrice = match[2] ? Number(match[2].replace(/,/g, '')) : null;
    items.push({
      name,
      category: normalizeCategoryName('', name),
      quantity: 1,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : null,
      lineTotal: Number.isFinite(unitPrice) ? unitPrice : null,
      status: defaultStatus,
    });
  }

  if (items.length === 0) {
    const cleanedSubject = String(subject || '')
      .replace(/^(your|order|confirmation|shipped|delivered|refund|invoice|receipt)\s*[:\-]?\s*/i, '')
      .replace(/order\s*(?:#|id|no\.?)\s*[A-Z0-9\-]+/gi, '')
      .trim()
      .slice(0, 120);
    if (cleanedSubject.length >= 4) {
      items.push({
        name: cleanedSubject,
        category: normalizeCategoryName('', cleanedSubject),
        quantity: 1,
        unitPrice: fallbackTotal > 0 ? fallbackTotal : null,
        lineTotal: fallbackTotal > 0 ? fallbackTotal : null,
        status: defaultStatus,
      });
    }
  }
  return items;
};

/**
 * Deterministically parses a Gmail message resource into a normalized
 * purchase record payload, or returns null when the message is promotional/unrelated.
 */
export const parseGmailPurchaseMessage = (message) => {
  if (!message || !message.id) return null;
  const headers = Array.isArray(message.payload?.headers) ? message.payload.headers : [];
  const getHeader = (name) =>
    headers.find((h) => String(h.name || '').toLowerCase() === name.toLowerCase())?.value || '';

  const subject = getHeader('Subject');
  const from = getHeader('From');
  const dateHeader = getHeader('Date');
  const { text, hasPdfAttachment } = extractGmailBodyAndAttachments(message.payload);
  const combined = `${subject}\n${text || message.snippet || ''}`;

  if (
    NON_TRANSACTIONAL_PATTERNS.some((rx) => rx.test(combined)) &&
    !TRANSACTIONAL_SIGNAL_PATTERN.test(combined)
  ) {
    return null;
  }

  if (!TRANSACTIONAL_SIGNAL_PATTERN.test(combined)) {
    return null;
  }

  const retailer = detectRetailer(from, subject, combined);
  const orderId = extractOrderId(combined);

  const totalMatch =
    detectCurrencyAndAmount(
      combined,
      /(?:order\s*total|grand\s*total|total\s*paid|amount\s*paid|total)\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
    ) ||
    detectCurrencyAndAmount(
      combined,
      /(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
    );

  const refundMatch = detectCurrencyAndAmount(
    combined,
    /(?:refund(?:ed)?(?:\s*amount)?|credited)\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
  );

  const shippingMatch = detectCurrencyAndAmount(
    combined,
    /(?:shipping|delivery\s*fee)\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  const taxMatch = detectCurrencyAndAmount(
    combined,
    /(?:tax|gst)\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
  );
  const discountMatch = detectCurrencyAndAmount(
    combined,
    /(?:discount|savings|coupon)\s*[:\-]?\s*(₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*([\d,]+(?:\.\d{1,2})?)/i
  );

  const currency = totalMatch?.currency || refundMatch?.currency || 'INR';
  const totalAmount = totalMatch?.amount ?? 0;
  const refundedAmount = refundMatch?.amount ?? 0;

  let status = 'Confirmed';
  let needsReviewReason = null;
  let extractionConfidence = totalAmount > 0 ? 'high' : 'medium';

  if (/\b(cancelled|canceled)\b/i.test(combined)) {
    status = 'Cancelled';
  } else if (/\bpartial(?:ly)?\s+refund/i.test(combined) || (refundedAmount > 0 && totalAmount > 0 && refundedAmount < totalAmount)) {
    status = 'Partially refunded';
  } else if (/\b(refund\s+processed|full\s+refund|amount\s+refunded|refunded)\b/i.test(combined)) {
    status = 'Refunded';
  } else if (/\b(delivered|has\s+been\s+delivered)\b/i.test(combined)) {
    status = 'Delivered';
  } else if (hasPdfAttachment && totalAmount === 0) {
    status = 'Needs review';
    extractionConfidence = 'low';
    needsReviewReason = 'PDF attachment invoice requires manual review';
  } else if (totalAmount === 0) {
    status = 'Pending verification';
    extractionConfidence = 'low';
  }

  const orderDate =
    dateHeader && !Number.isNaN(new Date(dateHeader).getTime())
      ? new Date(dateHeader)
      : message.internalDate
        ? new Date(Number(message.internalDate))
        : new Date();

  const items = extractLineItemsFromText(combined, subject, totalAmount, status);

  return {
    source: 'gmail',
    sourceLabel: 'Gmail Receipts (OAuth)',
    sourceMessageId: String(message.id),
    sourceThreadId: message.threadId ? String(message.threadId) : null,
    retailer,
    orderId,
    orderDate,
    currency,
    items,
    shippingAmount: shippingMatch?.amount || 0,
    taxAmount: taxMatch?.amount || 0,
    discountAmount: discountMatch?.amount || 0,
    totalAmount,
    refundedAmount: status === 'Refunded' && refundedAmount === 0 ? totalAmount : refundedAmount,
    status,
    extractionConfidence,
    verificationStatus: status === 'Needs review' ? 'needs_review' : 'verified',
    needsReviewReason,
    statusNote: subject ? `Gmail: ${subject.slice(0, 120)}` : 'Gmail import',
  };
};

export const exchangeCodeForTokens = async ({ code, fetchImpl = fetch }) => {
  const cfg = getGmailOAuthConfig();
  const body = new URLSearchParams({
    code: String(code),
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error_description || 'Google OAuth token exchange failed.');
    err.statusCode = 400;
    throw err;
  }
  return data;
};

export const refreshGoogleAccessToken = async ({ refreshToken, fetchImpl = fetch }) => {
  const cfg = getGmailOAuthConfig();
  const body = new URLSearchParams({
    refresh_token: String(refreshToken),
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: 'refresh_token',
  });
  const res = await fetchImpl(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok || !data?.access_token) {
    const err = new Error('Unable to refresh Gmail access token. Please reconnect Gmail.');
    err.statusCode = 401;
    throw err;
  }
  return data.access_token;
};

export const fetchGmailUserEmail = async ({ accessToken, fetchImpl = fetch }) => {
  const res = await fetchImpl(`${GMAIL_API_BASE_URL}/profile`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return { emailAddress: null, historyId: null };
  const data = await res.json();
  return {
    emailAddress: data?.emailAddress || null,
    historyId: data?.historyId ? String(data.historyId) : null,
  };
};

export const completeGmailOAuthCallback = async (
  { code, state },
  {
    fetchImpl = fetch,
    ConnectedSourceModel = ConnectedSource,
    PurchaseModel = PurchaseRecord,
    runInitialImport = true,
  } = {}
) => {
  if (!isGmailOAuthConfigured()) {
    const err = new Error('Gmail OAuth is not configured on this server.');
    err.statusCode = 503;
    throw err;
  }
  const verified = verifyGmailOAuthState(state);
  if (!verified.valid) {
    const err = new Error(verified.reason || 'Invalid OAuth state.');
    err.statusCode = 400;
    throw err;
  }

  const tokens = await exchangeCodeForTokens({ code, fetchImpl });
  const profile = await fetchGmailUserEmail({
    accessToken: tokens.access_token,
    fetchImpl,
  });

  const existing = await ConnectedSourceModel.findOne({
    userId: verified.userId,
    sourceType: 'gmail',
  }).select('+encryptedRefreshToken');

  const encryptedRefreshToken = tokens.refresh_token
    ? encryptRefreshToken(tokens.refresh_token)
    : existing?.encryptedRefreshToken || null;

  const conn = await ConnectedSourceModel.findOneAndUpdate(
    { userId: verified.userId, sourceType: 'gmail' },
    {
      $set: {
        status: 'connected',
        accountEmail: profile.emailAddress || existing?.accountEmail || null,
        encryptedRefreshToken,
        scopes: [GMAIL_READONLY_SCOPE],
        connectedAt: existing?.connectedAt || new Date(),
        historyCursor: existing?.historyCursor || profile.historyId || null,
      },
    },
    { upsert: true, new: true }
  );

  let syncResult = null;
  if (runInitialImport && tokens.access_token) {
    syncResult = await syncGmailPurchasesForUser(verified.userId, {
      accessTokenOverride: tokens.access_token,
      fetchImpl,
      ConnectedSourceModel,
      PurchaseModel,
    });
  }

  return {
    userId: verified.userId,
    accountEmail: conn.accountEmail,
    status: conn.status,
    syncResult,
  };
};

const fetchMessageDetails = async ({ messageId, accessToken, fetchImpl }) => {
  const res = await fetchImpl(`${GMAIL_API_BASE_URL}/messages/${encodeURIComponent(messageId)}?format=full`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return res.json();
};

/**
 * Runs either the initial 12-month Gmail import or an incremental `history.list`
 * sync (with safe fallback when the historyId cursor expires).
 */
export const syncGmailPurchasesForUser = async (
  userId,
  {
    accessTokenOverride = null,
    fetchImpl = fetch,
    ConnectedSourceModel = ConnectedSource,
    PurchaseModel = PurchaseRecord,
  } = {}
) => {
  const sourceDoc = await ConnectedSourceModel.findOne({
    userId,
    sourceType: 'gmail',
  }).select('+encryptedRefreshToken');

  if (!sourceDoc || sourceDoc.status !== 'connected') {
    const err = new Error('Gmail source is not connected for this user.');
    err.statusCode = 400;
    throw err;
  }

  let accessToken = accessTokenOverride;
  if (!accessToken) {
    const refreshToken = decryptRefreshToken(sourceDoc.encryptedRefreshToken);
    if (!refreshToken) {
      const err = new Error('Stored Gmail refresh token is missing. Please reconnect Gmail.');
      err.statusCode = 401;
      throw err;
    }
    accessToken = await refreshGoogleAccessToken({ refreshToken, fetchImpl });
  }

  let messageIds = [];
  let latestHistoryId = sourceDoc.historyCursor || null;
  const isInitial = !sourceDoc.initial12MonthImportCompleted || !sourceDoc.historyCursor;

  if (!isInitial) {
    const histUrl = new URL(`${GMAIL_API_BASE_URL}/history`);
    histUrl.searchParams.set('startHistoryId', String(sourceDoc.historyCursor));
    histUrl.searchParams.set('historyTypes', 'messageAdded');
    const histRes = await fetchImpl(histUrl.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (histRes.ok) {
      const histData = await histRes.json();
      if (histData?.historyId) latestHistoryId = String(histData.historyId);
      const idSet = new Set();
      for (const h of histData?.history || []) {
        for (const added of h?.messagesAdded || []) {
          if (added?.message?.id) idSet.add(String(added.message.id));
        }
      }
      messageIds = Array.from(idSet);
    } else if (histRes.status === 404) {
      // History cursor expired; fall back to bounded 30-day list scan
      const fallbackUrl = new URL(`${GMAIL_API_BASE_URL}/messages`);
      fallbackUrl.searchParams.set('q', GMAIL_12_MONTH_QUERY.replace('newer_than:365d', 'newer_than:30d'));
      fallbackUrl.searchParams.set('maxResults', '50');
      const listRes = await fetchImpl(fallbackUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (listRes.ok) {
        const listData = await listRes.json();
        messageIds = (listData?.messages || []).map((m) => String(m.id));
      }
    } else {
      const err = new Error(`Gmail incremental sync failed with status ${histRes.status}.`);
      err.statusCode = 502;
      throw err;
    }
  } else {
    let pageToken = null;
    let pages = 0;
    do {
      const listUrl = new URL(`${GMAIL_API_BASE_URL}/messages`);
      listUrl.searchParams.set('q', GMAIL_12_MONTH_QUERY);
      listUrl.searchParams.set('maxResults', '50');
      if (pageToken) listUrl.searchParams.set('pageToken', pageToken);
      const listRes = await fetchImpl(listUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!listRes.ok) {
        const err = new Error(`Gmail message list failed with status ${listRes.status}.`);
        err.statusCode = 502;
        throw err;
      }
      const listData = await listRes.json();
      for (const m of listData?.messages || []) {
        if (m?.id) messageIds.push(String(m.id));
      }
      pageToken = listData?.nextPageToken || null;
      pages += 1;
    } while (pageToken && pages < 5);

    const profile = await fetchGmailUserEmail({ accessToken, fetchImpl });
    if (profile.historyId) latestHistoryId = profile.historyId;
  }

  let importedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  let needsReviewCount = 0;

  for (const messageId of messageIds) {
    const fullMsg = await fetchMessageDetails({ messageId, accessToken, fetchImpl });
    if (!fullMsg) {
      skippedCount += 1;
      continue;
    }
    if (fullMsg.historyId && (!latestHistoryId || Number(fullMsg.historyId) > Number(latestHistoryId))) {
      latestHistoryId = String(fullMsg.historyId);
    }
    const parsed = parseGmailPurchaseMessage(fullMsg);
    if (!parsed) {
      skippedCount += 1;
      continue;
    }
    const { action, record } = await upsertPurchaseRecord(userId, parsed, { PurchaseModel });
    if (action === 'created') importedCount += 1;
    else updatedCount += 1;
    if (record.status === 'Needs review') needsReviewCount += 1;
  }

  const summary = {
    importedCount,
    updatedCount,
    skippedCount,
    needsReviewCount,
    errorMessage: null,
  };

  await ConnectedSourceModel.updateOne(
    { userId, sourceType: 'gmail' },
    {
      $set: {
        lastSyncedAt: new Date(),
        initial12MonthImportCompleted: true,
        historyCursor: latestHistoryId,
        lastSyncSummary: summary,
      },
    }
  );

  return {
    mode: isInitial ? 'initial_12_month' : 'incremental',
    ...summary,
    historyCursor: latestHistoryId,
  };
};

export const disconnectGmailSource = async (
  userId,
  {
    deleteRecords = false,
    fetchImpl = fetch,
    ConnectedSourceModel = ConnectedSource,
    PurchaseModel = PurchaseRecord,
  } = {}
) => {
  const sourceDoc = await ConnectedSourceModel.findOne({
    userId,
    sourceType: 'gmail',
  }).select('+encryptedRefreshToken');

  if (sourceDoc?.encryptedRefreshToken) {
    try {
      const refreshToken = decryptRefreshToken(sourceDoc.encryptedRefreshToken);
      if (refreshToken) {
        await fetchImpl(`${GOOGLE_OAUTH_REVOKE_URL}?token=${encodeURIComponent(refreshToken)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });
      }
    } catch {
      // Best-effort revocation; local token removal still completes.
    }
  }

  await ConnectedSourceModel.findOneAndUpdate(
    { userId, sourceType: 'gmail' },
    {
      $set: {
        status: 'disconnected',
        encryptedRefreshToken: null,
        historyCursor: null,
        initial12MonthImportCompleted: false,
      },
    }
  );

  let deletedRecordsCount = 0;
  if (deleteRecords) {
    deletedRecordsCount = await deleteAllPurchasesForSource(userId, 'gmail', { PurchaseModel });
  }

  return { disconnected: true, deletedRecordsCount };
};

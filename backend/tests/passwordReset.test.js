import test from 'node:test';
import assert from 'node:assert/strict';

import User from '../src/models/User.js';
import RefreshToken from '../src/models/RefreshToken.js';
import PasswordResetToken from '../src/models/PasswordResetToken.js';
import Garment from '../src/models/Garment.js';
import {
  forgotPassword,
  login,
  resetPassword,
} from '../src/controllers/authController.js';
import {
  FORGOT_PASSWORD_EMAIL_LIMIT,
  FORGOT_PASSWORD_IP_LIMIT,
  hashPassword,
  hashPasswordResetToken,
  resetAuthRateLimitsForTests,
  verifyPassword,
} from '../src/services/authService.js';
import {
  buildPasswordResetEmail,
  resetEmailTransportForTests,
  setEmailTransportForTests,
} from '../src/services/emailService.js';

const createMockRes = () => ({
  statusCode: 200,
  payload: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.payload = body;
    return this;
  },
});

const createMockReq = ({ body = {}, ip = '10.0.0.1' } = {}) => ({
  ip,
  body,
  header() {
    return '';
  },
});

const setupInMemoryAuth = () => {
  const users = new Map();
  const refreshTokens = new Map();
  const resetTokens = new Map();
  const garments = new Map();
  let seq = 1;

  const originals = {
    UserFindOne: User.findOne,
    UserFindById: User.findById,
    UserUpdateOne: User.updateOne,
    RefreshCreate: RefreshToken.create,
    RefreshFindOne: RefreshToken.findOne,
    RefreshUpdateMany: RefreshToken.updateMany,
    ResetCreate: PasswordResetToken.create,
    ResetFindOneAndUpdate: PasswordResetToken.findOneAndUpdate,
    ResetUpdateOne: PasswordResetToken.updateOne,
    ResetUpdateMany: PasswordResetToken.updateMany,
    GarmentFind: Garment.find,
  };

  User.findOne = ({ email }) => ({
    lean: async () => [...users.values()].find((u) => u.email === email) || null,
  });
  User.findById = (id) => ({
    lean: async () => users.get(String(id)) || null,
  });
  User.updateOne = async (filter, update) => {
    const doc = users.get(String(filter._id));
    if (doc && update.$set) {
      Object.assign(doc, update.$set);
      return { modifiedCount: 1 };
    }
    return { modifiedCount: 0 };
  };

  RefreshToken.create = async (data) => {
    const doc = { _id: `rt-${seq++}`, revokedAt: null, ...data };
    refreshTokens.set(doc.tokenHash, doc);
    return doc;
  };
  RefreshToken.findOne = ({ tokenHash }) => ({
    lean: async () => refreshTokens.get(tokenHash) || null,
  });
  RefreshToken.updateMany = async (filter, update) => {
    for (const doc of refreshTokens.values()) {
      const userMatch = !filter.userId || doc.userId === filter.userId;
      const revokedMatch = !('revokedAt' in filter) || doc.revokedAt === filter.revokedAt;
      const familyMatch =
        !filter.familyId?.$ne || doc.familyId !== filter.familyId.$ne;
      if (userMatch && revokedMatch && familyMatch) {
        Object.assign(doc, update.$set);
      }
    }
  };

  PasswordResetToken.create = async (data) => {
    const doc = {
      _id: `prt-${seq++}`,
      usedAt: null,
      invalidatedAt: null,
      ...data,
    };
    resetTokens.set(doc.tokenHash, doc);
    return doc;
  };
  PasswordResetToken.findOneAndUpdate = async (filter, update) => {
    const doc = resetTokens.get(filter.tokenHash);
    if (!doc) return null;
    if (filter.usedAt === null && doc.usedAt !== null) return null;
    if (filter.invalidatedAt === null && doc.invalidatedAt !== null) return null;
    if (filter.expiresAt?.$gt && doc.expiresAt.getTime() <= filter.expiresAt.$gt.getTime()) {
      return null;
    }
    Object.assign(doc, update.$set);
    return { ...doc };
  };
  PasswordResetToken.updateOne = async (filter, update) => {
    for (const doc of resetTokens.values()) {
      if (filter._id && doc._id === filter._id) {
        Object.assign(doc, update.$set);
      }
    }
  };
  PasswordResetToken.updateMany = async (filter, update) => {
    for (const doc of resetTokens.values()) {
      const userMatch = !filter.userId || doc.userId === filter.userId;
      const usedMatch = !('usedAt' in filter) || doc.usedAt === filter.usedAt;
      const invMatch =
        !('invalidatedAt' in filter) || doc.invalidatedAt === filter.invalidatedAt;
      if (userMatch && usedMatch && invMatch) {
        Object.assign(doc, update.$set);
      }
    }
  };

  Garment.find = (filter) => ({
    lean: async () => [...garments.values()].filter((g) => g.userId === filter.userId),
  });

  const restore = () => {
    User.findOne = originals.UserFindOne;
    User.findById = originals.UserFindById;
    User.updateOne = originals.UserUpdateOne;
    RefreshToken.create = originals.RefreshCreate;
    RefreshToken.findOne = originals.RefreshFindOne;
    RefreshToken.updateMany = originals.RefreshUpdateMany;
    PasswordResetToken.create = originals.ResetCreate;
    PasswordResetToken.findOneAndUpdate = originals.ResetFindOneAndUpdate;
    PasswordResetToken.updateOne = originals.ResetUpdateOne;
    PasswordResetToken.updateMany = originals.ResetUpdateMany;
    Garment.find = originals.GarmentFind;
  };

  return { users, refreshTokens, resetTokens, garments, restore };
};

test('1. Forgot password prevents enumeration, hashes tokens, sets 15m expiry, and invalidates prior tokens', async () => {
  resetAuthRateLimitsForTests();
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
  const db = setupInMemoryAuth();
  const sentEmails = [];
  setEmailTransportForTests(async (mail) => {
    sentEmails.push(mail);
  });

  try {
    const initialHash = await hashPassword('OldPass123');
    db.users.set('user-1', {
      _id: 'user-1',
      email: 'alice@vybe.test',
      name: 'Alice',
      passwordHash: initialHash,
    });

    // Unregistered email returns identical 200 without sending email
    const unknownRes = createMockRes();
    await forgotPassword(
      createMockReq({ body: { email: 'nobody@vybe.test' }, ip: '10.0.0.2' }),
      unknownRes
    );
    assert.equal(unknownRes.statusCode, 200);
    assert.equal(sentEmails.length, 0);

    // Registered email sends email and stores ONLY hashed token
    const knownRes = createMockRes();
    await forgotPassword(
      createMockReq({ body: { email: 'ALICE@vybe.test' }, ip: '10.0.0.3' }),
      knownRes
    );
    assert.equal(knownRes.statusCode, 200);
    assert.equal(knownRes.payload.message, unknownRes.payload.message);
    assert.equal(sentEmails.length, 1);

    const firstRawToken = sentEmails[0].rawToken;
    const firstHash = hashPasswordResetToken(firstRawToken);
    assert.ok(db.resetTokens.has(firstHash));
    assert.equal(db.resetTokens.has(firstRawToken), false);

    const ttlMs = db.resetTokens.get(firstHash).expiresAt.getTime() - Date.now();
    assert.ok(ttlMs > 14 * 60_000 && ttlMs <= 15 * 60_000 + 2000);

    // Re-request invalidates the first token
    const secondRes = createMockRes();
    await forgotPassword(
      createMockReq({ body: { email: 'alice@vybe.test' }, ip: '10.0.0.4' }),
      secondRes
    );
    assert.equal(secondRes.statusCode, 200);
    assert.equal(sentEmails.length, 2);
    assert.ok(db.resetTokens.get(firstHash).invalidatedAt instanceof Date);
  } finally {
    resetEmailTransportForTests();
    resetAuthRateLimitsForTests();
    db.restore();
    if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
    else delete process.env.JWT_SECRET;
  }
});

test('2. Reset password enforces atomic single-use, rejects invalid/expired/reused/weak/mismatched, and preserves wardrobe & user ID', async () => {
  resetAuthRateLimitsForTests();
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
  const db = setupInMemoryAuth();
  const sentEmails = [];
  setEmailTransportForTests(async (mail) => {
    sentEmails.push(mail);
  });

  try {
    const oldHash = await hashPassword('OldPass123');
    db.users.set('user-42', {
      _id: 'user-42',
      email: 'owner@vybe.test',
      name: 'Owner',
      passwordHash: oldHash,
    });
    db.garments.set('g-1', {
      _id: 'g-1',
      userId: 'user-42',
      name: 'White T-shirt',
      imageUrl: 'https://res.cloudinary.com/demo/white.png',
    });

    // Initial login creates an active refresh token
    const preLogin = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'OldPass123' } }),
      preLogin
    );
    assert.equal(preLogin.statusCode, 200);
    assert.equal(db.refreshTokens.size, 1);

    // Issue reset token
    await forgotPassword(
      createMockReq({ body: { email: 'owner@vybe.test' }, ip: '10.0.1.1' }),
      createMockRes()
    );
    const validRawToken = sentEmails[0].rawToken;

    // Invalid token rejected
    const invalidRes = createMockRes();
    await resetPassword(
      createMockReq({
        body: { token: 'invalid-token-value-123456', password: 'NewPass456', confirmPassword: 'NewPass456' },
      }),
      invalidRes
    );
    assert.equal(invalidRes.statusCode, 400);
    assert.equal(invalidRes.payload.code, 'AUTH_INVALID_RESET_TOKEN');

    // Password mismatch rejected
    const mismatchRes = createMockRes();
    await resetPassword(
      createMockReq({
        body: { token: validRawToken, password: 'NewPass456', confirmPassword: 'DifferentPass1' },
      }),
      mismatchRes
    );
    assert.equal(mismatchRes.statusCode, 400);
    assert.equal(mismatchRes.payload.code, 'AUTH_PASSWORD_MISMATCH');

    // Weak password rejected
    const weakRes = createMockRes();
    await resetPassword(
      createMockReq({
        body: { token: validRawToken, password: 'short', confirmPassword: 'short' },
      }),
      weakRes
    );
    assert.equal(weakRes.statusCode, 400);
    assert.equal(weakRes.payload.code, 'AUTH_WEAK_PASSWORD');

    // Expired token rejected
    const expiredRaw = 'expired_token_value_1234567890_abcdef';
    const expiredHash = hashPasswordResetToken(expiredRaw);
    db.resetTokens.set(expiredHash, {
      _id: 'prt-expired',
      userId: 'user-42',
      tokenHash: expiredHash,
      expiresAt: new Date(Date.now() - 60_000),
      usedAt: null,
      invalidatedAt: null,
    });
    const expRes = createMockRes();
    await resetPassword(
      createMockReq({
        body: { token: expiredRaw, password: 'NewPass456', confirmPassword: 'NewPass456' },
      }),
      expRes
    );
    assert.equal(expRes.statusCode, 400);
    assert.equal(expRes.payload.code, 'AUTH_INVALID_RESET_TOKEN');

    // Concurrent replay: exactly ONE succeeds, the other fails
    const [raceA, raceB] = [createMockRes(), createMockRes()];
    await Promise.all([
      resetPassword(
        createMockReq({
          body: { token: validRawToken, password: 'NewPass456', confirmPassword: 'NewPass456' },
          ip: '10.0.1.2',
        }),
        raceA
      ),
      resetPassword(
        createMockReq({
          body: { token: validRawToken, password: 'NewPass456', confirmPassword: 'NewPass456' },
          ip: '10.0.1.3',
        }),
        raceB
      ),
    ]);
    const codes = [raceA.statusCode, raceB.statusCode].sort();
    assert.deepEqual(codes, [200, 400]);

    // Reuse fails
    const reuseRes = createMockRes();
    await resetPassword(
      createMockReq({
        body: { token: validRawToken, password: 'NewPass789', confirmPassword: 'NewPass789' },
      }),
      reuseRes
    );
    assert.equal(reuseRes.statusCode, 400);
    assert.equal(reuseRes.payload.code, 'AUTH_INVALID_RESET_TOKEN');

    // Old password no longer works
    const oldLogin = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'OldPass123' } }),
      oldLogin
    );
    assert.equal(oldLogin.statusCode, 401);

    // New password works and keeps same user ID
    const newLogin = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'NewPass456' } }),
      newLogin
    );
    assert.equal(newLogin.statusCode, 200);
    assert.equal(newLogin.payload.user.id, 'user-42');
    assert.equal(await verifyPassword('NewPass456', db.users.get('user-42').passwordHash), true);

    // Obsolete refresh tokens were revoked on reset
    const firstRt = [...db.refreshTokens.values()][0];
    assert.ok(firstRt.revokedAt instanceof Date);

    // Wardrobe item & Cloudinary URL remained intact
    const userGarments = await Garment.find({ userId: 'user-42' }).lean();
    assert.equal(userGarments.length, 1);
    assert.equal(userGarments[0].imageUrl, 'https://res.cloudinary.com/demo/white.png');
  } finally {
    resetEmailTransportForTests();
    resetAuthRateLimitsForTests();
    db.restore();
    if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
    else delete process.env.JWT_SECRET;
  }
});

test('3. Rate limiting, SMTP failure rollback, unconfigured SMTP 503, and HTML escaping work safely', async () => {
  resetAuthRateLimitsForTests();
  const db = setupInMemoryAuth();
  const prevSmtpHost = process.env.SMTP_HOST;
  const prevSmtpUser = process.env.SMTP_USER;
  const prevSmtpPass = process.env.SMTP_PASS;
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  resetEmailTransportForTests();

  try {
    db.users.set('u-1', {
      _id: 'u-1',
      email: 'smtp@vybe.test',
      name: '<script>alert(1)</script>',
      passwordHash: await hashPassword('StartPass1'),
    });

    // Unconfigured SMTP returns 503 without claiming delivery
    const uncfgRes = createMockRes();
    await forgotPassword(
      createMockReq({ body: { email: 'smtp@vybe.test' }, ip: '10.0.2.1' }),
      uncfgRes
    );
    assert.equal(uncfgRes.statusCode, 503);
    assert.equal(uncfgRes.payload.code, 'AUTH_EMAIL_NOT_CONFIGURED');

    // SMTP delivery failure invalidates created token and returns 502
    setEmailTransportForTests(async () => {
      throw new Error('SMTP connection refused');
    });
    const failRes = createMockRes();
    await forgotPassword(
      createMockReq({ body: { email: 'smtp@vybe.test' }, ip: '10.0.2.2' }),
      failRes
    );
    assert.equal(failRes.statusCode, 502);
    assert.equal(failRes.payload.code, 'AUTH_EMAIL_SEND_FAILED');
    for (const tokenDoc of db.resetTokens.values()) {
      assert.ok(tokenDoc.invalidatedAt instanceof Date);
    }

    // Email rate limit
    resetAuthRateLimitsForTests();
    setEmailTransportForTests(async () => {});
    let emailLimited = false;
    for (let i = 0; i <= FORGOT_PASSWORD_EMAIL_LIMIT.maxRequests; i += 1) {
      const r = createMockRes();
      await forgotPassword(
        createMockReq({ body: { email: 'limit@vybe.test' }, ip: `10.0.3.${i}` }),
        r
      );
      if (r.statusCode === 429) emailLimited = true;
    }
    assert.equal(emailLimited, true);

    // IP rate limit
    resetAuthRateLimitsForTests();
    let ipLimited = false;
    for (let i = 0; i <= FORGOT_PASSWORD_IP_LIMIT.maxRequests; i += 1) {
      const r = createMockRes();
      await forgotPassword(
        createMockReq({ body: { email: `user${i}@vybe.test` }, ip: '10.0.4.99' }),
        r
      );
      if (r.statusCode === 429) ipLimited = true;
    }
    assert.equal(ipLimited, true);

    // HTML escaping in branded email template
    const mail = buildPasswordResetEmail({
      name: '<script>xss</script>',
      resetUrl: 'frontend://reset-password?token=abc',
      rawToken: 'abc',
      expiresMinutes: 15,
    });
    assert.ok(mail.subject.includes('VYBE'));
    assert.ok(!mail.html.includes('<script>'));
    assert.ok(mail.html.includes('&lt;script&gt;'));
  } finally {
    resetEmailTransportForTests();
    resetAuthRateLimitsForTests();
    db.restore();
    if (prevSmtpHost !== undefined) process.env.SMTP_HOST = prevSmtpHost;
    if (prevSmtpUser !== undefined) process.env.SMTP_USER = prevSmtpUser;
    if (prevSmtpPass !== undefined) process.env.SMTP_PASS = prevSmtpPass;
  }
});

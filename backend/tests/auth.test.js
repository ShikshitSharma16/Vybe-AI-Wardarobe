import test from 'node:test';
import assert from 'node:assert/strict';

import User from '../src/models/User.js';
import RefreshToken from '../src/models/RefreshToken.js';
import Garment from '../src/models/Garment.js';
import Outfit from '../src/models/Outfit.js';
import PreferenceFeedback from '../src/models/PreferenceFeedback.js';
import StylingConversation from '../src/models/StylingConversation.js';
import TryOnJob from '../src/models/TryOnJob.js';
import UserProfile from '../src/models/UserProfile.js';
import WearHistory from '../src/models/WearHistory.js';
import {
  login,
  logout,
  refreshSession,
  register,
} from '../src/controllers/authController.js';
import { evaluateCompanionScreenProduct } from '../src/controllers/companionController.js';
import { requireAuth } from '../src/middleware/userContext.js';
import {
  hashPassword,
  hashRefreshToken,
  resetAuthRateLimitsForTests,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../src/services/authService.js';
import { resetCompanionRateLimitsForTests } from '../src/services/companionService.js';
import { runLegacyWardrobeMigration } from '../scripts/migrateLegacyWardrobe.js';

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

const createMockReq = ({ headers = {}, body = {}, ip = '127.0.0.1' } = {}) => ({
  ip,
  body,
  header(name) {
    return headers[String(name).toLowerCase()] || '';
  },
});

test('1. Password hashing uses scrypt, JWT verifies issuer/audience/expiry, and forged x-user-id is rejected', async () => {
  const prevSecret = process.env.JWT_SECRET;
  const prevIssuer = process.env.JWT_ISSUER;
  const prevAudience = process.env.JWT_AUDIENCE;
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';
  process.env.JWT_ISSUER = 'vybe-api';
  process.env.JWT_AUDIENCE = 'vybe-clients';

  try {
    const hash = await hashPassword('StrongPass123');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(await verifyPassword('StrongPass123', hash), true);
    assert.equal(await verifyPassword('WrongPass123', hash), false);

    const { token } = signAccessToken({ _id: 'user-1', email: 'a@vybe.test' });
    const verified = verifyAccessToken(token);
    assert.equal(verified.ok, true);
    assert.equal(verified.userId, 'user-1');

    // Expired token rejected
    const { token: expired } = signAccessToken(
      { _id: 'user-1', email: 'a@vybe.test' },
      Math.floor(Date.now() / 1000) - 3600
    );
    assert.equal(verifyAccessToken(expired).code, 'AUTH_TOKEN_EXPIRED');

    // Wrong issuer rejected
    process.env.JWT_ISSUER = 'other-issuer';
    assert.equal(verifyAccessToken(token).code, 'AUTH_INVALID_TOKEN');
    process.env.JWT_ISSUER = 'vybe-api';

    // Wrong audience rejected
    process.env.JWT_AUDIENCE = 'other-audience';
    assert.equal(verifyAccessToken(token).code, 'AUTH_INVALID_TOKEN');
    process.env.JWT_AUDIENCE = 'vybe-clients';

    // Forged x-user-id without Authorization header is rejected by requireAuth
    const forgedRes = createMockRes();
    let nextCalled = false;
    requireAuth(
      createMockReq({ headers: { 'x-user-id': 'victim-user' } }),
      forgedRes,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(forgedRes.statusCode, 401);
    assert.equal(forgedRes.payload.code, 'AUTH_REQUIRED');

    // Valid token overrides any forged x-user-id header
    const authReq = createMockReq({
      headers: {
        authorization: `Bearer ${token}`,
        'x-user-id': 'victim-user',
      },
    });
    const okRes = createMockRes();
    requireAuth(authReq, okRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(authReq.userId, 'user-1');
  } finally {
    if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
    else delete process.env.JWT_SECRET;
    if (prevIssuer !== undefined) process.env.JWT_ISSUER = prevIssuer;
    else delete process.env.JWT_ISSUER;
    if (prevAudience !== undefined) process.env.JWT_AUDIENCE = prevAudience;
    else delete process.env.JWT_AUDIENCE;
  }
});

test('2. Register, duplicate block, login, refresh rotation, reuse revocation, and logout work end-to-end', async () => {
  resetAuthRateLimitsForTests();
  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef';

  const users = new Map();
  const refreshTokens = new Map();
  let idSeq = 1;

  const origUserFindOne = User.findOne;
  const origUserFindById = User.findById;
  const origUserCreate = User.create;
  const origRefreshCreate = RefreshToken.create;
  const origRefreshFindOne = RefreshToken.findOne;
  const origRefreshUpdateOne = RefreshToken.updateOne;
  const origRefreshUpdateMany = RefreshToken.updateMany;

  User.findOne = ({ email }) => ({
    lean: async () => [...users.values()].find((u) => u.email === email) || null,
  });
  User.findById = (id) => ({
    lean: async () => users.get(String(id)) || null,
  });
  User.create = async ({ email, name, passwordHash }) => {
    const doc = { _id: `u-${idSeq++}`, email, name: name || '', passwordHash };
    users.set(doc._id, doc);
    return doc;
  };
  RefreshToken.create = async (data) => {
    const doc = { _id: `rt-${idSeq++}`, revokedAt: null, ...data };
    refreshTokens.set(doc.tokenHash, doc);
    return doc;
  };
  RefreshToken.findOne = ({ tokenHash }) => ({
    lean: async () => refreshTokens.get(tokenHash) || null,
  });
  RefreshToken.updateOne = async (filter, update) => {
    for (const doc of refreshTokens.values()) {
      if (
        (filter._id && doc._id === filter._id) ||
        (filter.tokenHash && doc.tokenHash === filter.tokenHash)
      ) {
        Object.assign(doc, update.$set);
      }
    }
  };
  RefreshToken.updateMany = async (filter, update) => {
    for (const doc of refreshTokens.values()) {
      if (filter.familyId && doc.familyId === filter.familyId && doc.revokedAt === null) {
        Object.assign(doc, update.$set);
      }
    }
  };

  try {
    // Register
    const regRes = createMockRes();
    await register(
      createMockReq({
        body: { email: 'Owner@Vybe.Test', password: 'Password123', name: 'Owner' },
      }),
      regRes
    );
    assert.equal(regRes.statusCode, 201);
    assert.ok(regRes.payload.accessToken);
    assert.ok(regRes.payload.refreshToken);
    assert.equal(regRes.payload.user.email, 'owner@vybe.test');

    // Duplicate registration rejected
    const dupRes = createMockRes();
    await register(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'Password123' } }),
      dupRes
    );
    assert.equal(dupRes.statusCode, 409);

    // Wrong password rejected
    const badLogin = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'WrongPassword1' } }),
      badLogin
    );
    assert.equal(badLogin.statusCode, 401);

    // Valid login
    const okLogin = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'Password123' } }),
      okLogin
    );
    assert.equal(okLogin.statusCode, 200);
    const rt1 = okLogin.payload.refreshToken;

    // Refresh rotation
    const refRes = createMockRes();
    await refreshSession(createMockReq({ body: { refreshToken: rt1 } }), refRes);
    assert.equal(refRes.statusCode, 200);
    const rt2 = refRes.payload.refreshToken;
    assert.notEqual(rt2, rt1);

    // Reuse of rotated rt1 triggers family revocation -> rt2 becomes invalid too
    const reuseRes = createMockRes();
    await refreshSession(createMockReq({ body: { refreshToken: rt1 } }), reuseRes);
    assert.equal(reuseRes.statusCode, 401);
    assert.equal(reuseRes.payload.code, 'AUTH_REFRESH_REUSED');

    const postReuseRes = createMockRes();
    await refreshSession(createMockReq({ body: { refreshToken: rt2 } }), postReuseRes);
    assert.equal(postReuseRes.statusCode, 401);

    // Logout revokes token
    const login2 = createMockRes();
    await login(
      createMockReq({ body: { email: 'owner@vybe.test', password: 'Password123' } }),
      login2
    );
    const rt3 = login2.payload.refreshToken;
    const outRes = createMockRes();
    await logout(createMockReq({ body: { refreshToken: rt3 } }), outRes);
    assert.equal(outRes.statusCode, 200);
    assert.ok(refreshTokens.get(hashRefreshToken(rt3)).revokedAt);
  } finally {
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    User.create = origUserCreate;
    RefreshToken.create = origRefreshCreate;
    RefreshToken.findOne = origRefreshFindOne;
    RefreshToken.updateOne = origRefreshUpdateOne;
    RefreshToken.updateMany = origRefreshUpdateMany;
    resetAuthRateLimitsForTests();
    if (prevSecret !== undefined) process.env.JWT_SECRET = prevSecret;
    else delete process.env.JWT_SECRET;
  }
});

test('3. Companion controller ignores forged body userId and isolates cross-user wardrobe access', async () => {
  resetCompanionRateLimitsForTests();
  const origFind = Garment.find;
  Garment.find = (filter) => ({
    lean: async () =>
      filter.userId === 'auth-user-1'
        ? [{ _id: 'g1', userId: 'auth-user-1', name: 'Owner Jeans', category: 'Jeans', color: 'Navy' }]
        : [{ _id: 'g2', userId: 'victim-2', name: 'Victim Jacket', category: 'Jacket', color: 'Black' }],
  });

  try {
    const res = createMockRes();
    await evaluateCompanionScreenProduct(
      {
        userId: 'auth-user-1',
        body: {
          userId: 'victim-2',
          product: { title: 'White Shirt', category: 'Shirt', color: 'White', confidence: 0.85 },
        },
      },
      res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.wardrobeCount, 1);
    assert.equal(res.payload.suggestedCombinations[0].garmentId, 'g1');
  } finally {
    Garment.find = origFind;
    resetCompanionRateLimitsForTests();
  }
});

test('4. Legacy wardrobe migration checks ambiguous ownership, maps default-vybe-user safely, and is idempotent', async () => {
  const origUserFindOne = User.findOne;
  const models = [Garment, Outfit, PreferenceFeedback, StylingConversation, TryOnJob, UserProfile, WearHistory];
  const originals = models.map((m) => ({
    m,
    distinct: m.distinct,
    find: m.find,
    findOne: m.findOne,
    updateMany: m.updateMany,
  }));

  const garmentDocs = [
    { _id: 'g-legacy-1', userId: 'default-vybe-user' },
    { _id: 'g-legacy-2', userId: null },
  ];

  User.findOne = () => ({ lean: async () => ({ _id: 'owner-object-id', email: 'owner@vybe.test' }) });
  for (const m of models) {
    m.distinct = async () => [];
    m.find = () => ({
      lean: async () => (m === Garment ? garmentDocs.filter((d) => d.userId === 'default-vybe-user' || d.userId === null) : []),
    });
    m.findOne = () => ({ lean: async () => null });
    m.updateMany = async (_filter, update) => {
      if (m !== Garment) return { modifiedCount: 0 };
      let count = 0;
      for (const d of garmentDocs) {
        if (d.userId === 'default-vybe-user' || d.userId === null) {
          d.userId = update.$set.userId;
          count += 1;
        }
      }
      return { modifiedCount: count };
    };
  }

  try {
    const dryRun = await runLegacyWardrobeMigration({ ownerEmail: 'owner@vybe.test', apply: false });
    assert.equal(dryRun.summary.garments.found, 2);
    assert.equal(dryRun.summary.garments.updated, 0);

    const applied = await runLegacyWardrobeMigration({
      ownerEmail: 'owner@vybe.test',
      apply: true,
      backupFile: `${process.cwd()}/migration-test-backup.json`,
    });
    assert.equal(applied.summary.garments.updated, 2);
    assert.equal(garmentDocs[0].userId, 'owner-object-id');

    // Second run is idempotent (0 remaining)
    const repeat = await runLegacyWardrobeMigration({ ownerEmail: 'owner@vybe.test', apply: false });
    assert.equal(repeat.summary.garments.found, 0);

    // Ambiguous other user blocks migration
    Garment.distinct = async () => ['unrelated-user-99'];
    await assert.rejects(
      () => runLegacyWardrobeMigration({ ownerEmail: 'owner@vybe.test', apply: false }),
      /Ambiguous database state/i
    );
  } finally {
    const fs = await import('node:fs');
    if (fs.existsSync(`${process.cwd()}/migration-test-backup.json`)) {
      fs.unlinkSync(`${process.cwd()}/migration-test-backup.json`);
    }
    User.findOne = origUserFindOne;
    for (const o of originals) {
      o.m.distinct = o.distinct;
      o.m.find = o.find;
      o.m.findOne = o.findOne;
      o.m.updateMany = o.updateMany;
    }
  }
});

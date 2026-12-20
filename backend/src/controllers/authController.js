import crypto from 'node:crypto';
import User from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import {
  checkAuthRateLimit,
  generateRefreshTokenValue,
  getJwtConfig,
  hashPassword,
  hashRefreshToken,
  isValidEmail,
  normalizeEmail,
  signAccessToken,
  validatePasswordStrength,
  verifyPassword,
} from '../services/authService.js';

const toSafeUserDto = (user) => ({
  id: String(user._id),
  email: user.email,
  name: user.name || '',
});

const issueSessionTokens = async (user, familyId = crypto.randomUUID()) => {
  const cfg = getJwtConfig();
  const { token: accessToken, expiresIn } = signAccessToken(user);
  const refreshToken = generateRefreshTokenValue();
  const tokenHash = hashRefreshToken(refreshToken);

  await RefreshToken.create({
    userId: String(user._id),
    tokenHash,
    familyId,
    expiresAt: new Date(Date.now() + cfg.refreshTtlSeconds * 1000),
  });

  return {
    accessToken,
    refreshToken,
    expiresIn,
    user: toSafeUserDto(user),
  };
};

const getRateKey = (req, email = '') =>
  `${req.ip || 'local'}:${normalizeEmail(email) || 'anon'}`;

export const register = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';

    const rate = checkAuthRateLimit(`reg:${getRateKey(req, email)}`);
    if (!rate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many registration attempts. Please wait ${rate.retryAfterSeconds}s.`,
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_EMAIL',
        message: 'Please provide a valid email address.',
      });
    }

    const pwCheck = validatePasswordStrength(password);
    if (!pwCheck.ok) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_WEAK_PASSWORD',
        message: pwCheck.message,
      });
    }

    if (!getJwtConfig().configured) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication service is not configured on the server.',
      });
    }

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return res.status(409).json({
        success: false,
        code: 'AUTH_EMAIL_EXISTS',
        message: 'An account with this email already exists.',
      });
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({ email, name, passwordHash });
    const session = await issueSessionTokens(user);

    return res.status(201).json({
      success: true,
      ...session,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        code: 'AUTH_EMAIL_EXISTS',
        message: 'An account with this email already exists.',
      });
    }
    console.error('Auth register error:', error?.message || error);
    return res.status(500).json({
      success: false,
      code: 'AUTH_REGISTER_FAILED',
      message: 'Unable to create account right now.',
    });
  }
};

export const login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const rate = checkAuthRateLimit(`login:${getRateKey(req, email)}`);
    if (!rate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many login attempts. Please wait ${rate.retryAfterSeconds}s.`,
      });
    }

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_INPUT',
        message: 'Email and password are required.',
      });
    }

    if (!getJwtConfig().configured) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication service is not configured on the server.',
      });
    }

    const user = await User.findOne({ email }).lean();
    const valid = user
      ? await verifyPassword(password, user.passwordHash)
      : false;

    if (!user || !valid) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }

    const session = await issueSessionTokens(user);
    return res.json({
      success: true,
      ...session,
    });
  } catch (error) {
    console.error('Auth login error:', error?.message || error);
    return res.status(500).json({
      success: false,
      code: 'AUTH_LOGIN_FAILED',
      message: 'Unable to sign in right now.',
    });
  }
};

export const refreshSession = async (req, res) => {
  try {
    const rawRefresh =
      typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken.trim()
        : '';

    const rate = checkAuthRateLimit(`refresh:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many token refresh attempts. Please wait ${rate.retryAfterSeconds}s.`,
      });
    }

    if (!rawRefresh) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_REFRESH_REQUIRED',
        message: 'Refresh token is required.',
      });
    }

    const tokenHash = hashRefreshToken(rawRefresh);
    const tokenDoc = await RefreshToken.findOne({ tokenHash }).lean();
    if (!tokenDoc) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_INVALID_REFRESH',
        message: 'Invalid refresh token.',
      });
    }

    if (tokenDoc.revokedAt) {
      // Reuse of a rotated/revoked token: revoke entire token family immediately
      await RefreshToken.updateMany(
        { familyId: tokenDoc.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      return res.status(401).json({
        success: false,
        code: 'AUTH_REFRESH_REUSED',
        message: 'Session has been revoked due to token reuse. Please sign in again.',
      });
    }

    if (new Date(tokenDoc.expiresAt).getTime() <= Date.now()) {
      await RefreshToken.updateOne(
        { _id: tokenDoc._id },
        { $set: { revokedAt: new Date() } }
      );
      return res.status(401).json({
        success: false,
        code: 'AUTH_REFRESH_EXPIRED',
        message: 'Refresh token has expired. Please sign in again.',
      });
    }

    const user = await User.findById(tokenDoc.userId).lean();
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_INVALID_REFRESH',
        message: 'Account not found.',
      });
    }

    const cfg = getJwtConfig();
    const { token: accessToken, expiresIn } = signAccessToken(user);
    const nextRefresh = generateRefreshTokenValue();
    const nextHash = hashRefreshToken(nextRefresh);

    await RefreshToken.updateOne(
      { _id: tokenDoc._id },
      { $set: { revokedAt: new Date(), replacedByHash: nextHash } }
    );
    await RefreshToken.create({
      userId: String(user._id),
      tokenHash: nextHash,
      familyId: tokenDoc.familyId,
      expiresAt: new Date(Date.now() + cfg.refreshTtlSeconds * 1000),
    });

    return res.json({
      success: true,
      accessToken,
      refreshToken: nextRefresh,
      expiresIn,
      user: toSafeUserDto(user),
    });
  } catch (error) {
    console.error('Auth refresh error:', error?.message || error);
    return res.status(500).json({
      success: false,
      code: 'AUTH_REFRESH_FAILED',
      message: 'Unable to refresh session.',
    });
  }
};

export const logout = async (req, res) => {
  try {
    const rawRefresh =
      typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken.trim()
        : '';

    if (rawRefresh) {
      const tokenHash = hashRefreshToken(rawRefresh);
      await RefreshToken.updateOne(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    return res.json({ success: true });
  } catch (error) {
    console.error('Auth logout error:', error?.message || error);
    return res.status(500).json({
      success: false,
      code: 'AUTH_LOGOUT_FAILED',
      message: 'Unable to log out cleanly.',
    });
  }
};

export const getCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.userId).lean();
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_USER_NOT_FOUND',
        message: 'Authenticated account not found.',
      });
    }
    return res.json({
      success: true,
      user: toSafeUserDto(user),
    });
  } catch {
    return res.status(500).json({
      success: false,
      code: 'AUTH_ME_FAILED',
      message: 'Unable to load account details.',
    });
  }
};

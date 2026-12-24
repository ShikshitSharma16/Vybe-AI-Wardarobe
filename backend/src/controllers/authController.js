import crypto from 'node:crypto';
import User from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import PasswordResetToken from '../models/PasswordResetToken.js';
import {
  PASSWORD_RESET_TTL_SECONDS,
  checkAuthRateLimit,
  checkForgotPasswordEmailRateLimit,
  checkForgotPasswordIpRateLimit,
  checkResetPasswordRateLimit,
  generatePasswordResetToken,
  generateRefreshTokenValue,
  getJwtConfig,
  hashPassword,
  hashPasswordResetToken,
  hashRefreshToken,
  isValidEmail,
  normalizeEmail,
  signAccessToken,
  validatePasswordStrength,
  verifyPassword,
} from '../services/authService.js';
import {
  getEmailConfig,
  sendPasswordResetEmail,
} from '../services/emailService.js';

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

const GENERIC_FORGOT_PASSWORD_MESSAGE =
  "If an account exists for that email, we've sent a password reset link.";

export const forgotPassword = async (req, res) => {
  try {
    const ipKey = `fp-ip:${req.ip || 'local'}`;
    const ipRate = checkForgotPasswordIpRateLimit(ipKey);
    if (!ipRate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many password reset requests. Please wait ${ipRate.retryAfterSeconds}s.`,
      });
    }

    const email = normalizeEmail(req.body?.email);
    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_EMAIL',
        message: 'Please provide a valid email address.',
      });
    }

    const emailRate = checkForgotPasswordEmailRateLimit(`fp-email:${email}`);
    if (!emailRate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many reset requests for this email. Please wait ${emailRate.retryAfterSeconds}s.`,
      });
    }

    // Check email delivery config before user lookup to prevent account enumeration
    if (!getEmailConfig().configured) {
      return res.status(503).json({
        success: false,
        code: 'AUTH_EMAIL_NOT_CONFIGURED',
        message:
          'Password reset email service is not configured on the server yet.',
      });
    }

    const user = await User.findOne({ email }).lean();
    if (!user) {
      // Uniform success response — never reveal whether an email is registered
      return res.status(200).json({
        success: true,
        message: GENERIC_FORGOT_PASSWORD_MESSAGE,
      });
    }

    const now = new Date();
    // Invalidate all prior active reset tokens for this user
    await PasswordResetToken.updateMany(
      { userId: String(user._id), usedAt: null, invalidatedAt: null },
      { $set: { invalidatedAt: now } }
    );

    const rawToken = generatePasswordResetToken();
    const tokenHash = hashPasswordResetToken(rawToken);
    const expiresAt = new Date(
      now.getTime() + PASSWORD_RESET_TTL_SECONDS * 1000
    );

    const created = await PasswordResetToken.create({
      userId: String(user._id),
      tokenHash,
      expiresAt,
      requestedIp: String(req.ip || '').slice(0, 64),
    });

    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name || '',
        rawToken,
        expiresMinutes: Math.round(PASSWORD_RESET_TTL_SECONDS / 60),
      });
    } catch (emailError) {
      // Invalidate token immediately if delivery failed so no orphaned token remains
      await PasswordResetToken.updateOne(
        { _id: created._id },
        { $set: { invalidatedAt: new Date() } }
      );
      console.error(
        'Forgot password email delivery failed:',
        emailError?.code || emailError?.name || 'SMTP_ERROR'
      );
      return res.status(502).json({
        success: false,
        code: 'AUTH_EMAIL_SEND_FAILED',
        message:
          'Unable to send the reset email right now. Please try again shortly.',
      });
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_FORGOT_PASSWORD_MESSAGE,
    });
  } catch (error) {
    console.error('Auth forgot-password error:', error?.code || error?.name || 'ERROR');
    return res.status(500).json({
      success: false,
      code: 'AUTH_FORGOT_PASSWORD_FAILED',
      message: 'Unable to process password reset request right now.',
    });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const rate = checkResetPasswordRateLimit(`rp-ip:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({
        success: false,
        code: 'AUTH_RATE_LIMITED',
        message: `Too many reset attempts. Please wait ${rate.retryAfterSeconds}s.`,
      });
    }

    const rawToken =
      typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    const hasConfirm = typeof req.body?.confirmPassword === 'string';
    const confirmPassword = hasConfirm ? req.body.confirmPassword : password;

    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_RESET_TOKEN',
        message: 'This reset link is invalid or has expired. Please request a new one.',
      });
    }

    if (hasConfirm && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_PASSWORD_MISMATCH',
        message: 'Passwords do not match.',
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

    const tokenHash = hashPasswordResetToken(rawToken);
    const now = new Date();

    // Atomic single-use token consumption prevents concurrent replay races
    const tokenDoc = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      { new: true }
    );

    if (!tokenDoc) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_RESET_TOKEN',
        message: 'This reset link is invalid or has expired. Please request a new one.',
      });
    }

    const user = await User.findById(tokenDoc.userId).lean();
    if (!user) {
      return res.status(400).json({
        success: false,
        code: 'AUTH_INVALID_RESET_TOKEN',
        message: 'This reset link is invalid or has expired. Please request a new one.',
      });
    }

    const passwordHash = await hashPassword(password);
    // Update ONLY passwordHash so user ID, wardrobe, outfits, history, and feedback stay untouched
    await User.updateOne({ _id: user._id }, { $set: { passwordHash } });

    // Invalidate any other remaining reset tokens for this user
    await PasswordResetToken.updateMany(
      {
        userId: String(user._id),
        usedAt: null,
        invalidatedAt: null,
      },
      { $set: { invalidatedAt: now } }
    );

    // Revoke obsolete refresh tokens; optionally preserve the caller's own active dev session
    const keepRawRefresh =
      typeof req.body?.keepCurrentRefreshToken === 'string'
        ? req.body.keepCurrentRefreshToken.trim()
        : '';
    if (keepRawRefresh) {
      const keepHash = hashRefreshToken(keepRawRefresh);
      const keepDoc = await RefreshToken.findOne({ tokenHash: keepHash }).lean();
      if (keepDoc && keepDoc.userId === String(user._id) && !keepDoc.revokedAt) {
        await RefreshToken.updateMany(
          {
            userId: String(user._id),
            revokedAt: null,
            familyId: { $ne: keepDoc.familyId },
          },
          { $set: { revokedAt: now } }
        );
      } else {
        await RefreshToken.updateMany(
          { userId: String(user._id), revokedAt: null },
          { $set: { revokedAt: now } }
        );
      }
    } else {
      await RefreshToken.updateMany(
        { userId: String(user._id), revokedAt: null },
        { $set: { revokedAt: now } }
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset. You can now sign in with your new password.',
    });
  } catch (error) {
    console.error('Auth reset-password error:', error?.code || error?.name || 'ERROR');
    return res.status(500).json({
      success: false,
      code: 'AUTH_RESET_PASSWORD_FAILED',
      message: 'Unable to reset password right now.',
    });
  }
};

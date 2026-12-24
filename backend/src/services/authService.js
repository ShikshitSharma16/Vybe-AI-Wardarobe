import crypto from 'node:crypto';
import { createUserWindowRateLimiter } from './llmStylingService.js';

export const DEFAULT_JWT_ISSUER = 'vybe-api';
export const DEFAULT_JWT_AUDIENCE = 'vybe-clients';
export const DEFAULT_ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
export const DEFAULT_REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const PASSWORD_RESET_TTL_SECONDS = 15 * 60; // 15 minutes
export const MIN_PASSWORD_LENGTH = 8;

export const AUTH_RATE_LIMIT = {
  maxRequests: 15,
  windowMs: 60_000,
};

export const FORGOT_PASSWORD_IP_LIMIT = {
  maxRequests: 10,
  windowMs: 15 * 60_000,
};

export const FORGOT_PASSWORD_EMAIL_LIMIT = {
  maxRequests: 5,
  windowMs: 15 * 60_000,
};

export const RESET_PASSWORD_IP_LIMIT = {
  maxRequests: 15,
  windowMs: 15 * 60_000,
};

const authRateLimiter = createUserWindowRateLimiter(AUTH_RATE_LIMIT);
const forgotPasswordIpLimiter = createUserWindowRateLimiter(FORGOT_PASSWORD_IP_LIMIT);
const forgotPasswordEmailLimiter = createUserWindowRateLimiter(FORGOT_PASSWORD_EMAIL_LIMIT);
const resetPasswordIpLimiter = createUserWindowRateLimiter(RESET_PASSWORD_IP_LIMIT);

export const checkAuthRateLimit = (key) => authRateLimiter.check(key);
export const checkForgotPasswordIpRateLimit = (key) =>
  forgotPasswordIpLimiter.check(key);
export const checkForgotPasswordEmailRateLimit = (key) =>
  forgotPasswordEmailLimiter.check(key);
export const checkResetPasswordRateLimit = (key) =>
  resetPasswordIpLimiter.check(key);
export const resetAuthRateLimitsForTests = () => {
  authRateLimiter.reset();
  forgotPasswordIpLimiter.reset();
  forgotPasswordEmailLimiter.reset();
  resetPasswordIpLimiter.reset();
};

export const normalizeEmail = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

export const isValidEmail = (email) => {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) && normalized.length <= 254;
};

export const validatePasswordStrength = (password) => {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > 128) {
    return { ok: false, message: 'Password must not exceed 128 characters.' };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      ok: false,
      message: 'Password must include at least one letter and one number.',
    };
  }
  return { ok: true };
};

export const getJwtConfig = () => {
  const secret = String(process.env.JWT_SECRET || '').trim();
  const issuer =
    String(process.env.JWT_ISSUER || '').trim() || DEFAULT_JWT_ISSUER;
  const audience =
    String(process.env.JWT_AUDIENCE || '').trim() || DEFAULT_JWT_AUDIENCE;
  const accessRaw = Number(process.env.JWT_ACCESS_EXPIRES_IN_SECONDS);
  const refreshRaw = Number(process.env.JWT_REFRESH_EXPIRES_IN_SECONDS);

  const accessTtlSeconds =
    Number.isFinite(accessRaw) && accessRaw >= 60 && accessRaw <= 86_400
      ? Math.round(accessRaw)
      : DEFAULT_ACCESS_TTL_SECONDS;
  const refreshTtlSeconds =
    Number.isFinite(refreshRaw) && refreshRaw >= 300 && refreshRaw <= 90 * 86_400
      ? Math.round(refreshRaw)
      : DEFAULT_REFRESH_TTL_SECONDS;

  return {
    secret,
    configured: secret.length >= 32,
    issuer,
    audience,
    accessTtlSeconds,
    refreshTtlSeconds,
  };
};

export const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      64,
      { N: 16384, r: 8, p: 1 },
      (err, key) => {
        if (err) reject(err);
        else resolve(key.toString('hex'));
      }
    );
  });
  return `scrypt$${salt}$${derived}`;
};

export const verifyPassword = async (password, storedHash) => {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = await new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      64,
      { N: 16384, r: 8, p: 1 },
      (err, key) => {
        if (err) reject(err);
        else resolve(key);
      }
    );
  });
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
};

const base64UrlEncode = (input) =>
  Buffer.from(input).toString('base64url');

const base64UrlDecodeJson = (segment) => {
  const raw = Buffer.from(segment, 'base64url').toString('utf8');
  return JSON.parse(raw);
};

export const signAccessToken = (user, nowSeconds = Math.floor(Date.now() / 1000)) => {
  const cfg = getJwtConfig();
  if (!cfg.configured) {
    const err = new Error('Server JWT_SECRET is not configured (minimum 32 characters).');
    err.code = 'AUTH_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: String(user._id || user.id),
      email: normalizeEmail(user.email),
      typ: 'access',
      iss: cfg.issuer,
      aud: cfg.audience,
      iat: nowSeconds,
      exp: nowSeconds + cfg.accessTtlSeconds,
      jti: crypto.randomUUID(),
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto
    .createHmac('sha256', cfg.secret)
    .update(signingInput)
    .digest('base64url');

  return {
    token: `${signingInput}.${sig}`,
    expiresIn: cfg.accessTtlSeconds,
  };
};

export const verifyAccessToken = (token, nowSeconds = Math.floor(Date.now() / 1000)) => {
  const cfg = getJwtConfig();
  if (!cfg.configured) {
    return { ok: false, status: 503, code: 'AUTH_NOT_CONFIGURED', message: 'Authentication is not configured on the server.' };
  }
  if (typeof token !== 'string' || !token.trim()) {
    return { ok: false, status: 401, code: 'AUTH_REQUIRED', message: 'Authentication token is required.' };
  }
  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Malformed authentication token.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header;
  let payload;
  try {
    header = base64UrlDecodeJson(headerB64);
    payload = base64UrlDecodeJson(payloadB64);
  } catch {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Invalid authentication token.' };
  }

  if (header?.alg !== 'HS256' || header?.typ !== 'JWT') {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Unsupported token algorithm.' };
  }

  const expectedSig = crypto
    .createHmac('sha256', cfg.secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  let actualSig;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Invalid token signature.' };
  }

  if (
    actualSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(actualSig, expectedSig)
  ) {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Invalid authentication token.' };
  }

  if (payload?.typ !== 'access' || typeof payload?.sub !== 'string' || !payload.sub.trim()) {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Invalid token subject.' };
  }
  if (payload?.iss !== cfg.issuer || payload?.aud !== cfg.audience) {
    return { ok: false, status: 401, code: 'AUTH_INVALID_TOKEN', message: 'Invalid token issuer or audience.' };
  }
  if (typeof payload?.exp !== 'number' || payload.exp <= nowSeconds) {
    return { ok: false, status: 401, code: 'AUTH_TOKEN_EXPIRED', message: 'Authentication token has expired.' };
  }

  return {
    ok: true,
    userId: payload.sub.trim(),
    email: typeof payload.email === 'string' ? payload.email : '',
  };
};

export const generateRefreshTokenValue = () =>
  crypto.randomBytes(48).toString('base64url');

export const hashRefreshToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');

export const generatePasswordResetToken = () =>
  crypto.randomBytes(32).toString('base64url');

export const hashPasswordResetToken = (rawToken) =>
  crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');

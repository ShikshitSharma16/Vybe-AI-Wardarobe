import { verifyAccessToken } from '../services/authService.js';

export const DEFAULT_USER_ID = 'default-vybe-user';

/**
 * Verifies the Bearer JWT access token and sets req.userId strictly from
 * the verified token subject. Never trusts client-supplied x-user-id headers
 * or falls back to DEFAULT_USER_ID.
 */
export const requireAuth = (req, res, next) => {
  const authHeader = req.header('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match ? match[1].trim() : '';

  if (!token) {
    return res.status(401).json({
      success: false,
      code: 'AUTH_REQUIRED',
      message: 'Authentication required. Please sign in.',
    });
  }

  const verification = verifyAccessToken(token);
  if (!verification.ok) {
    return res.status(verification.status || 401).json({
      success: false,
      code: verification.code || 'AUTH_INVALID_TOKEN',
      message: verification.message || 'Invalid or expired authentication token.',
    });
  }

  req.userId = verification.userId;
  req.userEmail = verification.email;
  return next();
};

/**
 * Strictly scopes MongoDB queries to the authenticated userId.
 */
export const buildUserFilter = (userId) => ({ userId });

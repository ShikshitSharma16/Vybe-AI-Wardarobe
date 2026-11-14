/**
 * Resolves the active user context for each request.
 *
 * Currently defaults to a single local/demo user so the mobile app can be
 * tested without authentication screens. When JWT or session auth is added,
 * this middleware can validate the auth token and set req.userId.
 */
export const DEFAULT_USER_ID = 'default-vybe-user';

export const resolveUserContext = (req, res, next) => {
  const headerUserId = req.header('x-user-id');
  req.userId =
    typeof headerUserId === 'string' && headerUserId.trim().length > 0
      ? headerUserId.trim()
      : DEFAULT_USER_ID;
  next();
};

/**
 * Matches records owned by userId, plus legacy records created before userId
 * was added when operating as the default demo user.
 */
export const buildUserFilter = (userId) => {
  if (userId === DEFAULT_USER_ID) {
    return {
      $or: [{ userId }, { userId: { $exists: false } }, { userId: null }],
    };
  }
  return { userId };
};


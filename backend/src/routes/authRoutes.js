import { Router } from 'express';
import {
  forgotPassword,
  getCurrentUser,
  login,
  logout,
  register,
  refreshSession,
  resetPassword,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/userContext.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refreshSession);
router.post('/logout', logout);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.get('/me', requireAuth, getCurrentUser);

export default router;

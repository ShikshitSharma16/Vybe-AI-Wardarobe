import { Router } from 'express';
import {
  getCurrentUser,
  login,
  logout,
  register,
  refreshSession,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/userContext.js';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refreshSession);
router.post('/logout', logout);
router.get('/me', requireAuth, getCurrentUser);

export default router;

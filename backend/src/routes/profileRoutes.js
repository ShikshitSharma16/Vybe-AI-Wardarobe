import { Router } from 'express';
import {
  getProfile,
  resetLearnedPreferences,
  updateProfile,
} from '../controllers/profileController.js';

const router = Router();

router.get('/', getProfile);
router.put('/', updateProfile);
router.patch('/', updateProfile);
router.post('/reset-learning', resetLearnedPreferences);

export default router;


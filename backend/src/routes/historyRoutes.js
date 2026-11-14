import { Router } from 'express';
import {
  getWardrobeStats,
  getWearHistory,
  markOutfitWorn,
} from '../controllers/historyController.js';

const router = Router();

router.get('/', getWearHistory);
router.get('/stats', getWardrobeStats);
router.post('/wear', markOutfitWorn);

export default router;


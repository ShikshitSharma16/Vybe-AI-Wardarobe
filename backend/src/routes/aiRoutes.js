import { Router } from 'express';
import {
  predictGarmentCategory,
  suggestGarmentFabric,
} from '../controllers/aiController.js';

const router = Router();

router.post('/predict', predictGarmentCategory);
router.post('/suggest-fabric', suggestGarmentFabric);

export default router;


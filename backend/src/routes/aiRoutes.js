import { Router } from 'express';
import { predictGarmentCategory } from '../controllers/aiController.js';

const router = Router();

router.post('/predict', predictGarmentCategory);

export default router;


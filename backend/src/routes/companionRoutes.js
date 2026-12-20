import { Router } from 'express';
import { evaluateCompanionScreenProduct } from '../controllers/companionController.js';

const router = Router();

router.post('/evaluate', evaluateCompanionScreenProduct);

export default router;

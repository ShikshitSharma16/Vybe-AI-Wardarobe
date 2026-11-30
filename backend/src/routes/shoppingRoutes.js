import { Router } from 'express';
import { searchMissingItemProducts } from '../controllers/shoppingController.js';

const router = Router();

router.post('/products', searchMissingItemProducts);

export default router;


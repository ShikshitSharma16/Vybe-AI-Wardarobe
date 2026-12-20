import { Router } from 'express';
import {
  createGarment,
  deleteGarment,
  getGarmentById,
  getGarments,
  markGarmentWorn,
  retryGarmentCataloguePresentation,
  updateGarment,
} from '../controllers/garmentController.js';

const router = Router();

router.get('/', getGarments);
router.post('/', createGarment);
router.get('/:id', getGarmentById);
router.patch('/:id', updateGarment);
router.put('/:id', updateGarment);
router.patch('/:id/wear', markGarmentWorn);
router.post('/:id/catalogue-retry', retryGarmentCataloguePresentation);
router.delete('/:id', deleteGarment);

export default router;


import { Router } from 'express';
import {
  checkOutfitStyling,
  deleteSavedOutfit,
  getSavedOutfits,
  recommendOutfits,
  saveOutfit,
  submitOutfitFeedback,
} from '../controllers/outfitController.js';
import { imageUpload } from '../middleware/uploadMiddleware.js';

const router = Router();

const optionalPhotoUpload = (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return imageUpload.single('image')(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          success: false,
          message: err.message,
        });
      }
      return next();
    });
  }
  return next();
};

router.get('/recommend', recommendOutfits);
router.get('/', getSavedOutfits);
router.post('/', saveOutfit);
router.delete('/:id', deleteSavedOutfit);
router.post('/feedback', submitOutfitFeedback);
router.post('/style-check', optionalPhotoUpload, checkOutfitStyling);

export default router;


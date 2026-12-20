import { Router } from 'express';
import {
  createTryOnJob,
  deleteTryOnJob,
  evaluateTryOnOutfit,
  getTryOnConfig,
  getTryOnJobResultImage,
  getTryOnJobStatus,
} from '../controllers/tryOnController.js';
import { imageUpload } from '../middleware/uploadMiddleware.js';

const router = Router();

const handleOptionalPersonUpload = (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return imageUpload.single('personImage')(req, res, (err) => {
      if (err) {
        return res.status(400).json({
          success: false,
          code: 'TRYON_UPLOAD_ERROR',
          message: err.message,
        });
      }
      return next();
    });
  }
  return next();
};

router.get('/config', getTryOnConfig);
router.post('/evaluate', evaluateTryOnOutfit);
router.post('/jobs', handleOptionalPersonUpload, createTryOnJob);
router.get('/jobs/:id', getTryOnJobStatus);
router.get('/jobs/:id/result-image', getTryOnJobResultImage);
router.delete('/jobs/:id', deleteTryOnJob);

export default router;

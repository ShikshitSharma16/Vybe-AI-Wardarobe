import { Router } from 'express';
import { uploadGarmentImage } from '../controllers/uploadController.js';

const router = Router();

router.post('/', uploadGarmentImage);

export default router;


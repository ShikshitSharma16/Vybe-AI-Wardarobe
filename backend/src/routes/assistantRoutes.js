import { Router } from 'express';
import { askStylingAssistant } from '../controllers/assistantController.js';

const router = Router();

router.post('/recommend', askStylingAssistant);

export default router;


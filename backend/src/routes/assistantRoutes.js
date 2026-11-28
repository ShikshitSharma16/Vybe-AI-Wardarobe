import { Router } from 'express';
import {
  askStylingAssistant,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  sendConversationMessage,
} from '../controllers/assistantController.js';

const router = Router();

router.post('/recommend', askStylingAssistant);
router.get('/conversations', listConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:id', getConversation);
router.post('/conversations/:id/messages', sendConversationMessage);
router.delete('/conversations/:id', deleteConversation);

export default router;


import { Router } from 'express';
import {
  askStylingAssistant,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  sendConversationMessage,
  transcribeAssistantAudio,
} from '../controllers/assistantController.js';
import { audioUpload } from '../middleware/uploadMiddleware.js';

const router = Router();

const requireAuthenticatedUser = (req, res, next) => {
  const authenticatedUserId =
    typeof req.userId === 'string' ? req.userId.trim() : '';
  if (!authenticatedUserId) {
    return res.status(401).json({
      success: false,
      code: 'AUTHENTICATION_REQUIRED',
      message: 'Authenticated user context is required for voice audio transcription.',
    });
  }
  return next();
};

const singleAudioUpload = (req, res, next) => {
  audioUpload.single('audio')(req, res, (err) => {
    if (!err) {
      return next();
    }

    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        success: false,
        code: 'AUDIO_TOO_LARGE',
        message: 'Audio recording exceeds the 4 MB size limit.',
      });
    }

    if (err.statusCode === 415 || err.code === 'UNSUPPORTED_AUDIO_MIME') {
      return res.status(415).json({
        success: false,
        code: 'UNSUPPORTED_AUDIO_MIME',
        message: err.message,
      });
    }

    return res.status(400).json({
      success: false,
      code: 'INVALID_AUDIO_UPLOAD',
      message: "Please attach one valid audio recording in the 'audio' field.",
    });
  });
};

router.post('/recommend', askStylingAssistant);
router.get('/conversations', listConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:id', getConversation);
router.post('/conversations/:id/messages', sendConversationMessage);
router.delete('/conversations/:id', deleteConversation);
router.post(
  '/transcribe',
  requireAuthenticatedUser,
  singleAudioUpload,
  transcribeAssistantAudio
);

export default router;


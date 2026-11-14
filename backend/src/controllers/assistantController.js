import Garment from '../models/Garment.js';
import { buildUserFilter } from '../middleware/userContext.js';
import { handleStylingAssistantRequest } from '../services/assistantService.js';

export const askStylingAssistant = async (req, res) => {
  try {
    const { prompt = '', occasion = null } = req.body || {};

    if (!String(prompt).trim() && !occasion) {
      return res.status(400).json({
        success: false,
        message: 'Please describe your event or select an occasion.',
      });
    }

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();

    const result = await handleStylingAssistantRequest({
      userId: req.userId,
      garments,
      prompt: String(prompt),
      occasion,
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('Styling assistant error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to process styling request',
    });
  }
};


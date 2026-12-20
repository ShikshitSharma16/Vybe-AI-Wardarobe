import { imageUpload } from '../middleware/uploadMiddleware.js';
import { suggestFabricFromGarmentCues } from '../services/stylistIntelligenceService.js';

export const suggestGarmentFabric = (req, res) => {
  const { name, category, season, notes } = req.body || {};
  const suggestion = suggestFabricFromGarmentCues({
    name: typeof name === 'string' ? name : '',
    category: typeof category === 'string' ? category : '',
    season: typeof season === 'string' ? season : '',
    notes: typeof notes === 'string' ? notes : '',
  });
  return res.json({
    success: true,
    ...suggestion,
  });
};

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000')
  .trim()
  .replace(/\/+$/, '');
const AI_REQUEST_TIMEOUT_MS = 15000;

export const predictGarmentCategory = (req, res) => {
  imageUpload.single('file')(req, res, async (uploadError) => {
    if (uploadError) {
      const statusCode = uploadError.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return res.status(statusCode).json({
        detail: uploadError.message,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        detail: "Please select an image using the 'file' field.",
      });
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      AI_REQUEST_TIMEOUT_MS
    );

    try {
      const formData = new FormData();
      const imageBlob = new Blob([req.file.buffer], {
        type: req.file.mimetype,
      });
      formData.append('file', imageBlob, req.file.originalname || 'garment');

      const aiResponse = await fetch(`${AI_SERVICE_URL}/predict`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      let aiResult;
      try {
        aiResult = await aiResponse.json();
      } catch {
        return res.status(502).json({
          detail: 'The AI service returned an invalid response.',
        });
      }

      // Pass through the AI service JSON and status without renaming its fields.
      return res.status(aiResponse.status).json(aiResult);
    } catch (error) {
      if (error.name === 'AbortError') {
        return res.status(504).json({
          detail: 'Clothing prediction timed out. Please try again.',
        });
      }

      return res.status(502).json({
        detail: 'The clothing classification service is unavailable.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });
};


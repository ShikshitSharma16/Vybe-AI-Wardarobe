import Garment from '../models/Garment.js';
import { buildUserFilter } from '../middleware/userContext.js';
import {
  checkCompanionRateLimit,
  evaluateCompanionProduct,
} from '../services/companionService.js';

export const evaluateCompanionScreenProduct = async (req, res) => {
  try {
    if (!req.userId || typeof req.userId !== 'string') {
      return res.status(401).json({
        success: false,
        code: 'COMPANION_AUTH_REQUIRED',
        message: 'Authenticated VYBE user context is required.',
      });
    }

    // Privacy guard: reject raw screenshots or image base64 payloads
    if (
      req.body?.screenshot ||
      req.body?.screenshotBase64 ||
      req.body?.imageBase64 ||
      req.body?.rawImage
    ) {
      return res.status(400).json({
        success: false,
        code: 'COMPANION_RAW_IMAGE_REJECTED',
        message:
          'Raw screenshots are never accepted by the backend. Send extracted metadata and local visual similarity scores only.',
      });
    }

    const rateCheck = checkCompanionRateLimit(req.userId);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        code: 'COMPANION_RATE_LIMITED',
        message: `Too many companion requests. Please wait ${rateCheck.retryAfterSeconds}s.`,
        retryAfterSeconds: rateCheck.retryAfterSeconds,
      });
    }

    const product = req.body?.product;
    if (!product || typeof product !== 'object' || Array.isArray(product)) {
      return res.status(400).json({
        success: false,
        code: 'COMPANION_INVALID_PAYLOAD',
        message: 'A structured "product" object is required.',
      });
    }

    // Never trust userId in body or headers; always use verified req.userId
    const sanitizedProduct = {
      title: typeof product.title === 'string' ? product.title.slice(0, 140) : '',
      category:
        typeof product.category === 'string' ? product.category.slice(0, 60) : '',
      color: typeof product.color === 'string' ? product.color.slice(0, 40) : '',
      brand: typeof product.brand === 'string' ? product.brand.slice(0, 60) : '',
      sourceApp:
        typeof product.sourceApp === 'string'
          ? product.sourceApp.slice(0, 60)
          : 'Shopping App',
      priceInr: product.priceInr,
      confidence: product.confidence,
    };

    const visualMatches = Array.isArray(req.body?.visualMatches)
      ? req.body.visualMatches.slice(0, 10)
      : [];

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const evaluation = evaluateCompanionProduct({
      garments,
      product: sanitizedProduct,
      visualMatches,
    });

    return res.json({
      success: true,
      wardrobeCount: garments.length,
      ...evaluation,
    });
  } catch (error) {
    console.error('Companion evaluate error:', error?.message || error);
    return res.status(500).json({
      success: false,
      code: 'COMPANION_EVALUATE_FAILED',
      message: 'Unable to evaluate product against your wardrobe right now.',
    });
  }
};

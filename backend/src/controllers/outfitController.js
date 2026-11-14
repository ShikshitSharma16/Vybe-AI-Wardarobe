import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import Outfit from '../models/Outfit.js';
import { buildUserFilter } from '../middleware/userContext.js';
import {
  SUPPORTED_OCCASIONS,
  generateRuleBasedCandidates,
} from '../services/recommendationEngine.js';
import {
  personalizeOutfitCandidates,
  recordFeedbackAndUpdateProfile,
} from '../services/personalizationService.js';
import { enrichMissingItemsWithShoppingGuidance } from '../services/shoppingService.js';
import { evaluateOutfitStyling } from '../services/outfitFeedbackService.js';

export const recommendOutfits = async (req, res) => {
  try {
    const occasion = req.query.occasion
      ? String(req.query.occasion).trim()
      : 'Casual';
    const colorHint = req.query.color ? String(req.query.color).trim() : null;
    const limit = Math.min(Math.max(Number(req.query.limit) || 5, 1), 10);

    const garments = await Garment.find(buildUserFilter(req.userId)).lean();

    const ruleResult = generateRuleBasedCandidates(garments, {
      occasion,
      colorHint,
      limit: limit * 2,
    });

    if (ruleResult.outfits.length === 0) {
      return res.json({
        success: true,
        occasion,
        supportedOccasions: SUPPORTED_OCCASIONS,
        engineMode: 'rule-based',
        message: ruleResult.readinessMessage,
        missingCategories: ruleResult.missingCategories,
        count: 0,
        outfits: [],
      });
    }

    const personalizedResult = await personalizeOutfitCandidates(
      req.userId,
      ruleResult.outfits
    );

    const topOutfits = personalizedResult.outfits.slice(0, limit);
    const enrichedOutfits = await Promise.all(
      topOutfits.map(async (outfit) => ({
        ...outfit,
        missingItems: await enrichMissingItemsWithShoppingGuidance(
          outfit.missingItems,
          {
            occasion: outfit.occasion,
            budgetPreference: personalizedResult.profile.budgetPreference,
          }
        ),
      }))
    );

    res.json({
      success: true,
      occasion,
      supportedOccasions: SUPPORTED_OCCASIONS,
      engineMode: personalizedResult.engineMode,
      count: enrichedOutfits.length,
      outfits: enrichedOutfits,
    });
  } catch (error) {
    console.error('Outfit recommendation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to generate outfit recommendations',
    });
  }
};

export const saveOutfit = async (req, res) => {
  try {
    const {
      title,
      occasion = 'Casual',
      items = [],
      garmentIds = [],
      missingItems = [],
      explanation = '',
      score = 0,
      source = 'rule-engine',
    } = req.body;

    const resolvedGarmentIds =
      garmentIds.length > 0
        ? garmentIds
        : items.map((item) => item.garment?._id || item.garment).filter(Boolean);

    if (resolvedGarmentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one garment is required to save an outfit.',
      });
    }

    const formattedItems = items
      .map((item) => ({
        slot: item.slot || 'item',
        garment: item.garment?._id || item.garment,
      }))
      .filter((item) => item.garment);

    const outfit = await Outfit.create({
      userId: req.userId,
      title: title?.trim() || `${occasion} Outfit`,
      occasion,
      items: formattedItems,
      garmentIds: resolvedGarmentIds,
      missingItems: missingItems.map((m) => ({
        slot: m.slot,
        label: m.label,
        reason: m.reason,
        priority: m.priority || 'recommended',
      })),
      explanation,
      score,
      source,
    });

    const populated = await Outfit.findById(outfit._id)
      .populate('items.garment')
      .populate('garmentIds');

    // Record positive save feedback for personalization
    const garments = await Garment.find({
      _id: { $in: resolvedGarmentIds },
    }).lean();

    await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId: outfit._id,
      garmentIds: resolvedGarmentIds,
      occasion,
      action: 'saved',
      colors: garments.map((g) => g.color),
      styles: garments.map((g) => g.style),
    });

    res.status(201).json({
      success: true,
      message: 'Outfit saved to your collection!',
      outfit: populated,
    });
  } catch (error) {
    console.error('Save outfit error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to save outfit',
    });
  }
};

export const getSavedOutfits = async (req, res) => {
  try {
    const outfits = await Outfit.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .populate('items.garment')
      .populate('garmentIds');

    res.json({
      success: true,
      count: outfits.length,
      outfits,
    });
  } catch (error) {
    console.error('Get saved outfits error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch saved outfits',
    });
  }
};

export const deleteSavedOutfit = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid outfit ID',
      });
    }

    const deleted = await Outfit.findOneAndDelete({
      _id: req.params.id,
      userId: req.userId,
    });

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Saved outfit not found',
      });
    }

    res.json({
      success: true,
      message: 'Saved outfit removed.',
    });
  } catch (error) {
    console.error('Delete saved outfit error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to delete saved outfit',
    });
  }
};

export const submitOutfitFeedback = async (req, res) => {
  try {
    const {
      outfitId = null,
      garmentIds = [],
      occasion = 'Casual',
      action,
      rating = null,
      reason = '',
    } = req.body;

    if (!['accepted', 'rejected', 'saved', 'worn', 'rated'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid feedback action.',
      });
    }

    const garments =
      garmentIds.length > 0
        ? await Garment.find({ _id: { $in: garmentIds } }).lean()
        : [];

    const result = await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId,
      garmentIds,
      occasion,
      action,
      rating,
      reason,
      colors: garments.map((g) => g.color),
      styles: garments.map((g) => g.style),
    });

    res.status(201).json({
      success: true,
      message:
        action === 'rejected'
          ? 'Feedback recorded. Future recommendations will adjust accordingly.'
          : 'Thanks! Your styling preference has been saved.',
      feedback: result.feedback,
    });
  } catch (error) {
    console.error('Submit outfit feedback error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to record feedback',
    });
  }
};

export const checkOutfitStyling = async (req, res) => {
  try {
    const occasion = req.body?.occasion || 'Casual';
    const notes = req.body?.notes || '';
    let garmentIds = [];

    if (req.body?.garmentIds) {
      if (Array.isArray(req.body.garmentIds)) {
        garmentIds = req.body.garmentIds;
      } else if (typeof req.body.garmentIds === 'string') {
        try {
          garmentIds = JSON.parse(req.body.garmentIds);
        } catch {
          garmentIds = req.body.garmentIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
    }

    const validIds = garmentIds.filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );
    const garments =
      validIds.length > 0
        ? await Garment.find({ _id: { $in: validIds } }).lean()
        : [];

    const evaluation = evaluateOutfitStyling({
      garments,
      occasion,
      hasPhoto: Boolean(req.file),
      notes,
    });

    res.json({
      success: true,
      evaluation,
    });
  } catch (error) {
    console.error('Outfit style check error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to analyze outfit styling',
    });
  }
};


import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import Outfit from '../models/Outfit.js';
import WearHistory from '../models/WearHistory.js';
import { buildUserFilter } from '../middleware/userContext.js';
import {
  evaluateFeedbackSignal,
  normalizeFeedbackReasons,
  parseAndValidateRating,
  recordFeedbackAndUpdateProfile,
} from '../services/personalizationService.js';

export const markOutfitWorn = async (req, res) => {
  try {
    const {
      outfitId = null,
      outfitTitle = 'Curated Outfit',
      occasion = 'Casual',
      garmentIds = [],
      wornAt = null,
      notes = '',
      rating = null,
      reasons = undefined,
      reason = '',
    } = req.body;

    const validIds = [
      ...new Set(
        (Array.isArray(garmentIds) ? garmentIds : [])
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
          .map(String)
      ),
    ];

    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one valid garment ID is required to log wear history.',
      });
    }

    const ratingCheck = parseAndValidateRating(rating, { required: false });
    if (!ratingCheck.valid) {
      return res.status(400).json({
        success: false,
        message: ratingCheck.message,
      });
    }

    const reasonsCheck = normalizeFeedbackReasons(reasons);
    if (!reasonsCheck.valid) {
      return res.status(400).json({
        success: false,
        message: reasonsCheck.message,
      });
    }

    const wornDate = wornAt ? new Date(wornAt) : new Date();
    const safeDate = Number.isNaN(wornDate.getTime()) ? new Date() : wornDate;

    // Prevent duplicate wear-history records for repeated submissions on the same calendar day
    const dayStart = new Date(safeDate);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayEnd = new Date(safeDate);
    dayEnd.setUTCHours(23, 59, 59, 999);

    const targetCombinationKey = [...validIds].sort().join('-');
    const sameDayEntries = await WearHistory.find({
      userId: req.userId,
      wornAt: { $gte: dayStart, $lte: dayEnd },
    }).lean();

    const duplicateEntry = sameDayEntries.find(
      (entry) =>
        (entry.garments || []).map(String).sort().join('-') ===
        targetCombinationKey
    );

    if (duplicateEntry) {
      const existingPopulated = await WearHistory.findById(
        duplicateEntry._id
      ).populate('garments');
      return res.status(200).json({
        success: true,
        duplicatePrevented: true,
        message: 'This outfit is already logged in your wear history for today.',
        historyEntry: existingPopulated || duplicateEntry,
      });
    }

    const verifiedGarments = await Garment.find({
      _id: { $in: validIds },
      ...buildUserFilter(req.userId),
    }).lean();

    const verifiedIds =
      verifiedGarments.length > 0
        ? verifiedGarments.map((g) => g._id)
        : validIds;

    await Garment.updateMany(
      { _id: { $in: verifiedIds }, ...buildUserFilter(req.userId) },
      {
        $inc: { wearCount: 1 },
        $set: { lastWornAt: safeDate, userId: req.userId },
      }
    );

    const resolvedOutfitId =
      outfitId && mongoose.Types.ObjectId.isValid(outfitId) ? outfitId : null;
    if (resolvedOutfitId) {
      await Outfit.findOneAndUpdate(
        { _id: resolvedOutfitId, userId: req.userId },
        {
          $inc: { wearCount: 1 },
          $set: { lastWornAt: safeDate },
        }
      );
    }

    const commentText =
      reasonsCheck.reasons.length > 0
        ? reasonsCheck.reasons.join(', ')
        : String(reason || '').trim();
    const { sentiment } = evaluateFeedbackSignal({
      action: 'worn',
      rating: ratingCheck.rating,
      reasons: reasonsCheck.reasons,
      hasVerifiedGarments: verifiedIds.length > 0,
    });

    const historyEntry = await WearHistory.create({
      userId: req.userId,
      outfitId: resolvedOutfitId,
      outfitTitle: outfitTitle.trim() || 'Worn Outfit',
      occasion,
      garments: verifiedIds,
      wornAt: safeDate,
      notes: notes.trim(),
      feedback: {
        rating: ratingCheck.rating,
        sentiment:
          ratingCheck.rating !== null || reasonsCheck.reasons.length > 0
            ? sentiment
            : '',
        reasons: reasonsCheck.reasons,
        comment: commentText,
      },
    });

    await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId: historyEntry.outfitId,
      garmentIds: verifiedIds,
      occasion,
      action: 'worn',
      rating: ratingCheck.rating,
      reasons: reasonsCheck.reasons,
      reason: commentText,
      worn: true,
      colors: verifiedGarments.map((g) => g.color),
      styles: verifiedGarments.map((g) => g.style),
    });

    const populated = await WearHistory.findById(historyEntry._id).populate(
      'garments'
    );

    res.status(201).json({
      success: true,
      duplicatePrevented: false,
      message: 'Outfit logged to wear history!',
      historyEntry: populated || historyEntry,
    });
  } catch (error) {
    console.error('Mark outfit worn error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to log worn outfit',
    });
  }
};

export const getWearHistory = async (req, res) => {
  try {
    const history = await WearHistory.find({ userId: req.userId })
      .sort({ wornAt: -1, createdAt: -1 })
      .limit(50)
      .populate('garments');

    res.json({
      success: true,
      count: history.length,
      history,
    });
  } catch (error) {
    console.error('Get wear history error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch wear history',
    });
  }
};

export const getWardrobeStats = async (req, res) => {
  try {
    const garments = await Garment.find(buildUserFilter(req.userId)).lean();
    const savedOutfitsCount = await Outfit.countDocuments({
      userId: req.userId,
    });
    const historyCount = await WearHistory.countDocuments({
      userId: req.userId,
    });

    const totalItems = garments.length;
    const totalWears = garments.reduce(
      (sum, item) => sum + (item.wearCount ?? 0),
      0
    );
    const neverWornCount = garments.filter(
      (item) => (item.wearCount ?? 0) === 0
    ).length;

    const sortedByWearDesc = [...garments]
      .filter((g) => (g.wearCount ?? 0) > 0)
      .sort((a, b) => (b.wearCount ?? 0) - (a.wearCount ?? 0));

    const leastWorn = [...garments]
      .sort((a, b) => (a.wearCount ?? 0) - (b.wearCount ?? 0))
      .slice(0, 3);

    const categoryBreakdown = garments.reduce((acc, item) => {
      const key = item.category || 'Other';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});

    res.json({
      success: true,
      stats: {
        totalItems,
        totalWears,
        neverWornCount,
        savedOutfitsCount,
        wearEventsCount: historyCount,
        mostWorn: sortedByWearDesc.slice(0, 3),
        leastWorn,
        categoryBreakdown,
      },
    });
  } catch (error) {
    console.error('Get wardrobe stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to compute wardrobe insights',
    });
  }
};


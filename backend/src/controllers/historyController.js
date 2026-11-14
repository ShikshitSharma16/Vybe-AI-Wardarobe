import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import Outfit from '../models/Outfit.js';
import WearHistory from '../models/WearHistory.js';
import { buildUserFilter } from '../middleware/userContext.js';
import { recordFeedbackAndUpdateProfile } from '../services/personalizationService.js';

export const markOutfitWorn = async (req, res) => {
  try {
    const {
      outfitId = null,
      outfitTitle = 'Curated Outfit',
      occasion = 'Casual',
      garmentIds = [],
      wornAt = null,
      notes = '',
    } = req.body;

    const validIds = (Array.isArray(garmentIds) ? garmentIds : []).filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );

    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one valid garment ID is required to log wear history.',
      });
    }

    const wornDate = wornAt ? new Date(wornAt) : new Date();
    const safeDate = Number.isNaN(wornDate.getTime()) ? new Date() : wornDate;

    await Garment.updateMany(
      { _id: { $in: validIds }, ...buildUserFilter(req.userId) },
      {
        $inc: { wearCount: 1 },
        $set: { lastWornAt: safeDate, userId: req.userId },
      }
    );

    if (outfitId && mongoose.Types.ObjectId.isValid(outfitId)) {
      await Outfit.findOneAndUpdate(
        { _id: outfitId, userId: req.userId },
        {
          $inc: { wearCount: 1 },
          $set: { lastWornAt: safeDate },
        }
      );
    }

    const historyEntry = await WearHistory.create({
      userId: req.userId,
      outfitId:
        outfitId && mongoose.Types.ObjectId.isValid(outfitId) ? outfitId : null,
      outfitTitle: outfitTitle.trim() || 'Worn Outfit',
      occasion,
      garments: validIds,
      wornAt: safeDate,
      notes: notes.trim(),
    });

    const garments = await Garment.find({ _id: { $in: validIds } }).lean();
    await recordFeedbackAndUpdateProfile({
      userId: req.userId,
      outfitId: historyEntry.outfitId,
      garmentIds: validIds,
      occasion,
      action: 'worn',
      colors: garments.map((g) => g.color),
      styles: garments.map((g) => g.style),
    });

    const populated = await WearHistory.findById(historyEntry._id).populate(
      'garments'
    );

    res.status(201).json({
      success: true,
      message: 'Outfit logged to wear history!',
      historyEntry: populated,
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


import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import WearHistory from '../models/WearHistory.js';
import { buildUserFilter } from '../middleware/userContext.js';
import {
  generateCataloguePresentationForGarment,
  isFreeCatalogueGeneratorConfigured,
  resolveCategoryFraming,
  scheduleCataloguePresentationForGarment,
} from '../services/garmentCatalogueService.js';
import {
  evaluateGarmentQuality,
  evaluateWardrobeScores,
  normalizeFabricValue,
} from '../services/stylistIntelligenceService.js';
import {
  computeGarmentRoiMetrics,
  computeWardrobeRoiSummary,
} from '../services/budgetIntelligenceService.js';

export const createGarment = async (req, res) => {
  try {
    const {
      name,
      category,
      color,
      imageUrl,
      brand,
      style,
      season,
      fabric,
      subcategory,
      notes,
      purchasePrice,
      purchaseDate,
      condition,
      size,
      retailer,
    } = req.body;

    if (!name?.trim() || !category?.trim() || !color?.trim() || !imageUrl?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Name, category, color, and imageUrl are required.',
      });
    }

    const framingSpec = resolveCategoryFraming(category.trim());
    const freeGeneratorReady = isFreeCatalogueGeneratorConfigured();

    const garment = await Garment.create({
      userId: req.userId,
      name: name.trim(),
      category: category.trim(),
      color: color.trim(),
      brand: brand?.trim() || '',
      style: style?.trim() || 'casual',
      season: season?.trim() || 'all-season',
      fabric: fabric ? normalizeFabricValue(fabric) : '',
      subcategory: subcategory?.trim() || '',
      notes: notes?.trim() || '',
      imageUrl: imageUrl.trim(),
      purchasePrice:
        purchasePrice !== undefined &&
        purchasePrice !== null &&
        Number.isFinite(Number(purchasePrice))
          ? Math.max(0, Number(purchasePrice))
          : null,
      purchaseDate: purchaseDate ? new Date(purchaseDate) : null,
      condition: ['new', 'excellent', 'good', 'fair', 'worn'].includes(
        String(condition || '').trim().toLowerCase()
      )
        ? String(condition).trim().toLowerCase()
        : '',
      size: size?.trim() || '',
      retailer: retailer?.trim() || '',
      catalogueFraming: framingSpec.framing,
      cataloguePresentationStatus: freeGeneratorReady ? 'pending' : 'unavailable',
      catalogueGenerationError: freeGeneratorReady
        ? null
        : 'Zero-cost automatic model-worn generator is not configured; Wearo credits are preserved for manual Try-On. Showing original garment photo.',
    });

    if (freeGeneratorReady) {
      scheduleCataloguePresentationForGarment(garment._id, { userId: req.userId });
    }

    res.status(201).json({
      success: true,
      message: 'Garment saved successfully!',
      garment,
    });
  } catch (error) {
    console.error('Create garment error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to save garment',
    });
  }
};

export const getGarments = async (req, res) => {
  try {
    const { category, search } = req.query;
    const filter = { ...buildUserFilter(req.userId) };

    if (category && category !== 'All') {
      filter.category = new RegExp(`^${String(category).trim()}$`, 'i');
    }

    if (search && String(search).trim()) {
      const term = new RegExp(String(search).trim(), 'i');
      filter.$and = [
        {
          $or: [
            { name: term },
            { category: term },
            { color: term },
            { brand: term },
            { style: term },
          ],
        },
      ];
    }

    const garments = await Garment.find(filter).sort({ createdAt: -1 });
    const allUserGarments =
      category && category !== 'All' || (search && String(search).trim())
        ? await Garment.find(buildUserFilter(req.userId)).lean()
        : garments.map((g) => (typeof g.toObject === 'function' ? g.toObject() : g));

    res.json({
      success: true,
      count: garments.length,
      garments,
      wardrobeScoreSummary: evaluateWardrobeScores(allUserGarments),
      wardrobeRoiSummary: computeWardrobeRoiSummary(allUserGarments),
    });
  } catch (error) {
    console.error('Get garments error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch garments',
    });
  }
};

export const getGarmentById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid garment ID',
      });
    }

    const garment = await Garment.findOne({
      _id: req.params.id,
      ...buildUserFilter(req.userId),
    });

    if (!garment) {
      return res.status(404).json({
        success: false,
        message: 'Garment not found',
      });
    }

    const allUserGarments = await Garment.find(buildUserFilter(req.userId)).lean();
    const garmentObj = typeof garment.toObject === 'function' ? garment.toObject() : garment;

    res.json({
      success: true,
      garment,
      qualityEvaluation: evaluateGarmentQuality(garmentObj, allUserGarments),
      roiMetrics: computeGarmentRoiMetrics(garmentObj, allUserGarments),
    });
  } catch (error) {
    console.error('Get garment by ID error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to fetch garment',
    });
  }
};

export const updateGarment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid garment ID',
      });
    }

    const allowedFields = [
      'name',
      'category',
      'color',
      'brand',
      'style',
      'season',
      'fabric',
      'purchasePrice',
      'purchaseDate',
      'condition',
      'size',
      'retailer',
      'subcategory',
      'notes',
      'imageUrl',
    ];
    const updates = { userId: req.userId };

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        if (field === 'fabric') {
          updates.fabric = normalizeFabricValue(String(req.body.fabric || ''));
        } else {
          updates[field] =
            typeof req.body[field] === 'string'
              ? req.body[field].trim()
              : req.body[field];
        }
      }
    }

    if (updates.category) {
      updates.catalogueFraming = resolveCategoryFraming(updates.category).framing;
    }

    const garment = await Garment.findOneAndUpdate(
      { _id: req.params.id, ...buildUserFilter(req.userId) },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!garment) {
      return res.status(404).json({
        success: false,
        message: 'Garment not found',
      });
    }

    res.json({
      success: true,
      message: 'Garment updated successfully!',
      garment,
    });
  } catch (error) {
    console.error('Update garment error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to update garment',
    });
  }
};

export const markGarmentWorn = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid garment ID',
      });
    }

    const garment = await Garment.findOneAndUpdate(
      { _id: req.params.id, ...buildUserFilter(req.userId) },
      {
        $inc: { wearCount: 1 },
        $set: { lastWornAt: new Date(), userId: req.userId },
      },
      { new: true, runValidators: true }
    );

    if (!garment) {
      return res.status(404).json({
        success: false,
        message: 'Garment not found',
      });
    }

    await WearHistory.create({
      userId: req.userId,
      outfitTitle: garment.name,
      occasion: 'Single Item',
      garments: [garment._id],
      wornAt: new Date(),
    });

    res.json({
      success: true,
      message: 'Garment marked as worn',
      garment,
    });
  } catch (error) {
    console.error('Mark as worn error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to mark garment as worn',
    });
  }
};

export const deleteGarment = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid garment ID',
      });
    }

    const deletedGarment = await Garment.findOneAndDelete({
      _id: req.params.id,
      ...buildUserFilter(req.userId),
    });

    if (!deletedGarment) {
      return res.status(404).json({
        success: false,
        message: 'Garment not found',
      });
    }

    res.json({
      success: true,
      message: 'Garment deleted successfully!',
    });
  } catch (error) {
    console.error('Delete garment error:', error);
    res.status(400).json({
      success: false,
      message: 'Unable to delete garment',
    });
  }
};

export const retryGarmentCataloguePresentation = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid garment ID',
      });
    }

    const result = await generateCataloguePresentationForGarment(req.params.id, {
      userId: req.userId,
      forceRetry: true,
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Garment not found',
      });
    }

    const garment = await Garment.findOne({
      _id: req.params.id,
      ...buildUserFilter(req.userId),
    });

    res.json({
      success: true,
      result,
      garment,
    });
  } catch (error) {
    console.error('Retry garment catalogue presentation error:', error);
    res.status(500).json({
      success: false,
      message: 'Unable to update garment catalogue presentation',
    });
  }
};


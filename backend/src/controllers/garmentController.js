import mongoose from 'mongoose';
import Garment from '../models/Garment.js';
import WearHistory from '../models/WearHistory.js';
import { buildUserFilter } from '../middleware/userContext.js';

export const createGarment = async (req, res) => {
  try {
    const { name, category, color, imageUrl, brand, style, season, notes } =
      req.body;

    if (!name?.trim() || !category?.trim() || !color?.trim() || !imageUrl?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Name, category, color, and imageUrl are required.',
      });
    }

    const garment = await Garment.create({
      userId: req.userId,
      name: name.trim(),
      category: category.trim(),
      color: color.trim(),
      brand: brand?.trim() || '',
      style: style?.trim() || 'casual',
      season: season?.trim() || 'all-season',
      notes: notes?.trim() || '',
      imageUrl: imageUrl.trim(),
    });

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

    res.json({
      success: true,
      count: garments.length,
      garments,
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

    res.json({
      success: true,
      garment,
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
      'notes',
      'imageUrl',
    ];
    const updates = { userId: req.userId };

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updates[field] =
          typeof req.body[field] === 'string'
            ? req.body[field].trim()
            : req.body[field];
      }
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


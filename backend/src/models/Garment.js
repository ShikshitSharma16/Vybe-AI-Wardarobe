import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';

const garmentSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      default: DEFAULT_USER_ID,
      index: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    category: {
      type: String,
      required: true,
      trim: true,
    },

    color: {
      type: String,
      required: true,
      trim: true,
    },

    brand: {
      type: String,
      default: '',
      trim: true,
    },

    style: {
      type: String,
      default: 'casual',
      trim: true,
    },

    season: {
      type: String,
      default: 'all-season',
      trim: true,
    },

    fabric: {
      type: String,
      default: '',
      trim: true,
    },

    subcategory: {
      type: String,
      default: '',
      trim: true,
    },

    notes: {
      type: String,
      default: '',
      trim: true,
    },

    imageUrl: {
      type: String,
      required: true,
    },

    catalogueImageUrl: {
      type: String,
      default: null,
    },

    cataloguePreviousImageUrl: {
      type: String,
      default: null,
    },

    cataloguePresentationStatus: {
      type: String,
      enum: ['not_generated', 'pending', 'ready', 'failed', 'unavailable'],
      default: 'not_generated',
    },

    catalogueFraming: {
      type: String,
      enum: [
        'upper_body',
        'lower_body',
        'waist_to_knee',
        'three_quarter',
        'footwear',
        'full_or_detail',
      ],
      default: null,
    },

    catalogueGeneratedAt: {
      type: Date,
      default: null,
    },

    catalogueGenerationError: {
      type: String,
      default: null,
      trim: true,
    },

    catalogueProvider: {
      type: String,
      default: null,
      trim: true,
    },

    wearCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    lastWornAt: {
      type: Date,
      default: null,
    },

    // Optional purchase & evaluation metadata (backward-compatible)
    purchasePrice: {
      type: Number,
      default: null,
      min: 0,
    },

    purchaseDate: {
      type: Date,
      default: null,
    },

    condition: {
      type: String,
      enum: ['new', 'excellent', 'good', 'fair', 'worn', ''],
      default: '',
      trim: true,
    },

    size: {
      type: String,
      default: '',
      trim: true,
      maxlength: 24,
    },

    retailer: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
    },

    source: {
      type: String,
      enum: ['manual', 'gmail', 'retailer_export', 'retailer_api', 'android_notification', 'sms'],
      default: 'manual',
    },

    purchaseRecordId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseRecord',
      default: null,
    },

    sourceOrderId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },

    sourceSku: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
  },
  {
    timestamps: true,
  }
);

const Garment = mongoose.model('Garment', garmentSchema);

export default Garment;

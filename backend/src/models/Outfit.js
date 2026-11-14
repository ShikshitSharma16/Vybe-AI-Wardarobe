import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';

const outfitItemSchema = new mongoose.Schema(
  {
    slot: {
      type: String,
      required: true,
      trim: true,
    },
    garment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Garment',
      required: true,
    },
  },
  { _id: false }
);

const missingItemSchema = new mongoose.Schema(
  {
    slot: { type: String, required: true },
    label: { type: String, required: true },
    reason: { type: String, required: true },
    priority: { type: String, default: 'recommended' },
  },
  { _id: false }
);

const outfitSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      default: DEFAULT_USER_ID,
      index: true,
    },

    title: {
      type: String,
      required: true,
      trim: true,
    },

    occasion: {
      type: String,
      default: 'Casual',
      trim: true,
    },

    items: {
      type: [outfitItemSchema],
      default: [],
    },

    garmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Garment',
      },
    ],

    missingItems: {
      type: [missingItemSchema],
      default: [],
    },

    explanation: {
      type: String,
      default: '',
      trim: true,
    },

    score: {
      type: Number,
      default: 0,
    },

    source: {
      type: String,
      enum: ['rule-engine', 'personalized-engine', 'assistant', 'manual'],
      default: 'rule-engine',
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
  },
  {
    timestamps: true,
  }
);

const Outfit = mongoose.model('Outfit', outfitSchema);

export default Outfit;


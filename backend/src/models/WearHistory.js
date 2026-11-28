import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';

const wearHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      default: DEFAULT_USER_ID,
      index: true,
    },

    outfitId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Outfit',
      default: null,
    },

    outfitTitle: {
      type: String,
      default: 'Worn Outfit',
      trim: true,
    },

    occasion: {
      type: String,
      default: 'Casual',
      trim: true,
    },

    garments: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Garment',
      },
    ],

    wornAt: {
      type: Date,
      default: Date.now,
    },

    notes: {
      type: String,
      default: '',
      trim: true,
    },

    feedback: {
      rating: { type: Number, min: 1, max: 5, default: null },
      sentiment: { type: String, default: '' },
      reasons: { type: [String], default: [] },
      comment: { type: String, default: '' },
    },
  },
  {
    timestamps: true,
  }
);

const WearHistory = mongoose.model('WearHistory', wearHistorySchema);

export default WearHistory;


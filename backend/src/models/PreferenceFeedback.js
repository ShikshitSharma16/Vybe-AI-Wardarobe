import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';

const preferenceFeedbackSchema = new mongoose.Schema(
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

    garmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Garment',
      },
    ],

    occasion: {
      type: String,
      default: 'Casual',
      trim: true,
    },

    action: {
      type: String,
      enum: ['accepted', 'rejected', 'saved', 'worn', 'rated'],
      required: true,
    },

    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: null,
    },

    reason: {
      type: String,
      default: '',
      trim: true,
    },

    reasons: {
      type: [String],
      default: [],
    },

    worn: {
      type: Boolean,
      default: false,
    },

    contextColors: {
      type: [String],
      default: [],
    },

    contextStyles: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

preferenceFeedbackSchema.index({ userId: 1, createdAt: -1 });

const PreferenceFeedback = mongoose.model(
  'PreferenceFeedback',
  preferenceFeedbackSchema
);

export default PreferenceFeedback;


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

    notes: {
      type: String,
      default: '',
      trim: true,
    },

    imageUrl: {
      type: String,
      required: true,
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

const Garment = mongoose.model('Garment', garmentSchema);

export default Garment;

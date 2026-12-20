import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';
import { LANGUAGE_PREFERENCE_VALUES } from '../services/languageService.js';

const userProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      default: DEFAULT_USER_ID,
    },

    name: {
      type: String,
      default: 'VYBE Stylist Demo',
      trim: true,
    },

    stylePreferences: {
      type: [String],
      default: ['Smart Casual', 'Minimal'],
    },

    favoriteColors: {
      type: [String],
      default: ['Olive', 'White', 'Navy'],
    },

    dislikedColors: {
      type: [String],
      default: [],
    },

    favoriteCategories: {
      type: [String],
      default: [],
    },

    preferredOccasions: {
      type: [String],
      default: ['Casual', 'Office'],
    },

    preferredSeason: {
      type: String,
      enum: ['All-Season', 'Summer', 'Winter', 'Monsoon'],
      default: 'All-Season',
    },

    preferredLanguage: {
      type: String,
      enum: LANGUAGE_PREFERENCE_VALUES,
      default: 'auto',
    },

    defaultLocation: {
      type: String,
      default: '',
      trim: true,
    },

    budgetPreference: {
      type: String,
      enum: ['under-2000', '2000-5000', '5000-plus', 'flexible'],
      default: '2000-5000',
    },

    overallBudgetInr: {
      type: Number,
      min: 0,
      default: null,
    },

    categoryBudgetsInr: {
      type: Map,
      of: Number,
      default: {},
    },

    personalizationEnabled: {
      type: Boolean,
      default: true,
    },

    fragrancePreferences: {
      preferredNotes: { type: [String], default: [] },
      avoidNotes: { type: [String], default: [] },
      ownedFragrances: { type: [String], default: [] },
    },

    // Learned counters updated incrementally from accepted/rejected outfit feedback.
    learnedSignals: {
      acceptedColors: { type: Map, of: Number, default: {} },
      rejectedColors: { type: Map, of: Number, default: {} },
      acceptedStyles: { type: Map, of: Number, default: {} },
      rejectedStyles: { type: Map, of: Number, default: {} },
      acceptedOccasions: { type: Map, of: Number, default: {} },
    },
  },
  {
    timestamps: true,
  }
);

const UserProfile = mongoose.model('UserProfile', userProfileSchema);

export default UserProfile;


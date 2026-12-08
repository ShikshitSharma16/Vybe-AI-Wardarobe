import mongoose from 'mongoose';
import { DEFAULT_USER_ID } from '../middleware/userContext.js';

export const MAX_CONVERSATION_MESSAGES = 30;

const conversationMessageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    occasion: {
      type: String,
      default: null,
    },
    season: {
      type: String,
      default: null,
    },
    combinationKey: {
      type: String,
      default: null,
    },
    garmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Garment',
      },
    ],
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const stylingConversationSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
      default: DEFAULT_USER_ID,
    },
    title: {
      type: String,
      default: 'Styling Session',
      trim: true,
    },
    status: {
      type: String,
      enum: ['active', 'archived'],
      default: 'active',
    },
    messages: {
      type: [conversationMessageSchema],
      default: [],
    },
    currentOccasion: {
      type: String,
      default: 'Casual',
    },
    currentSeason: {
      type: String,
      default: null,
    },
    constraints: {
      preferredColors: { type: [String], default: [] },
      avoidColors: { type: [String], default: [] },
      requiredCategories: { type: [String], default: [] },
      requiredGarmentIds: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Garment',
        },
      ],
      excludedGarmentIds: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Garment',
        },
      ],
      excludedCombinationKeys: { type: [String], default: [] },
      formalityShift: {
        type: String,
        enum: ['up', 'down', null],
        default: null,
      },
    },
    latestRecommendation: {
      combinationKey: { type: String, default: null },
      title: { type: String, default: '' },
      occasion: { type: String, default: '' },
      score: { type: Number, default: null },
      garmentIds: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Garment',
        },
      ],
      missingItems: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
    lastWeatherContext: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  {
    timestamps: true,
  }
);

stylingConversationSchema.index({ userId: 1, updatedAt: -1 });

const StylingConversation = mongoose.model(
  'StylingConversation',
  stylingConversationSchema
);

export default StylingConversation;


import mongoose from 'mongoose';

export const TRYON_JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes automatic expiration

const supportedLayerSchema = new mongoose.Schema(
  {
    garmentId: { type: String, required: true },
    slot: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    tryOnCategory: {
      type: String,
      enum: ['tops', 'bottoms', 'one-pieces'],
      required: true,
    },
    imageUrl: { type: String, required: true },
  },
  { _id: false }
);

const unsupportedLayerSchema = new mongoose.Schema(
  {
    garmentId: { type: String, required: true },
    slot: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    reason: { type: String, required: true },
  },
  { _id: false }
);

const tryOnJobSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    modelType: {
      type: String,
      enum: ['builtin', 'personal'],
      required: true,
    },
    builtinModelId: {
      type: String,
      default: null,
    },
    outfitId: {
      type: String,
      default: null,
    },
    outfitTitle: {
      type: String,
      default: 'Curated Look',
    },
    occasion: {
      type: String,
      default: 'Casual',
    },
    selectedGarmentIds: {
      type: [String],
      default: [],
    },
    supportedItems: {
      type: [supportedLayerSchema],
      default: [],
    },
    unsupportedItems: {
      type: [unsupportedLayerSchema],
      default: [],
    },
    consent: {
      photoConsentGranted: { type: Boolean, default: false },
      fitDisclaimerAccepted: { type: Boolean, default: false },
      consentedAt: { type: Date, default: null },
    },
    personImageMime: {
      type: String,
      default: null,
    },
    personImageBase64: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'queued',
      index: true,
    },
    provider: {
      type: String,
      default: 'wearo',
    },
    providerPredictionIds: {
      type: [String],
      default: [],
    },
    creditsRemaining: {
      type: Number,
      default: null,
    },
    progress: {
      currentStep: { type: Number, default: 0 },
      totalSteps: { type: Number, default: 0 },
      activeLayer: { type: String, default: null },
    },
    resultImageMime: {
      type: String,
      default: null,
    },
    resultImageBase64: {
      type: String,
      default: null,
    },
    errorCode: {
      type: String,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + TRYON_JOB_TTL_MS),
    },
  },
  { timestamps: true }
);

// Automatic MongoDB TTL purge for temporary personal photographs and generated previews
tryOnJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const TryOnJob = mongoose.model('TryOnJob', tryOnJobSchema);

export default TryOnJob;

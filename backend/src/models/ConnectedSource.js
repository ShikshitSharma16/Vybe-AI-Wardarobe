import mongoose from 'mongoose';

export const SOURCE_TYPES = [
  'gmail',
  'retailer_api',
  'android_notification',
  'sms',
];

export const SOURCE_CONNECTION_STATUSES = [
  'connected',
  'disconnected',
  'error',
  'unavailable',
];

const encryptedTokenSchema = new mongoose.Schema(
  {
    iv: { type: String, required: true },
    authTag: { type: String, required: true },
    ciphertext: { type: String, required: true },
  },
  { _id: false }
);

const syncSummarySchema = new mongoose.Schema(
  {
    importedCount: { type: Number, default: 0 },
    updatedCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
    needsReviewCount: { type: Number, default: 0 },
    errorMessage: { type: String, default: null },
  },
  { _id: false }
);

const connectedSourceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    sourceType: {
      type: String,
      enum: SOURCE_TYPES,
      required: true,
    },
    status: {
      type: String,
      enum: SOURCE_CONNECTION_STATUSES,
      default: 'disconnected',
    },
    accountEmail: { type: String, trim: true, default: null, maxlength: 160 },
    encryptedRefreshToken: {
      type: encryptedTokenSchema,
      default: null,
      select: false,
    },
    scopes: { type: [String], default: [] },
    connectedAt: { type: Date, default: null },
    lastSyncedAt: { type: Date, default: null },
    initial12MonthImportCompleted: { type: Boolean, default: false },
    historyCursor: { type: String, default: null },
    lastSyncSummary: { type: syncSummarySchema, default: () => ({}) },
  },
  { timestamps: true }
);

connectedSourceSchema.index({ userId: 1, sourceType: 1 }, { unique: true });

export const ConnectedSource = mongoose.model('ConnectedSource', connectedSourceSchema);
export default ConnectedSource;

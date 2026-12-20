import mongoose from 'mongoose';

export const PURCHASE_STATUSES = [
  'Pending verification',
  'Confirmed',
  'Delivered',
  'Cancelled',
  'Partially refunded',
  'Refunded',
  'Needs review',
];

export const PURCHASE_SOURCES = [
  'gmail',
  'retailer_export',
  'retailer_api',
  'android_notification',
  'sms',
  'manual',
];

export const WARDROBE_IMPORT_STATUSES = [
  'not_imported',
  'auto_created',
  'pending_review',
  'confirmed',
  'rejected',
];

export const EXTRACTION_CONFIDENCES = ['high', 'medium', 'low'];
export const VERIFICATION_STATUSES = ['verified', 'partial', 'needs_review', 'manual'];

const purchaseLineItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    category: { type: String, trim: true, default: 'Other', maxlength: 60 },
    subcategory: { type: String, trim: true, default: '', maxlength: 60 },
    color: { type: String, trim: true, default: '', maxlength: 40 },
    quantity: { type: Number, default: 1, min: 1 },
    unitPrice: { type: Number, default: null, min: 0 },
    lineTotal: { type: Number, default: null, min: 0 },
    status: {
      type: String,
      enum: PURCHASE_STATUSES,
      default: 'Confirmed',
    },
    refundedAmount: { type: Number, default: 0, min: 0 },
    sku: { type: String, trim: true, default: '', maxlength: 80 },
    brand: { type: String, trim: true, default: '', maxlength: 80 },
    size: { type: String, trim: true, default: '', maxlength: 24 },
    fabric: { type: String, trim: true, default: '', maxlength: 60 },
    imageUrl: { type: String, trim: true, default: '', maxlength: 500 },
    linkedGarmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Garment',
      default: null,
    },
    wardrobeImportStatus: {
      type: String,
      enum: WARDROBE_IMPORT_STATUSES,
      default: 'not_imported',
    },
  },
  { _id: false }
);

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: PURCHASE_STATUSES, required: true },
    updatedAt: { type: Date, default: Date.now },
    sourceMessageId: { type: String, default: null },
    note: { type: String, trim: true, default: '', maxlength: 240 },
  },
  { _id: false }
);

const purchaseRecordSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    source: {
      type: String,
      enum: PURCHASE_SOURCES,
      required: true,
      default: 'manual',
    },
    sourceLabel: { type: String, trim: true, default: 'Manual entry', maxlength: 80 },
    sourceMessageId: { type: String, trim: true, default: null },
    sourceThreadId: { type: String, trim: true, default: null },
    dedupKey: { type: String, trim: true, default: null },
    retailer: { type: String, required: true, trim: true, maxlength: 100 },
    orderId: { type: String, trim: true, default: null, maxlength: 120 },
    orderDate: { type: Date, required: true, default: Date.now },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: 'INR',
      maxlength: 8,
    },
    items: { type: [purchaseLineItemSchema], default: [] },
    subtotalAmount: { type: Number, default: null, min: 0 },
    shippingAmount: { type: Number, default: 0, min: 0 },
    taxAmount: { type: Number, default: 0, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    netAmount: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: PURCHASE_STATUSES,
      required: true,
      default: 'Confirmed',
    },
    extractionConfidence: {
      type: String,
      enum: EXTRACTION_CONFIDENCES,
      default: 'high',
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'verified',
    },
    needsReviewReason: { type: String, trim: true, default: null, maxlength: 240 },
    notes: { type: String, trim: true, default: null, maxlength: 300 },
    statusHistory: { type: [statusHistoryEntrySchema], default: [] },
  },
  { timestamps: true }
);

purchaseRecordSchema.index({ userId: 1, orderDate: -1 });
purchaseRecordSchema.index({ userId: 1, status: 1 });
purchaseRecordSchema.index(
  { userId: 1, dedupKey: 1 },
  { unique: true, partialFilterExpression: { dedupKey: { $type: 'string' } } }
);

export const PurchaseRecord = mongoose.model('PurchaseRecord', purchaseRecordSchema);
export default PurchaseRecord;

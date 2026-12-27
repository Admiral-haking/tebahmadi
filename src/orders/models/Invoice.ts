import mongoose, { InferSchemaType, Schema } from 'mongoose';
import { INVOICE_PROGRESS_STATES } from '@/orders/constants/progress';

const COLLECTION = 'invoices';
export const DEFAULT_INVOICE_PAYMENT_METHOD = 'zibal';

const lineSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, required: true },
    giftRule: {type:String,immutable:true},
    customGift: { type: Boolean, default: false },
    productSlug: { type: String, required: true, trim: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    sku: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    variantSummary: { type: String, trim: true },
    priceModel: { type: String, enum: ['fixed', 'per_unit'], required: true },
    unitOfMeasure: {
      type: String,
      enum: ['unit', 'pair', 'kg', 'g', 'lb', 'oz', 'l', 'ml'],
    },
    receivedQty: { type: Number, min: 0 },
    qty: { type: Number, min: 0 },
    requestedQty: { type: Number, min: 0 },
    requestedUnit: { type: String, trim: true },
    unitPriceBase: { type: Number, required: true, min: 0 },
    variantOfferAmount: { type: Number, min: 0 },
    unitPriceEffective: { type: Number, required: true, min: 0 },
    unitCostSnapshot: { type: Number, min: 0 },
    costSnapshotEstimated: { type: Boolean, default: false },
    lineTotal: { type: Number, required: true, min: 0 },
    weightGrams: { type: Number, min: 0 },
    attributesSnapshot: { type: Schema.Types.Mixed },
    mediaId: { type: Schema.Types.ObjectId },
  },
  { _id: false }
);

const shippingBreakdownSchema = new Schema(
  {
    basePrice: { type: Number, required: true },
    steps: { type: Number, required: true },
    stepPrice: { type: Number, required: true },
  },
  { _id: false }
);

const progressHistorySchema = new Schema(
  {
    state: { type: String, enum: INVOICE_PROGRESS_STATES, required: true },
    changedAt: { type: Date, required: true },
    trackingNumber: { type: String, trim: true },
  },
  { _id: false }
);

const progressSchema = new Schema(
  {
    current: { type: String, enum: INVOICE_PROGRESS_STATES },
    inProgressAt: { type: Date },
    packagedPostedAt: { type: Date },
    orderFinishedAt: { type: Date },
    history: { type: [progressHistorySchema], default: undefined },
    packagedPostedTrackingNumber: { type: String, trim: true },
  },
  { _id: false }
);

const tapinShipmentSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    orderId: { type: Number, required: true },
    barcode: { type: String, trim: true },
    status: { type: Number, required: true },
    statusChangedAt: { type: Date },
    totalPrice: { type: Number, min: 0 },
    sendPrice: { type: Number, min: 0 },
    registeredAt: { type: Date, required: true },
    syncedAt: { type: Date },
    provinceCode: { type: Number },
    cityCode: { type: Number },
    boxId: { type: Number },
    packetType: { type: Number },
    packageWeight: { type: Number },
    orderType: { type: Number },
    contentType: { type: Number },
    hasInsurance: { type: Boolean },
    shopId: { type: String, trim: true },
    description: { type: String, maxlength: 250 },
    recipientFingerprint: { type: String, select: false },
    payType: { type: Number },
    employeeCode: { type: Number },
    prePaidPrice: { type: Number },
    packagingPrice: { type: Number },
    presenterCode: { type: Number },
    kioskId: { type: Number },
    duration: { type: Number },
    parcelTurning: { type: Boolean },
    itemWeights: {
      type: [
        new Schema(
          {
            variantId: { type: Schema.Types.ObjectId, required: true },
            weightGrams: { type: Number, required: true, min: 0 },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    statusHistory: {
      type: [
        new Schema(
          {
            status: { type: Number, required: true },
            barcode: { type: String, trim: true },
            changedAt: { type: Date, required: true },
            source: { type: String, enum: ['register', 'sync', 'manual'], required: true },
            correlationId: String,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    exceptionEventStatus: { type: Number },
    syncFailureCount: { type: Number, min: 0, default: 0 },
    syncLastError: { type: String, trim: true },
    syncLastErrorAt: { type: Date },
    syncHistory: {
      type: [new Schema({ at: { type: Date, required: true }, outcome: { type: String,
        enum: ['changed', 'unchanged', 'ignored', 'conflict', 'failed'], required: true },
        status: Number, error: { type: String, maxlength: 300 } }, { _id: false })],
      default: undefined,
    },
    actionLock: { type: new Schema({ owner: String, startedAt: Date, target: Number, state: String }, { _id: false }) },
  },
  { _id: false },
);

const tapinRegistrationAttemptSchema = new Schema(
  {
    manualId: { type: String, required: true, trim: true },
    state: { type: String, enum: ['registering', 'unknown'], required: true },
    startedAt: { type: Date, required: true },
    lastCheckedAt: { type: Date },
    lastError: { type: String, trim: true, maxlength: 300 },
    // Contains only the validated admin form values; no Tapin token or OTP.
    input: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

const invoiceSchema = new Schema(
  {
    fulfillment: {
      confirmedAt: Date, confirmedBy: String,
      packingAt: Date, packingBy: String,
      packedAt: Date, packedBy: String,
    },
    shipmentSms: { type: [new Schema({
      id: { type: String, required: true }, trackingCode: { type: String, required: true },
      state: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'unknown'], required: true },
      createdAt: Date, completedAt: Date, owner: String, leaseUntil: Date, error: String,
    }, { _id: false })], default: undefined },
    telegramEvents: { type: [new Schema({ id: String, kind: String, at: Date, amount: Number, reason: String, correlationId: String }, { _id: false })], default: undefined },
    operationalIncidents: { type: Schema.Types.Mixed },
    recipientHistory: { type: [new Schema({
      id: String, at: Date, actor: String, before: Schema.Types.Mixed, after: Schema.Types.Mixed,
    }, { _id: false })], default: undefined },
    operationHistory: { type: [new Schema({
      id: String, at: Date, actor: String, kind: String, reason: String, correlationId: String,
      before: Schema.Types.Mixed, after: Schema.Types.Mixed,
    }, { _id: false })], default: undefined },
    customerMessages: { type: [new Schema({
      id: String, at: Date, actor: String, text: String,
    }, { _id: false })], default: undefined },
    statusTransitionLock: { type: new Schema({ owner:String, startedAt:Date, target:String },{_id:false}) },
    number: { type: String, required: true, trim: true },
    campaignSnapshot:{type:Schema.Types.Mixed,immutable:true},
    refundPolicySnapshot: { type: new Schema({
      version: { type: Number, required: true, min: 0 },
      method: { type: String, enum: ['manual', 'paid_value', 'received_value'], required: true },
      shippingRefund: { type: String, enum: ['manual', 'full_order_only', 'never'] },
      giftReturn: { type: String, enum: ['manual', 'require_received', 'require_received_before_any_refund'] },
      couponRestore: { type: String, enum: ['legacy', 'full_refund', 'retain'] },
    }, { _id: false }), immutable: true },
    zibalRefundLock: { type: String },
    zibalRefundRevision: { type: Number, default: 0 },
    refundReservedAmount: { type: Number, min: 0, default: 0 },
    refundStockManagedSeparately: { type: Boolean },
    couponRestoredAt: { type: Date },
    checkoutAttemptKey: { type: String, trim: true, maxlength: 128 },
    accountCartRevision: { type: Number, min: 0, immutable: true },
    accountCartCleanup: { type: String, enum: ['pending', 'cleared', 'changed'] },
    attribution: {
      campaign: { type: String, trim: true, maxlength: 160 },
      source: { type: String, trim: true, maxlength: 120 },
      medium: { type: String, trim: true, maxlength: 120 },
    },
    status: {
      type: String,
      enum: ['draft', 'pending', 'paid', 'canceled', 'refunded'],
      default: 'pending',
    },
    userId: { type: Schema.Types.ObjectId, required: true },
    lines: { type: [lineSchema], required: true },
    appliedOfferCode: { type: String, uppercase: true, trim: true },
    appliedOfferType: { type: String, enum: ['percentage', 'absolute', 'transport'] },
    appliedOfferDiscount: { type: Number, min: 0 },
    transportId: { type: Schema.Types.ObjectId, required: true },
    transportName: { type: String, required: true, trim: true },
    shippingPrice: { type: Number, required: true, min: 0 },
    shippingBreakdown: shippingBreakdownSchema,
    shippingPaymentMethod: {
      type: String,
      enum: ['online', 'on_delivery'],
      default: 'online',
    },
    shippingDeferred: { type: Number, min: 0, default: 0 },
    addressSnapshot: {
      fname: { type: String, required: true, trim: true },
      lname: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      state: { type: String, trim: true },
      city: { type: String, trim: true },
      address: { type: String, trim: true },
      postalCode: { type: String, trim: true },
    },
    subtotal: { type: Number, required: true, min: 0 },
    discountTotal: { type: Number, required: true, min: 0 },
    shippingTotal: { type: Number, required: true, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    paymentMethod: {
      type: String,
      trim: true,
      default: DEFAULT_INVOICE_PAYMENT_METHOD,
    },
    paymentMethodData: { type: Schema.Types.Mixed },
    paidAt: { type: Date, index: true },
    refundedAt: { type: Date, index: true },
    pricingContext: {
      productTypeVersions: Schema.Types.Mixed,
      transportRowLabel: { type: String, trim: true },
      offerSnapshot: Schema.Types.Mixed,
    },
    torobClid: { type: String, trim: true },
    tapinShipment: tapinShipmentSchema,
    tapinRegistrationLock: {
      token: { type: String, trim: true },
      claimedAt: { type: Date },
    },
    tapinRegistrationAttempt: tapinRegistrationAttemptSchema,
    progress: progressSchema,
  },
  { timestamps: true }
);

invoiceSchema.index({ number: 1 }, { unique: true });
invoiceSchema.index(
  { userId: 1, checkoutAttemptKey: 1 },
  {
    unique: true,
    name: 'userId_1_checkoutAttemptKey_1',
    partialFilterExpression: {
      userId: { $type: 'objectId' },
      checkoutAttemptKey: { $type: 'string' },
    },
  },
);
invoiceSchema.index({ userId: 1, createdAt: -1 });
invoiceSchema.index({ accountCartCleanup: 1, status: 1, createdAt: 1 }, { name: 'paid_account_cart_cleanup' });
invoiceSchema.index({ torobClid: 1, createdAt: 1 });
invoiceSchema.index(
  { 'tapinShipment.orderId': 1 },
  {
    unique: true,
    name: 'tapinShipment_orderId_unique',
    partialFilterExpression: { 'tapinShipment.orderId': { $type: 'number' } },
  },
);

export type InvoiceDocument = InferSchemaType<typeof invoiceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const InvoiceModel =
  (mongoose.models.Invoice as mongoose.Model<InvoiceDocument>) ||
  mongoose.model<InvoiceDocument>('Invoice', invoiceSchema, COLLECTION);

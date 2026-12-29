import { z } from 'zod';
import { definition, scenario } from '@/campaigns/definition';
import { campaignBriefSchema } from '@/campaigns/brief';
import { INVOICE_PROGRESS_STATES } from '@/orders/constants/progress';
import {
  tapinManualInvoiceRequestSchema,
  tapinShipmentEditRequestSchema,
} from '@/services/tapin/validation';

const objectId = z.string().regex(/^[0-9a-f]{24}$/i);
const campaignSlug = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const boundedQuery = z.string().trim().min(2).max(100);

const campaignCheckoutConfig = z.strictObject({
  refund: z.enum(['retain', 'full', 'proportional']),
  stacking: z.enum(['exclusive', 'stack']).optional(),
  dailyBudget: z.int().positive().optional(),
  budget: z.int().positive(),
  catalog: z.boolean().optional(),
  guestPricing: z.boolean().optional(),
  guestRewards: z.boolean().optional(),
  giftFreightCap: z.int().nonnegative().optional(),
  priority: z.int(),
  minutes: z.int().min(1).max(525600),
  coupons: z.enum(['exclude', 'after']),
  limit: z.int().positive().nullable(),
});

const productPayloadKeys = new Set([
  'productTypeId', 'title', 'slug', 'description', 'brand', 'seoTitle', 'seoDescription',
  'attributeValues', 'variants', 'categories', 'showInCart', 'status',
]);
const productPayload = z.record(z.string(), z.unknown()).superRefine((payload, context) => {
  for (const key of Object.keys(payload)) {
    if (!productPayloadKeys.has(key)) context.addIssue({ code: 'custom', message: 'فیلد محصول مجاز نیست.', path: [key] });
  }
});
const newProductPayload = productPayload.superRefine((payload, context) => {
  if (payload.status !== undefined && payload.status !== 'draft') {
    context.addIssue({ code: 'custom', message: 'محصول دستیار ابتدا باید پیش‌نویس باشد.', path: ['status'] });
  }
});

const tapinRegisterInput = tapinManualInvoiceRequestSchema.omit({ invoiceId: true, assistantExpectedAddressHash: true }).strict();
const tapinEditInput = tapinShipmentEditRequestSchema.omit({
  invoiceId: true,
  recipient: true,
  assistantExpectedAddressHash: true,
}).strict();

export const assistantOperationSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('campaign.save'),
    expected: z.int().nonnegative(),
    data: definition,
  }),
  z.strictObject({
    type: z.literal('campaign.saveBrief'),
    expected: z.int().nonnegative(),
    brief: campaignBriefSchema,
  }),
  z.strictObject({
    type: z.literal('campaign.enable'),
    slug: campaignSlug,
    version: z.int().positive(),
    config: campaignCheckoutConfig,
  }),
  z.strictObject({
    type: z.literal('campaign.stop'),
    slug: campaignSlug,
    version: z.int().positive(),
  }),
  z.strictObject({
    type: z.literal('product.create'),
    payload: newProductPayload,
  }),
  z.strictObject({
    type: z.literal('product.update'),
    productId: objectId,
    expectedUpdatedAt: z.iso.datetime(),
    payload: productPayload,
  }),
  z.strictObject({
    type: z.literal('order.progress'),
    invoiceId: objectId,
    progress: z.enum(INVOICE_PROGRESS_STATES),
    trackingCode: z.string().trim().min(1).max(120).optional(),
  }).refine((operation) => operation.progress === 'packaged-posted' || !operation.trackingCode, {
    message: 'کد رهگیری فقط برای مرحلهٔ تحویل به پست پذیرفته می‌شود.',
    path: ['trackingCode'],
  }),
  z.strictObject({
    type: z.literal('tapin.register'),
    invoiceId: objectId,
    expectedAddressHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    input: tapinRegisterInput,
  }),
  z.strictObject({
    type: z.literal('tapin.edit'),
    invoiceId: objectId,
    expectedAddressHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
    input: tapinEditInput,
  }),
  z.strictObject({
    type: z.literal('tapin.status'),
    invoiceId: objectId,
    status: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(80)]),
  }),
]);

export type AssistantOperation = z.infer<typeof assistantOperationSchema>;

const safeOrderIdentifier = z.string().trim().min(5).max(64).refine((value) => {
  if (/^INV-[A-Z0-9-]+$/i.test(value)) return true;
  if (objectId.safeParse(value).success) return true;
  if (/^\d{5,9}$/.test(value)) return true;
  return /^\d{12,24}$/.test(value);
}, 'فقط شماره فاکتور، شناسهٔ سفارش تاپین یا بارکد رهگیری را وارد کنید.');

export const assistantMcpActionSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('campaigns.list'), slug: campaignSlug.optional() }),
  z.strictObject({ action: z.literal('campaigns.get'), slug: campaignSlug, version: z.int().positive().optional() }),
  z.strictObject({
    action: z.literal('campaigns.preview'),
    brief: campaignBriefSchema,
    version: z.int().nonnegative(),
    amount: z.int().nonnegative(),
    quantity: z.int().nonnegative(),
    budget: z.int().nonnegative(),
    shipping: z.int().nonnegative(),
    at: z.iso.datetime(),
  }),
  z.strictObject({ action: z.literal('campaigns.simulate'), definition, input: scenario }),
  z.strictObject({ action: z.literal('products.search'), query: boundedQuery }),
  z.strictObject({ action: z.literal('orders.search'), query: safeOrderIdentifier }),
  z.strictObject({ action: z.literal('tapin.refresh'), invoiceId: objectId }),
  z.strictObject({ action: z.literal('tapin.label'), invoiceId: objectId }),
  z.strictObject({
    action: z.literal('plans.create'),
    summaryFa: z.string().trim().min(4).max(500),
    operation: assistantOperationSchema,
  }),
  z.strictObject({ action: z.literal('plans.status'), planId: z.string().uuid() }),
]);

export type AssistantMcpAction = z.infer<typeof assistantMcpActionSchema>;

export const assistantPlanDocumentSchema = z.strictObject({
  ownerId: z.string().min(1),
  source: z.enum(['panel', 'codex']),
  tokenId: z.string().optional(),
  summaryFa: z.string().trim().min(4).max(500),
  warningsFa: z.array(z.string().trim().min(1).max(240)).max(12).default([]),
  operation: assistantOperationSchema,
});

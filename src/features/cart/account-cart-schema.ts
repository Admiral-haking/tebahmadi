import { z } from 'zod';
import type { AccountCartOperation } from './account-cart';

const id = z.string().regex(/^[a-f\d]{24}$/i);
const unit = z.enum(['unit', 'pair', 'kg', 'g', 'lb', 'oz', 'l', 'ml']);
const quantity = z.number().finite().min(0).max(1_000_000);
const constraint = z.number().finite().positive().max(1_000_000).optional();
const attribution = z.object({ campaign: z.string().max(120).optional(),
  source: z.string().max(120).optional(), medium: z.string().max(120).optional() });
const selection = z.object({
  context: z.string().max(3000).regex(/^[a-zA-Z0-9_-]{1,80}:[1-9]\d*(?:,[a-zA-Z0-9_-]{1,80}:[1-9]\d*){0,31}$/),
  ids: z.array(z.string().regex(/^(?:[a-z][a-z0-9_-]{0,47}|[a-zA-Z0-9_-]{1,80}~[a-z][a-z0-9_-]{0,47})$/)).min(1).max(2048)
    .refine(ids => new Set(ids).size === ids.length),
});
const line = z.object({
  productId: id, variantId: id, productSlug: z.string().max(200), title: z.string().max(300), sku: z.string().min(1).max(120),
  priceModel: z.enum(['fixed', 'per_unit']), unitOfMeasure: unit.optional(),
  qty: quantity.optional(), requestedQty: quantity.optional(), requestedUnit: unit.optional(),
  unitPriceBase: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER),
  variantOfferAmount: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  mediaThumbId: z.string().max(120).optional(), attributesSummary: z.string().max(1000).optional(),
  weightGramsPerUnit: constraint, minimumOrderQuantity: constraint, maximumOrderQuantity: constraint,
});
const cart = z.object({ lines: z.array(line).max(100), savedLines: z.array(line).max(100),
  offerCode: z.string().max(40).nullable().optional(), transportId: id.nullable().optional(),
  attribution: attribution.optional() }).transform(value => ({ ...value, shippingPaymentMethod: 'online' as const }));
const variant = { variantId: id };
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ADD_LINE'), payload: line }),
  z.object({ type: z.literal('UPDATE_QTY'), ...variant, qty: quantity.int() }),
  z.object({ type: z.literal('UPDATE_REQUESTED_QTY'), ...variant, requestedQty: quantity }),
  z.object({ type: z.literal('REMOVE_LINE'), ...variant }),
  z.object({ type: z.literal('REMOVE_UNAVAILABLE_LINES'), variantIds: z.array(id).max(100) }),
  z.object({ type: z.literal('SAVE_FOR_LATER'), ...variant }),
  z.object({ type: z.literal('MOVE_TO_CART'), ...variant }),
  z.object({ type: z.literal('REMOVE_SAVED_LINE'), ...variant }),
  z.object({ type: z.literal('SYNC_LINE_CONSTRAINTS'), ...variant,
    minimumOrderQuantity: constraint, maximumOrderQuantity: constraint }),
  z.object({ type: z.literal('CLEAR') }),
  z.object({ type: z.literal('SET_OFFER_CODE'), code: z.string().max(40).nullable() }),
  z.object({ type: z.literal('SET_TRANSPORT_ID'), transportId: id.nullable() }),
  z.object({ type: z.literal('SET_ATTRIBUTION'), attribution: attribution.optional() }),
  z.object({ type: z.literal('SET_CAMPAIGN_SELECTION'), selection: selection.optional() }),
  z.object({ type: z.literal('MERGE_GUEST'), guestId: z.string().uuid(), cart }),
]);
export const accountCartOperationSchema = z.object({ id: z.string().uuid(),
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1), action,
}).transform((value): AccountCartOperation => ({ ...value, action: value.action.type === 'SET_ATTRIBUTION'
  ? { ...value.action, attribution: value.action.attribution } : value.action }));

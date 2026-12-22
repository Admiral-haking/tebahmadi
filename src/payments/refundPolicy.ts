import type { ClientSession, Db } from 'mongodb';
import { MongoServerError } from 'mongodb';
import { z } from 'zod';
import { shippingRefundMode } from './refundShipping';
import { giftReturnMode } from './refundGift';

const method = z.enum(['manual', 'paid_value', 'received_value']);
const couponRestoreMode = z.enum(['legacy', 'full_refund', 'retain']);
const snapshotSchema = z.object({
  version: z.number().int().nonnegative(), method, shippingRefund: shippingRefundMode.optional(),
  giftReturn: giftReturnMode.optional(),
  couponRestore: couponRestoreMode.optional(),
});
const inputSchema = z.strictObject({
  version: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
  method,
  legacyPreview: z.boolean(),
  shippingRefund: shippingRefundMode.optional(),
  giftReturn: giftReturnMode.optional(),
  couponRestore: couponRestoreMode.optional(),
});
export type RefundPolicySnapshot = z.infer<typeof snapshotSchema>;
export type RefundPolicy = z.infer<typeof inputSchema>;
type Stored = RefundPolicy & { _id: string; updatedAt: Date; updatedBy: string };
const key = 'weighted_refund_policy';

export async function readRefundPolicy(db: Db, session?: ClientSession): Promise<RefundPolicy> {
  const row = await db.collection<Stored>('store_financial_settings').findOne({ _id: key }, { session });
  if (!row) return { version: 0, method: 'manual', legacyPreview: false };
  return inputSchema.parse({ version: row.version, method: row.method, legacyPreview: row.legacyPreview,
    ...(row.shippingRefund ? { shippingRefund: row.shippingRefund } : {}),
    ...(row.giftReturn ? { giftReturn: row.giftReturn } : {}),
    ...(row.couponRestore ? { couponRestore: row.couponRestore } : {}) });
}

export function policyForInvoice(snapshot: unknown, current?: RefundPolicy): RefundPolicySnapshot {
  if (snapshot !== undefined && snapshot !== null) {
    const parsed = snapshotSchema.safeParse(snapshot);
    return parsed.success ? parsed.data : { version: 0, method: 'manual' };
  }
  return current?.legacyPreview ? { version: current.version, method: current.method } : { version: 0, method: 'manual' };
}

export async function refundPolicySnapshot(db: Db, session?: ClientSession): Promise<RefundPolicySnapshot> {
  const policy = await readRefundPolicy(db, session);
  return { version: policy.version, method: policy.method,
    ...(policy.shippingRefund && policy.shippingRefund !== 'manual' ? { shippingRefund: policy.shippingRefund } : {}),
    ...(policy.giftReturn && policy.giftReturn !== 'manual' ? { giftReturn: policy.giftReturn } : {}),
    ...(policy.couponRestore && policy.couponRestore !== 'legacy' ? { couponRestore: policy.couponRestore } : {}) };
}

// Legacy invoices keep manual handling. An invalid stored policy requires review.
export function shippingModeForInvoice(snapshot: unknown) {
  if (snapshot == null) return undefined;
  const parsed = snapshotSchema.safeParse(snapshot);
  if (!parsed.success) throw Error('REFUND_REVIEW');
  return parsed.data.shippingRefund;
}

export function giftModeForInvoice(snapshot: unknown) {
  if (snapshot == null) return undefined;
  const parsed = snapshotSchema.safeParse(snapshot);
  if (!parsed.success) throw Error('REFUND_REVIEW');
  return parsed.data.giftReturn;
}

export function couponModeForInvoice(snapshot: unknown) {
  if (snapshot == null) return 'legacy' as const;
  const parsed = snapshotSchema.safeParse(snapshot);
  if (!parsed.success) throw Error('REFUND_REVIEW');
  return parsed.data.couponRestore ?? 'legacy';
}

export async function saveRefundPolicy(db: Db, input: unknown, actor: string): Promise<RefundPolicy> {
  const value = inputSchema.parse(input);
  const collection = db.collection<Stored>('store_financial_settings');
  const next = { ...value, shippingRefund: value.shippingRefund ?? 'manual' as const,
    giftReturn: value.giftReturn ?? 'manual' as const,
    couponRestore: value.couponRestore ?? 'legacy' as const,
    version: value.version + 1, updatedAt: new Date(), updatedBy: actor };
  if (value.version === 0) {
    try { await collection.insertOne({ _id: key, ...next }); }
    catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) throw Error('POLICY_CONFLICT');
      throw error;
    }
  } else {
    const result = await collection.updateOne({ _id: key, version: value.version }, { $set: next });
    if (result.matchedCount !== 1) throw Error('POLICY_CONFLICT');
  }
  return { version: next.version, method: next.method, legacyPreview: next.legacyPreview,
    ...(next.shippingRefund ? { shippingRefund: next.shippingRefund } : {}),
    ...(next.giftReturn ? { giftReturn: next.giftReturn } : {}),
    ...(next.couponRestore ? { couponRestore: next.couponRestore } : {}) };
}

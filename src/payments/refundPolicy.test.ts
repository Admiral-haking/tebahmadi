import { describe, expect, it } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { couponModeForInvoice, giftModeForInvoice, policyForInvoice, readRefundPolicy, refundPolicySnapshot, saveRefundPolicy, shippingModeForInvoice } from './refundPolicy';

describe('refund suggestion policy', () => {
  it('requires an explicit policy and preserves historical decisions', () => {
    const current = { version: 3, method: 'paid_value' as const, legacyPreview: true };
    expect(policyForInvoice({ version: 1, method: 'manual' }, current)).toEqual({ version: 1, method: 'manual' });
    expect(policyForInvoice(undefined, current)).toEqual({ version: 3, method: 'paid_value' });
    expect(policyForInvoice(undefined, { ...current, legacyPreview: false }).method).toBe('manual');
    expect(policyForInvoice(undefined, undefined).method).toBe('manual');
  });
  it('keeps legacy restrictions manual and rejects malformed stored policies', () => {
    expect(shippingModeForInvoice({ version: 1, method: 'manual' })).toBeUndefined();
    expect(giftModeForInvoice(null)).toBeUndefined();
    expect(couponModeForInvoice(null)).toBe('legacy');
    expect(() => couponModeForInvoice({ version: 1, method: 'manual', couponRestore: 'invalid' })).toThrow('REFUND_REVIEW');
    expect(() => shippingModeForInvoice({ version: 1, method: 'manual', shippingRefund: 'invalid' })).toThrow('REFUND_REVIEW');
    expect(() => giftModeForInvoice({ version: 1, method: 'manual', giftReturn: 'invalid' })).toThrow('REFUND_REVIEW');
  });
  it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('saves versioned policies without overwriting concurrent edits', async () => {
    const client = await MongoClient.connect('mongodb://127.0.0.1:27862/policy_' + new ObjectId() + '?replicaSet=campaignDev');
    try {
      const db = client.db();
      expect(await readRefundPolicy(db)).toMatchObject({ version: 0, method: 'manual', legacyPreview: false });
      const value = { version: 0, method: 'paid_value', legacyPreview: false };
      const results = await Promise.allSettled([saveRefundPolicy(db, value, 'a'), saveRefundPolicy(db, value, 'b')]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(await readRefundPolicy(db)).toMatchObject({ version: 1, method: 'paid_value' });
      await expect(saveRefundPolicy(db, value, 'a')).rejects.toThrow('POLICY_CONFLICT');
      await saveRefundPolicy(db, { version: 1, method: 'paid_value', legacyPreview: false,
        shippingRefund: 'full_order_only', giftReturn: 'require_received', couponRestore: 'full_refund' }, 'a');
      expect(await refundPolicySnapshot(db)).toEqual({ version: 2, method: 'paid_value',
        shippingRefund: 'full_order_only', giftReturn: 'require_received', couponRestore: 'full_refund' });
    } finally { await client.close(); }
  });
});

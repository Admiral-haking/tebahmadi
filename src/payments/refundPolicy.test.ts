import { describe, expect, it } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { policyForInvoice, readRefundPolicy, saveRefundPolicy } from './refundPolicy';

describe('refund suggestion policy', () => {
  it('requires an explicit policy and preserves historical decisions', () => {
    const current = { version: 3, method: 'paid_value' as const, legacyPreview: true };
    expect(policyForInvoice({ version: 1, method: 'manual' }, current)).toEqual({ version: 1, method: 'manual' });
    expect(policyForInvoice(undefined, current)).toEqual({ version: 3, method: 'paid_value' });
    expect(policyForInvoice(undefined, { ...current, legacyPreview: false }).method).toBe('manual');
    expect(policyForInvoice(undefined, undefined).method).toBe('manual');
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
    } finally { await client.close(); }
  });
});

import { MongoClient, ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { checkoutQuote, type CartFacts } from './checkout';
import { poolSchema } from './ledger';
import { blank } from './templates';

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('guest price reservation', () => {
  it('quotes measured public prices and reserves the same quote for the actual order account', async () => {
    const client = await MongoClient.connect('mongodb://127.0.0.1:27862/guest_' + new ObjectId() + '?replicaSet=campaignDev');
    try {
      const db = client.db(), account = String(new ObjectId()), order = String(new ObjectId());
      const pool = poolSchema.parse({
        _id: 'guest_1', version: 1, enabled: true, remaining: 1000, held: 0, consumed: 0, stock: {}, timeoutMs: 60000,
        checkout: { catalog: true, guestPricing: true, limit: null, priority: 1, coupons: 'after',
          refund: 'retain', actor: 'test', updated: new Date() },
        data: { ...blank, slug: 'guest', title: 'test', headline: 'test',
          start: '2000-01-01T00:00:00Z', end: '2099-01-01T00:00:00Z',
          prices: [{ id: 'p', name: 'test', sku: 'a', price: 800 }] },
      });
      await db.collection<ReturnType<typeof poolSchema.parse>>('campaign_pools').insertOne(pool);
      const cart: CartFacts = { guest: true, account: 'guest', subtotal: 250, coupon: 0, shipping: 0,
        weight: 250, hasCoupon: false, selected: [], lines: [{ sku: 'a', variantId: 'v',
          priceModel: 'per_unit', requestedQty: 250, requestedUnit: 'g', unitOfMeasure: 'kg',
          unitPriceEffective: 1000, lineTotal: 250 }] };
      const preview = await checkoutQuote(db, cart);
      expect(preview?.summary).toMatchObject({ payable: 200, productSavings: 50 });
      const reserved = await client.withSession(s => s.withTransaction(() =>
        checkoutQuote(db, { ...cart, account }, s, order)));
      expect(reserved?.summary.token).toBe(preview?.summary.token);
      expect(await db.collection('campaign_ledger').findOne({ order })).toMatchObject({ account, status: 'reserved' });
      expect(await db.collection('campaign_pools').findOne({ _id: 'guest_1' as never }))
        .toMatchObject({ remaining: 950, held: 50 });
      await expect(checkoutQuote(db, { ...cart, selected: ['gift'] })).rejects.toThrow('CAMPAIGN_CHANGED');
      await db.collection('campaign_pools').updateOne({ _id: 'guest_1' as never }, { $set: { 'checkout.guestPricing': false } });
      expect(await checkoutQuote(db, cart)).toBeNull();
    } finally { await client.close(); }
  });
});

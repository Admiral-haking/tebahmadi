import { MongoClient, ObjectId } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { checkoutQuote, type CartFacts } from './checkout';
import { poolSchema } from './ledger';
import { blank } from './templates';
import { publicDisplayPrices, reducedPrice } from './catalog';

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('guest price reservation', () => {
  it('matches checkout when higher-priority offers cannot apply or share a slug', async () => {
    const client = await MongoClient.connect('mongodb://127.0.0.1:27862/guest_' + new ObjectId() + '?replicaSet=campaignDev');
    try {
      const db = client.db(), now = new Date();
      const make = (id: string, slug: string, price: number, remaining: number, priority: number,
        stacking: 'exclusive' | 'stack') => poolSchema.parse({
        _id: id, version: 1, enabled: true, remaining, held: 0, consumed: 0, stock: {}, timeoutMs: 60000,
        checkout: { catalog: true, guestPricing: true, limit: null, priority, stacking,
          coupons: 'after', actor: 'test', updated: now },
        data: { ...blank, slug, title: 'test', headline: 'test', start: '2000-01-01T00:00:00Z',
          end: '2099-01-01T00:00:00Z', prices: [{ id: 'p', name: 'test', sku: 'a', price }] },
      });
      const rows = [
        make('a', 'first', 30, 10, 3, 'exclusive'),
        make('b', 'second', 40, 20, 2, 'stack'),
        make('c', 'second', 20, 20, 1, 'stack'),
      ];
      await db.collection<ReturnType<typeof poolSchema.parse>>('campaign_pools').insertMany(rows);
      const cart: CartFacts = { guest: true, account: 'guest', subtotal: 50, coupon: 0, shipping: 0,
        weight: 1, hasCoupon: false, selected: [], lines: [{ sku: 'a', variantId: 'v',
          priceModel: 'fixed', qty: 1, unitPriceEffective: 50, lineTotal: 50 }] };
      const advertised = reducedPrice(50, publicDisplayPrices(rows, now).get('a'));
      expect(advertised).toBe(40);
      expect((await checkoutQuote(db, cart))?.summary.payable).toBe(advertised);
    } finally { await client.close(); }
  });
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
  it('rejects a public price when the remaining budget cannot fund the cart quantity', async () => {
    const client = await MongoClient.connect('mongodb://127.0.0.1:27862/guest_' + new ObjectId() + '?replicaSet=campaignDev');
    try {
      const db = client.db(), now = new Date();
      const pool = poolSchema.parse({
        _id: 'guest_budget_1', version: 1, enabled: true, remaining: 200, held: 0, consumed: 0,
        stock: {}, timeoutMs: 60000,
        checkout: { catalog: true, guestPricing: true, limit: null, priority: 1, coupons: 'after',
          actor: 'test', updated: now },
        data: { ...blank, slug: 'guest-budget', title: 'test', headline: 'test',
          start: '2000-01-01T00:00:00Z', end: '2099-01-01T00:00:00Z',
          prices: [{ id: 'p', name: 'test', sku: 'a', price: 800 }] },
      });
      await db.collection<ReturnType<typeof poolSchema.parse>>('campaign_pools').insertOne(pool);
      const cart: CartFacts = { guest: true, account: 'guest', subtotal: 2_000, coupon: 0, shipping: 0,
        weight: 1, hasCoupon: false, selected: [], lines: [{ sku: 'a', variantId: 'v',
          priceModel: 'fixed', qty: 2, unitPriceEffective: 1_000, lineTotal: 2_000 }] };
      expect(reducedPrice(1_000, publicDisplayPrices([pool], now).get('a'))).toBe(800);
      await expect(checkoutQuote(db, cart)).rejects.toThrow('CAMPAIGN_PRICE_UNAVAILABLE');
    } finally { await client.close(); }
  });
});

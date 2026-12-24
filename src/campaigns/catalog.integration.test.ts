import { ObjectId } from 'mongodb';
import { it, expect, vi } from 'vitest';

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('reads public prices from the real catalog projection', async () => {
  vi.stubEnv('MONGO_URI', `mongodb://127.0.0.1:27862/catalog_${new ObjectId()}?replicaSet=campaignDev`);
  vi.stubEnv('CAMPAIGN_CHECKOUT', '1');
  const mongoose = (await import('mongoose')).default;
  try {
    const { connectMongoose } = await import('@/lib/mongoose');
    await connectMongoose();
    const pools = mongoose.connection.db!.collection('campaign_pools');
    const data = { start: '2000-01-01T00:00:00Z', end: '2099-01-01T00:00:00Z',
      groups: [], freight: null, prices: [{ sku: 'public', price: 30 }] };
    await pools.insertMany([
      { enabled: true, remaining: 100, checkout: { catalog: true, guestPricing: true, limit: null, priority: 1 }, data },
      { enabled: true, remaining: 100, checkout: { catalog: true, guestPricing: false, limit: 1, priority: 2 },
        data: { ...data, groups: [{ rules: [{ id: 'private' }] }], prices: [{ sku: 'private', price: 10 }] } },
    ]);
    await pools.insertOne({ _id: 'daily' as never, enabled: true, remaining: 100,
      checkout: { catalog: true, guestPricing: true, limit: null, priority: 3, dailyBudget: 25 },
      data: { ...data, prices: [{ sku: 'daily', price: 20 }] } });
    await mongoose.connection.db!.collection('campaign_ledger').insertMany([
      { pool: 'daily', status: 'reserved', created: new Date(), quote: { cost: 15 }, restored: 5 },
      { pool: 'daily', status: 'released', created: new Date(), quote: { cost: 50 } },
      { pool: 'daily', status: 'redeemed', created: new Date('2000-01-01'), quote: { cost: 50 } },
    ]);
    const { publicCatalogPrices, catalogPrices } = await import('./catalog');
    expect(await publicCatalogPrices()).toEqual(new Map([
      ['daily', [{ price: 20, remaining: 15 }]], ['public', [{ price: 30, remaining: 100 }]],
    ]));
    expect((await catalogPrices()).has('private')).toBe(false);
  } finally {
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  }
});

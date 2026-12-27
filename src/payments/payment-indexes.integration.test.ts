import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ensureCheckoutIdempotencyIndexes } from './payment-indexes';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('checkout payment indexes', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it('allows only one active payment under concurrent requests and permits a retry after failure', async () => {
    const uri = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname = '/payment_index_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', uri.toString());
    await mongoose.connect(uri.toString());
    await ensureCheckoutIdempotencyIndexes();
    const payments = mongoose.connection.db!.collection('payment_transactions');
    const invoiceId = new mongoose.Types.ObjectId();
    const results = await Promise.allSettled(Array.from({ length: 5 }, (_, i) =>
      payments.insertOne({ invoiceId, gateway: 'zibal', requestKey: 'key-' + i,
        activePaymentGuard: true, status: 'initiated' })));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') expect(result.reason.code).toBe(11000);
    }
    await payments.updateOne({ invoiceId }, { $set: { status: 'failed' } });
    await expect(payments.insertOne({ invoiceId, gateway: 'zibal', requestKey: 'retry',
      activePaymentGuard: true, status: 'initiated' })).resolves.toBeDefined();
    await expect(payments.insertOne({ invoiceId, gateway: 'zibal', requestKey: 'retry',
      activePaymentGuard: false, status: 'failed' })).rejects.toMatchObject({ code: 11000 });
  });
});

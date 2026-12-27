import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { recordFulfillment } from './fulfillment';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('fulfillment concurrency', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it('rejects packing during cancellation and records concurrent starts only once', async () => {
    const uri = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname = '/fulfillment_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', uri.toString());
    await mongoose.connect(uri.toString());
    const invoices = mongoose.connection.db!.collection('invoices');
    const id = new mongoose.Types.ObjectId();
    await invoices.insertOne({ _id: id, number: 'INV-TEST', status: 'paid',
      updatedAt: new Date(), statusTransitionLock: { owner: 'cancel', startedAt: new Date(), target: 'canceled' } });
    expect(await recordFulfillment(String(id), 'packing', 'telegram:1')).toBe(false);
    await invoices.updateOne({ _id: id }, { $unset: { statusTransitionLock: '' } });
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) =>
      recordFulfillment(String(id), 'packing', 'telegram:' + i)));
    expect(results.filter(Boolean)).toHaveLength(1);
    const invoice = await invoices.findOne({ _id: id });
    expect(invoice?.telegramEvents).toHaveLength(1);
    await invoices.updateOne({ _id: id }, { $set: { status: 'canceled' } });
    expect(await recordFulfillment(String(id), 'confirmed', 'telegram:1')).toBe(false);
  });
});

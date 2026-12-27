import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { recordPaymentAmountReview } from './payment-review';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('payment review events', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it('records a single event for repeated callbacks', async () => {
    const url = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    url.pathname = '/payment_review_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', url.toString());
    await mongoose.connect(url.toString());
    const id = new mongoose.Types.ObjectId();
    const invoices = mongoose.connection.db!.collection('invoices');
    await invoices.insertOne({ _id: id });
    await Promise.all(Array.from({ length: 5 }, () => recordPaymentAmountReview(String(id), 'tx1', 'zibal_amount_mismatch')));
    const invoice = await invoices.findOne({ _id: id });
    expect(invoice?.telegramEvents).toHaveLength(1);
    expect(invoice?.paymentMethodData.review.state).toBe('open');
  });
});

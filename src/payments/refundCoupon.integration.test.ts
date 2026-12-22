import { it, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { ObjectId } from 'mongodb';
import { requestZibalRefund, reconcileZibalRefund } from './zibalRefundService';

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('restores a coupon once only after a verified full refund when configured', async () => {
  const uri = 'mongodb://127.0.0.1:27862/coupon_policy_' + new ObjectId() + '?replicaSet=campaignDev';
  await mongoose.connect(uri);
  try {
    const db = mongoose.connection.db!, client = mongoose.connection.getClient();
    const invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId(), offer = new ObjectId();
    await db.collection('offers').insertOne({ _id: offer, code: 'TEST', timesRedeemed: 1 });
    await db.collection('offer_redemptions').insertOne({ offerId: offer, userId: user, count: 1 });
    await db.collection('invoices').insertOne({ _id: invoice, number: 'coupon-full', userId: user, status: 'paid', grandTotal: 100,
      shippingTotal: 0, appliedOfferCode: 'TEST', lines: [{ lineTotal: 100 }],
      refundPolicySnapshot: { version: 1, method: 'manual', couponRestore: 'full_refund' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: user, status: 'paid',
      gateway: 'zibal', amount: 100, authority: '12345' });
    const inquiries: Array<{ refundId: string; trackId: string; amountRial: number; description: string; status: number }> = [];
    const gateway = {
      refundPayment: vi.fn(async (input: { trackId: string; amountRial?: number; description?: string }) => {
        const refundId = String(inquiries.length + 1);
        inquiries.push({ refundId, trackId: input.trackId, amountRial: input.amountRial!, description: input.description!, status: 2 });
        return { accepted: true as const, reversed: false, refundIds: [refundId], raw: {} };
      }),
      inquireRefunds: vi.fn(async () => inquiries),
    };
    const base = { invoiceId: String(invoice), actor: String(actor) };
    const partial = await requestZibalRefund(client, { ...base, operation: 'partial', amount: 40, parts: [{ line: 0, amount: 40 }] }, gateway);
    await reconcileZibalRefund(client, partial.id, gateway);
    expect(await db.collection('offers').findOne({ _id: offer })).toMatchObject({ timesRedeemed: 1 });
    const final = await requestZibalRefund(client, { ...base, operation: 'final', amount: 60 }, gateway);
    expect(await db.collection('offers').findOne({ _id: offer })).toMatchObject({ timesRedeemed: 1 });
    await reconcileZibalRefund(client, final.id, gateway);
    await reconcileZibalRefund(client, final.id, gateway);
    const { restoreInvoiceCouponOnce } = await import('@/orders/services/invoiceService');
    await client.withSession(session => session.withTransaction(() => restoreInvoiceCouponOnce(invoice, session)));
    expect(await db.collection('offers').findOne({ _id: offer })).toMatchObject({ timesRedeemed: 0 });
    expect(await db.collection('offer_redemptions').findOne({ offerId: offer, userId: user })).toMatchObject({ count: 0 });
    const retained = new ObjectId(), secondOffer = new ObjectId();
    await db.collection('offers').insertOne({ _id: secondOffer, code: 'KEEP', timesRedeemed: 1 });
    await db.collection('offer_redemptions').insertOne({ offerId: secondOffer, userId: user, count: 1 });
    await db.collection('invoices').insertOne({ _id: retained, number: 'coupon-retained', userId: user, status: 'paid', grandTotal: 100,
      shippingTotal: 0, appliedOfferCode: 'KEEP', lines: [{ lineTotal: 100 }],
      refundPolicySnapshot: { version: 2, method: 'manual', couponRestore: 'retain' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: retained, userId: user, status: 'paid',
      gateway: 'zibal', amount: 100, authority: '67890' });
    const keep = await requestZibalRefund(client, { ...base, invoiceId: String(retained), operation: 'keep', amount: 100 }, gateway);
    await reconcileZibalRefund(client, keep.id, gateway);
    expect(await db.collection('offers').findOne({ _id: secondOffer })).toMatchObject({ timesRedeemed: 1 });
    expect(await db.collection('offer_redemptions').findOne({ offerId: secondOffer, userId: user })).toMatchObject({ count: 1 });
  } finally { await mongoose.disconnect(); }
}, 20000);

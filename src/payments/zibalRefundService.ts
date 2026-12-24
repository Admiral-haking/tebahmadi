import type { TelegramInvoiceRow } from "@/telegram/journal-types";
import { createHash } from 'node:crypto';
import { ObjectId, type Db, type MongoClient } from 'mongodb';
import { z } from 'zod';
import { createZibalClient, type IZibalClient, type ZibalRefundInquiry } from './zibalAdapter';
import { loadZibalRefundCredentials } from './zibalRefundConfig';
import { allocateRefund, type RefundPart } from '@/campaigns/refundAllocation';
import { assertReceivedRefund, paidMerchandiseLineAmounts } from '@/campaigns/weighted-refund';
import { hasCompleteWarehouseReceipt, recordRefund } from '@/campaigns/reconcile';
import { couponModeForInvoice, giftModeForInvoice, policyForInvoice, shippingModeForInvoice } from './refundPolicy';
import { assertShippingRefund } from './refundShipping';
import { assertGiftReturn } from './refundGift';

export type RefundRequestInput = {
  invoiceId: string; operation: string; amount: number; actor: string;
  pool?: string; parts?: RefundPart[]; returnAll?: boolean;
};
type RequestData = RefundRequestInput & {
  trackId: string; phase: 'sending' | 'accepted' | 'review' | 'completed' | 'failed'; refundIds?: string[];
};
type RefundRow = {
  _id: ObjectId; invoiceId: ObjectId; paymentTransactionId: ObjectId; gateway: string;
  operation: string; amount: number; status: 'requested' | 'completed' | 'recorded' | 'failed';
  requestedAt: Date; requestedBy: ObjectId; completedAt?: Date; gatewayRefId?: string;
  meta: { zibal: RequestData };
};
type Gateway = Pick<IZibalClient, 'refundPayment' | 'inquireRefunds'>;
const marker = (id: ObjectId) => `teb-refund-${id.toHexString()}`;
const requestId = (invoice: string, operation: string) => new ObjectId(
  createHash('sha256').update(invoice + ':' + operation).digest().subarray(0, 12),
);
const refundPricingSchema = z.object({
  lines: z.array(z.object({
    lineTotal: z.number(), giftRule: z.string().optional(),
    variantId: z.union([z.instanceof(ObjectId), z.string()]).optional(), sku: z.string().optional(),
  })),
  grandTotal: z.number(), shippingTotal: z.number().optional(),
  campaignSnapshot: z.object({
    pool: z.string(),
    items: z.array(z.object({ original: z.number(), saving: z.number(),
      variant: z.string().optional(), sku: z.string().optional() })).optional(),
  }).optional(),
});
function paidLines(invoice: unknown) {
  const parsed = refundPricingSchema.safeParse(invoice);
  if (!parsed.success) throw Error('REFUND_REVIEW');
  return paidMerchandiseLineAmounts({ ...parsed.data, shippingTotal: parsed.data.shippingTotal ?? 0 })
    .map(lineTotal => ({ lineTotal }));
}
function sameRequest(a: RefundRequestInput, b: RefundRequestInput) {
  return a.invoiceId === b.invoiceId && a.operation === b.operation && a.amount === b.amount &&
    a.pool === b.pool && Boolean(a.returnAll) === Boolean(b.returnAll) && JSON.stringify(a.parts) === JSON.stringify(b.parts);
}
async function gatewayFor(db: Db, reconcile = false): Promise<Gateway> {
  const credentials = await loadZibalRefundCredentials(db, reconcile);
  const merchant = process.env.ZIBAL_MERCHANT?.trim() || process.env.ZIBAL_MERCHANT_ID?.trim();
  if (!merchant) throw new Error('zibal_merchant_missing');
  return createZibalClient({ merchant, ...credentials });
}
function matchingRefunds(rows: ZibalRefundInquiry[], id: ObjectId, data: RequestData): ZibalRefundInquiry[] | null {
  const matches = rows.filter(row => row.trackId === data.trackId && row.description === marker(id));
  if (!matches.length || new Set(matches.map(row => row.refundId)).size !== matches.length ||
      (data.refundIds?.length && (matches.length !== data.refundIds.length || matches.some(row => !data.refundIds!.includes(row.refundId)))) ||
      matches.reduce((sum, row) => sum + row.amountRial, 0) !== data.amount * 10) return null;
  return matches;
}
export function confirmedRefund(rows: ZibalRefundInquiry[], id: ObjectId, data: RequestData): string[] | null {
  const matches = matchingRefunds(rows, id, data);
  return matches?.every(row => row.status === 2) ? matches.map(row => row.refundId) : null;
}

// Partial refunds must be attributed to original invoice lines or shipping.
async function regularRefundHistory(db: Db, invoiceId: ObjectId, session?: import('mongodb').ClientSession) {
  const rows = await db.collection<RefundRow>('refunds').find({
    invoiceId, status: { $in: ['requested', 'completed', 'recorded'] },
  }, { session, projection: { amount: 1, 'meta.zibal.parts': 1 } }).limit(501).toArray();
  if (rows.length > 500) throw new Error('REFUND_REVIEW');
  const allocated: Record<string, number> = {};
  let total = 0, attributed = 0;
  for (const row of rows) {
    total += row.amount;
    for (const part of row.meta?.zibal?.parts ?? []) {
      allocated[part.line] = (allocated[part.line] ?? 0) + part.amount;
      attributed += part.amount;
    }
  }
  return { total, allocated, attributed };
}

export async function previewZibalRefund(db: Db, invoiceId: string, pool?: string) {
  if (!ObjectId.isValid(invoiceId)) throw new Error('INVALID_REFUND');
  const invoice = await db.collection('invoices').findOne({
    _id: new ObjectId(invoiceId), status: 'paid',
    ...(pool ? { 'campaignSnapshot.pool': pool } : { campaignSnapshot: { $exists: false } }),
  }, { projection: { lines: 1, shippingTotal: 1, grandTotal: 1, userId: 1, refundPolicySnapshot: 1, campaignSnapshot: 1 } });
  if (!invoice) throw new Error('REFUND_UNAVAILABLE');
  let history;
  if (pool) {
    const entry = await db.collection<{ pool: string; order: string; status: string; account: string;
      allocated?: Record<string, number>; refunded?: number }>('campaign_ledger')
      .findOne({ pool, order: invoiceId, status: 'redeemed', account: String(invoice.userId) });
    if (!entry) throw new Error('CAMPAIGN_REVIEW');
    const allocated = entry.allocated ?? {};
    history = { total: entry.refunded ?? 0, allocated,
      attributed: Object.values(allocated).reduce((sum, value) => sum + value, 0) };
  } else history = await regularRefundHistory(db, invoice._id);
  let amounts: number[] | undefined;
  try { amounts = paidLines(invoice).map(line => line.lineTotal); }
  catch (error) { if (!(error instanceof Error) || error.message !== 'REFUND_REVIEW') throw error; }
  const allocationAvailable = history.attributed === history.total && Boolean(amounts) &&
    amounts!.every((amount, index) => (history.allocated[index] ?? 0) <= amount);
  return {
    remaining: Math.max(0, invoice.grandTotal - history.total),
    allocationAvailable,
    lines: (invoice.lines ?? []).map((line: { title: string; sku: string; lineTotal: number }, index: number) => ({
      title: line.title, sku: line.sku, remaining: Math.max(0, (amounts?.[index] ?? 0) - (history.allocated[index] ?? 0)),
    })),
    shipping: Math.max(0, (invoice.shippingTotal ?? 0) - (history.allocated.shipping ?? 0)),
    shippingRefund: shippingModeForInvoice(invoice.refundPolicySnapshot) ?? 'manual',
    giftReturn: giftModeForInvoice(invoice.refundPolicySnapshot) ?? 'manual',
    couponRestore: couponModeForInvoice(invoice.refundPolicySnapshot),
  };
}

// A durable invoice lock is acquired before the only outbound refund request.
// A lost response remains locked and is resolved through inquiry.
export async function requestZibalRefund(client: MongoClient, input: RefundRequestInput, suppliedGateway?: Gateway) {
  if (!ObjectId.isValid(input.invoiceId) || !ObjectId.isValid(input.actor) ||
      !/^[a-zA-Z0-9_-]{1,100}$/.test(input.operation) || !Number.isSafeInteger(input.amount) ||
      input.amount <= 0 || !Number.isSafeInteger(input.amount * 10)) throw new Error('INVALID_REFUND');
  const db = client.db();
  const id = requestId(input.invoiceId, input.operation);
  const refunds = db.collection<RefundRow>('refunds');
  const prior = await refunds.findOne({ _id: id });
  if (prior) {
    if (!prior.meta?.zibal || !sameRequest(prior.meta.zibal, input)) throw new Error('REFUND_CONFLICT');
    return { id: id.toHexString(), phase: prior.meta.zibal.phase };
  }
  const gateway = suppliedGateway ?? await gatewayFor(db);
  const invoices = db.collection('invoices');
  const claim = await client.withSession(session => session.withTransaction(async () => {
    const options = { session };
    const existing = await refunds.findOne({ _id: id }, options);
    if (existing) {
      if (!sameRequest(existing.meta.zibal, input)) throw new Error('REFUND_CONFLICT');
      return { created: false, row: existing };
    }
    const invoice = await invoices.findOne({ _id: new ObjectId(input.invoiceId), status: 'paid' }, options);
    if (!invoice || invoice.zibalRefundLock || !Number.isSafeInteger(invoice.grandTotal) ||
        invoice.refundReservedAmount > 0) throw new Error('REFUND_UNAVAILABLE');
    const payments = await db.collection('payment_transactions').find({
      invoiceId: invoice._id, gateway: 'zibal', status: 'paid',
    }, options).limit(2).toArray();
    const payment = payments[0];
    if (payments.length !== 1 || !payment.authority || !/^[1-9]\d*$/.test(payment.authority) ||
        payment.amount !== invoice.grandTotal || String(payment.userId) !== String(invoice.userId))
      throw new Error('PAYMENT_REVIEW');
    const campaignPool = invoice.campaignSnapshot?.pool;
    if ((campaignPool ?? undefined) !== input.pool) throw new Error('CAMPAIGN_REVIEW');
    let already = 0;
    let shippingAllocated = 0;
    let previousAllocation: Record<string, number> = {};
    if (input.pool) {
      const entry = await db.collection('campaign_ledger').findOne({
        pool: input.pool, order: input.invoiceId, status: 'redeemed', receipt: String(payment._id),
      }, options);
      if (!entry || entry.account !== String(invoice.userId)) throw new Error('CAMPAIGN_REVIEW');
      const legacy = await refunds.countDocuments({ invoiceId: invoice._id, status: { $in: ['requested', 'completed', 'recorded'] },
        'meta.zibal.pool': { $exists: false } }, options);
      if (legacy) throw new Error('REFUND_REVIEW');
      already = entry.refunded ?? 0;
      previousAllocation = entry.allocated ?? {};
      shippingAllocated = entry.allocated?.shipping ?? 0;
      if (input.parts) {
        const attributed = Object.values(entry.allocated ?? {}).reduce((sum: number, value) => sum + Number(value), 0);
        if (attributed !== already) throw new Error('REFUND_REVIEW');
      } else if (input.amount < invoice.grandTotal - already) throw new Error('ALLOCATION_REQUIRED');
      if (input.returnAll && (already + input.amount !== invoice.grandTotal || !hasCompleteWarehouseReceipt({ lines: invoice.lines })))
        throw new Error('WAREHOUSE_REVIEW');
    } else {
      if (input.returnAll) throw new Error('REFUND_REVIEW');
      const history = await regularRefundHistory(db, invoice._id, session);
      already = history.total;
      previousAllocation = history.allocated;
      shippingAllocated = history.allocated.shipping ?? 0;
      if (already + input.amount > invoice.grandTotal) throw new Error('OVER_REFUND');
      if (input.parts) {
        if (history.attributed !== history.total) throw new Error('REFUND_REVIEW');
      } else if (input.amount !== invoice.grandTotal - already) {
        throw new Error('ALLOCATION_REQUIRED');
      }
    }
    if (already + input.amount > invoice.grandTotal) throw new Error('OVER_REFUND');
    assertShippingRefund(shippingModeForInvoice(invoice.refundPolicySnapshot), {
      grandTotal: invoice.grandTotal, shippingTotal: invoice.shippingTotal ?? 0, already, amount: input.amount, shippingAllocated,
    }, input.parts);
    if (input.parts) allocateRefund(input.parts, input.amount,
      paidLines(invoice), invoice.shippingTotal ?? 0, previousAllocation);
    if (policyForInvoice(invoice.refundPolicySnapshot).method === 'received_value') {
      assertReceivedRefund(invoice as unknown as Parameters<typeof assertReceivedRefund>[0],
        previousAllocation, already, input.parts, input.amount);
    }
    assertGiftReturn(giftModeForInvoice(invoice.refundPolicySnapshot), {
      grandTotal: invoice.grandTotal, already, amount: input.amount,
    }, invoice.lines ?? []);
    const lock = await invoices.updateOne({ _id: invoice._id, zibalRefundLock: { $exists: false } }, {
      $set: { zibalRefundLock: id.toHexString() }, $inc: { zibalRefundRevision: 1 },
    }, options);
    if (!lock.matchedCount) throw new Error('REFUND_UNAVAILABLE');
    const row: RefundRow = {
      _id: id, invoiceId: invoice._id, paymentTransactionId: payment._id, gateway: 'zibal',
      operation: input.operation, amount: input.amount, status: 'requested', requestedAt: new Date(),
      requestedBy: new ObjectId(input.actor), meta: { zibal: { ...input, trackId: payment.authority, phase: 'sending' } },
    };
    await refunds.insertOne(row, options);
    return { created: true, row };
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  if (!claim) throw new Error('REFUND_REVIEW');
  if (!claim.created) return { id: id.toHexString(), phase: claim.row.meta.zibal.phase };
  try {
    const result = await gateway.refundPayment({
      trackId: claim.row.meta.zibal.trackId, amountRial: input.amount * 10,
      tryReverse: false, description: marker(id),
    });
    await refunds.updateOne({ _id: id, status: 'requested' }, { $set: {
      'meta.zibal.phase': 'accepted', 'meta.zibal.refundIds': result.refundIds,
    } });
    return { id: id.toHexString(), phase: 'accepted' as const };
  } catch {
    await refunds.updateOne({ _id: id, status: 'requested' }, { $set: { 'meta.zibal.phase': 'review' } });
    return { id: id.toHexString(), phase: 'review' as const };
  }
}

export async function reconcileZibalRefund(client: MongoClient, idText: string, suppliedGateway?: Gateway) {
  if (!ObjectId.isValid(idText)) throw new Error('INVALID_REFUND');
  const db = client.db();
  const refunds = db.collection<RefundRow>('refunds');
  const id = new ObjectId(idText);
  const row = await refunds.findOne({ _id: id, gateway: 'zibal' });
  if (!row?.meta?.zibal) throw new Error('REFUND_NOT_FOUND');
  if (row.status === 'completed') return { id: idText, phase: 'completed' as const };
  if (row.status === 'failed') return { id: idText, phase: 'failed' as const };
  const gateway = suppliedGateway ?? await gatewayFor(db, true);
  const data = row.meta.zibal;
  const inquiry = await gateway.inquireRefunds(data.trackId);
  const matched = matchingRefunds(inquiry, id, data);
  if (matched?.every(item => item.status === 3)) {
    await client.withSession(session => session.withTransaction(async () => {
      const changed = await refunds.updateOne({ _id: id, status: 'requested' }, { $set: {
        status: 'failed', 'meta.zibal.phase': 'failed', 'meta.zibal.refundIds': matched.map(item => item.refundId),
      } }, { session });
      if (!changed.matchedCount) throw new Error('REFUND_REVIEW');
      const unlocked = await db.collection<TelegramInvoiceRow>('invoices').updateOne({ _id: row.invoiceId, zibalRefundLock: idText }, {
        $unset: { zibalRefundLock: '' },
      }, { session });
      if (!unlocked.matchedCount) throw new Error('REFUND_REVIEW');
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
    return { id: idText, phase: 'failed' as const };
  }
  const ids = confirmedRefund(inquiry, id, data);
  if (!ids) return { id: idText, phase: data.phase };
  if (data.pool) {
    await recordRefund(client, data.pool, data.invoiceId, `zibal_${idText}`, data.amount,
      data.actor, Boolean(data.returnAll), data.parts, idText);
  }
  await client.withSession(session => session.withTransaction(async () => {
    const current = await refunds.findOne({ _id: id }, { session });
    if (current?.status === 'completed') return;
    const invoice = await db.collection('invoices').findOne({ _id: row.invoiceId, zibalRefundLock: idText }, { session });
    if (!invoice) throw new Error('REFUND_REVIEW');
    const update: Record<string, ''> = { zibalRefundLock: '' };
    const completed = !data.pool ? await refunds.aggregate<{ total: number }>([
      { $match: { invoiceId: row.invoiceId, status: 'completed', _id: { $ne: id } } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ], { session }).toArray() : [];
    const campaign = data.pool ? await db.collection('campaign_ledger').findOne({
      pool: data.pool, order: data.invoiceId, status: 'redeemed',
    }, { session }) : null;
    const fullyRefunded = data.pool
      ? campaign?.refunded === invoice.grandTotal
      : data.amount + (completed[0]?.total ?? 0) === invoice.grandTotal;
    if (fullyRefunded && couponModeForInvoice(invoice.refundPolicySnapshot) === 'full_refund') {
      const { restoreInvoiceCouponOnce } = await import('@/orders/services/invoiceService');
      await restoreInvoiceCouponOnce(row.invoiceId, session);
    }
    if (fullyRefunded && invoice.status === 'paid') {
      await db.collection<TelegramInvoiceRow>('invoices').updateOne({ _id: row.invoiceId, zibalRefundLock: idText }, {
        $set: { status: 'refunded', refundedAt: new Date(), updatedAt:new Date(), refundStockManagedSeparately: true }, $unset: update,
        ...(!data.pool?{$push:{telegramEvents:{$each:[{id:"refund:"+idText,kind:"refunded",at:new Date(),amount:data.amount}]}}}:{}),
      }, { session });
    } else {
      await db.collection<TelegramInvoiceRow>('invoices').updateOne({ _id: row.invoiceId, zibalRefundLock: idText }, {
        $unset: update,
        ...(!data.pool?{$set:{updatedAt:new Date()},$push:{telegramEvents:{$each:[{id:"refund:"+idText,kind:"refunded",at:new Date(),amount:data.amount}]}}}:{}),
      }, { session });
    }
    await refunds.updateOne({ _id: id, status: 'requested' }, { $set: {
      status: 'completed', completedAt: new Date(), gatewayRefId: ids.join(','),
      'meta.zibal.phase': 'completed', 'meta.zibal.refundIds': ids,
    } }, { session });
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  return { id: idText, phase: 'completed' as const };
}

// An administrator can release an uncertain request only after checking the
// provider panel and supplying a reference to that review. No transfer is sent.
export async function resolveUnsentZibalRefund(client: MongoClient, idText: string, actor: string, evidence: string, suppliedGateway?: Gateway) {
  if (!ObjectId.isValid(idText) || !ObjectId.isValid(actor) || evidence.trim().length < 10 || evidence.length > 250)
    throw new Error('INVALID_REFUND');
  const db = client.db(), id = new ObjectId(idText);
  const refunds = db.collection<RefundRow>('refunds');
  const row = await refunds.findOne({ _id: id, gateway: 'zibal', status: 'requested' });
  if (!row?.meta?.zibal || !['sending', 'review'].includes(row.meta.zibal.phase) ||
      Date.now() - row.requestedAt.getTime() < 600_000) throw new Error('REFUND_REVIEW');
  const gateway = suppliedGateway ?? await gatewayFor(db, true);
  const found = await gateway.inquireRefunds(row.meta.zibal.trackId);
  if (found.some(item => item.description === marker(id))) throw new Error('REFUND_EXISTS');
  await client.withSession(session => session.withTransaction(async () => {
    const changed = await refunds.updateOne({ _id: id, status: 'requested', 'meta.zibal.phase': { $in: ['sending', 'review'] } }, {
      $set: { status: 'failed', 'meta.zibal.phase': 'failed', 'meta.review': { actor, evidence: evidence.trim(), at: new Date() } },
    }, { session });
    if (!changed.matchedCount) throw new Error('REFUND_REVIEW');
    const unlocked = await db.collection('invoices').updateOne({ _id: row.invoiceId, zibalRefundLock: idText }, {
      $unset: { zibalRefundLock: '' },
    }, { session });
    if (!unlocked.matchedCount) throw new Error('REFUND_REVIEW');
  }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
  return { id: idText, phase: 'failed' as const };
}

export async function sweepZibalRefunds(client: MongoClient) {
  const refunds = client.db().collection<RefundRow>('refunds');
  const now = new Date();
  const candidates = await refunds.find({ gateway: 'zibal', status: 'requested', 'meta.zibal': { $exists: true },
    $or: [{ 'meta.zibal.checkLeaseUntil': { $exists: false } }, { 'meta.zibal.checkLeaseUntil': { $lte: now } }],
  }).sort({ 'meta.zibal.checkLeaseUntil': 1, requestedAt: 1 }).limit(12).project({ _id: 1 }).toArray();
  let checked = 0, errors = 0;
  for (let offset = 0; offset < candidates.length; offset += 3) {
    await Promise.all(candidates.slice(offset, offset + 3).map(async candidate => {
      const lease = await refunds.updateOne({ _id: candidate._id, status: 'requested',
        $or: [{ 'meta.zibal.checkLeaseUntil': { $exists: false } }, { 'meta.zibal.checkLeaseUntil': { $lte: now } }],
      }, { $set: { 'meta.zibal.checkLeaseUntil': new Date(Date.now() + 60_000) } });
      if (!lease.matchedCount) return;
      try { await reconcileZibalRefund(client, String(candidate._id)); checked++; }
      catch { errors++; }
    }));
  }
  return { checked, errors };
}

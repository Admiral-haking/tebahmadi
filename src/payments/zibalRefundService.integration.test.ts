import { it, expect, vi } from 'vitest';
import { MongoClient, ObjectId } from 'mongodb';
import { requestZibalRefund, reconcileZibalRefund, resolveUnsentZibalRefund, previewZibalRefund } from './zibalRefundService';
import { recordRefund } from '@/campaigns/reconcile';
import { loadZibalRefundCredentials, readZibalRefundConfig, saveZibalRefundConfig } from './zibalRefundConfig';

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('enforces received quantities before sending an opted-in refund', async () => {
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/received_refund_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db(), invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId();
    await db.collection('invoices').insertOne({ _id: invoice, userId: user, status: 'paid', grandTotal: 120,
      shippingTotal: 20, lines: [{ lineTotal: 100, priceModel: 'per_unit', requestedQty: 1, receivedQty: 0.5 }],
      refundPolicySnapshot: { version: 1, method: 'received_value' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: user,
      status: 'paid', gateway: 'zibal', amount: 120, authority: '12345' });
    const gateway = { refundPayment: vi.fn(async () => ({ accepted: true as const, reversed: false, refundIds: ['1'], raw: {} })),
      inquireRefunds: vi.fn(async () => []) };
    const base = { invoiceId: String(invoice), actor: String(actor) };
    await expect(requestZibalRefund(client, { ...base, operation: 'full', amount: 120 }, gateway))
      .rejects.toThrow('REFUND_RECEIPT_REQUIRED');
    await expect(requestZibalRefund(client, { ...base, operation: 'over', amount: 51,
      parts: [{ line: 0, amount: 51 }] }, gateway)).rejects.toThrow('REFUND_RECEIPT_REQUIRED');
    expect(gateway.refundPayment).not.toHaveBeenCalled();
    await expect(requestZibalRefund(client, { ...base, operation: 'received', amount: 50,
      parts: [{ line: 0, amount: 50 }] }, gateway)).resolves.toMatchObject({ phase: 'accepted' });
    expect(gateway.refundPayment).toHaveBeenCalledTimes(1);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('limits partial refunds to the amount paid for each discounted line', async () => {
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/discounted_refund_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db(), invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId(), payment = new ObjectId(), pool = 'discounted';
    await db.collection('invoices').insertOne({ _id: invoice, userId: user, status: 'paid',
      grandTotal: 150, shippingTotal: 0, lines: [
        { lineTotal: 100, sku: 'a' }, { lineTotal: 100, sku: 'b' },
      ], campaignSnapshot: { pool, items: [
        { original: 100, saving: 50, sku: 'a' }, { original: 100, saving: 0, sku: 'b' },
      ] } });
    await db.collection('payment_transactions').insertOne({ _id: payment, invoiceId: invoice, userId: user,
      status: 'paid', gateway: 'zibal', amount: 150, authority: '12345' });
    await db.collection('campaign_ledger').insertOne({ pool, order: String(invoice),
      account: String(user), status: 'redeemed', receipt: String(payment) });
    const gateway = { refundPayment: vi.fn(async () => ({ accepted: true as const, reversed: false, refundIds: ['1'], raw: {} })),
      inquireRefunds: vi.fn(async () => []) };
    const base = { invoiceId: String(invoice), actor: String(actor), pool };
    await expect(requestZibalRefund(client, { ...base, operation: 'over', amount: 51,
      parts: [{ line: 0, amount: 51 }] }, gateway)).rejects.toThrow('INVALID_ALLOCATION');
    expect(gateway.refundPayment).not.toHaveBeenCalled();
    expect(await previewZibalRefund(db, String(invoice), pool)).toMatchObject({
      lines: [{ remaining: 50 }, { remaining: 100 }],
    });
    await expect(requestZibalRefund(client, { ...base, operation: 'valid', amount: 50,
      parts: [{ line: 0, amount: 50 }] }, gateway)).resolves.toMatchObject({ phase: 'accepted' });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('enforces the invoice shipping policy before contacting Zibal', async () => {
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/shipping_policy_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db(), invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId();
    await db.collection('invoices').insertOne({ _id: invoice, userId: user, status: 'paid',
      grandTotal: 120, shippingTotal: 20, lines: [{ lineTotal: 120 }],
      refundPolicySnapshot: { version: 1, method: 'manual', shippingRefund: 'never' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: user, status: 'paid',
      gateway: 'zibal', amount: 120, authority: '12345' });
    const gateway = { refundPayment: vi.fn(async () => ({ accepted: true as const, reversed: false, refundIds: ['1'], raw: {} })),
      inquireRefunds: vi.fn(async () => []) };
    const base = { invoiceId: String(invoice), actor: String(actor) };
    await expect(requestZibalRefund(client, { ...base, operation: 'full', amount: 120 }, gateway)).rejects.toThrow('SHIPPING_REFUND_POLICY');
    await expect(requestZibalRefund(client, { ...base, operation: 'hidden', amount: 110,
      parts: [{ line: 0, amount: 110 }] }, gateway)).rejects.toThrow('SHIPPING_REFUND_POLICY');
    expect(gateway.refundPayment).not.toHaveBeenCalled();
    await expect(requestZibalRefund(client, { ...base, operation: 'goods', amount: 100,
      parts: [{ line: 0, amount: 100 }] }, gateway)).resolves.toMatchObject({ phase: 'accepted' });
    expect(gateway.refundPayment).toHaveBeenCalledTimes(1);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('requires warehouse receipt of gifts before a final refund', async () => {
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/gift_policy_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db(), invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId();
    await db.collection('invoices').insertOne({ _id: invoice, userId: user, status: 'paid', grandTotal: 100,
      shippingTotal: 0, lines: [{ lineTotal: 100, priceModel: 'fixed', qty: 1 },
        { lineTotal: 0, priceModel: 'per_unit', requestedQty: 0.5, giftRule: 'sample' }],
      refundPolicySnapshot: { version: 2, method: 'manual', giftReturn: 'require_received' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: user, status: 'paid',
      gateway: 'zibal', amount: 100, authority: '12345' });
    const gateway = { refundPayment: vi.fn(async () => ({ accepted: true as const, reversed: false, refundIds: ['1'], raw: {} })),
      inquireRefunds: vi.fn(async () => []) };
    const input = { invoiceId: String(invoice), actor: String(actor), operation: 'final', amount: 100 };
    await expect(requestZibalRefund(client, input, gateway)).rejects.toThrow('GIFT_RETURN_REQUIRED');
    expect(gateway.refundPayment).not.toHaveBeenCalled();
    await db.collection('invoices').updateOne({ _id: invoice }, { $set: { 'lines.1.receivedQty': 0.5 } });
    await expect(requestZibalRefund(client, input, gateway)).resolves.toMatchObject({ phase: 'accepted' });
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('can require physical gifts to be received before any partial refund', async () => {
  const client = await MongoClient.connect('mongodb://127.0.0.1:27862/gift_partial_policy_' + new ObjectId() + '?replicaSet=campaignDev');
  try {
    const db = client.db(), invoice = new ObjectId(), user = new ObjectId(), actor = new ObjectId();
    await db.collection('invoices').insertOne({ _id: invoice, userId: user, status: 'paid', grandTotal: 100,
      shippingTotal: 0, lines: [{ lineTotal: 100, priceModel: 'fixed', qty: 1 },
        { lineTotal: 0, priceModel: 'per_unit', requestedQty: 0.5, giftRule: 'sample' }],
      refundPolicySnapshot: { version: 3, method: 'manual', giftReturn: 'require_received_before_any_refund' } });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: user, status: 'paid',
      gateway: 'zibal', amount: 100, authority: '12345' });
    const gateway = { refundPayment: vi.fn(async () => ({ accepted: true as const, reversed: false, refundIds: ['1'], raw: {} })),
      inquireRefunds: vi.fn(async () => []) };
    const input = { invoiceId: String(invoice), actor: String(actor), operation: 'partial', amount: 50,
      parts: [{ line: 0, amount: 50 }] };
    await expect(requestZibalRefund(client, input, gateway)).rejects.toThrow('GIFT_RETURN_REQUIRED');
    expect(gateway.refundPayment).not.toHaveBeenCalled();
    await db.collection('invoices').updateOne({ _id: invoice }, { $set: { 'lines.1.receivedQty': 0.5 } });
    await expect(requestZibalRefund(client, input, gateway)).resolves.toMatchObject({ phase: 'accepted' });
    expect(gateway.refundPayment).toHaveBeenCalledTimes(1);
  } finally { await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('locks a campaign refund, recovers a lost response and records it once', async () => {
  const client = new MongoClient('mongodb://127.0.0.1:27862/zibal_refund_' + new ObjectId() + '?replicaSet=campaignDev');
  await client.connect();
  try {
    const db = client.db();
    const invoice = new ObjectId(), account = new ObjectId(), payment = new ObjectId(), actor = new ObjectId();
    const pool = 'fixture_1';
    await db.collection('invoices').insertOne({ _id: invoice, userId: account, status: 'paid', grandTotal: 1000,
      shippingTotal: 0, lines: [{ lineTotal: 1000, qty: 1, priceModel: 'fixed' }],
      campaignSnapshot: { pool, version: 1, payable: 1000,
        items: [{ original: 1000, saving: 0 }] } });
    await db.collection('payment_transactions').insertOne({ _id: payment, invoiceId: invoice, userId: account,
      status: 'paid', gateway: 'zibal', amount: 1000, authority: '12345' });
    await db.collection('campaign_ledger').insertOne({ pool, order: String(invoice), account: String(account),
      version: 1, status: 'redeemed', receipt: String(payment), quote: { payable: 1000, cost: 100 } });
    await db.collection<{ _id: string; version: number; consumed: number; remaining: number; checkout: { refund: string } }>('campaign_pools').insertOne({ _id: pool, version: 1, consumed: 100, remaining: 0,
      checkout: { refund: 'proportional' } });
    let description = '';
    const gateway = {
      refundPayment: vi.fn(async (input: { description?: string }) => {
        description = input.description!;
        throw new Error('response lost');
      }),
      inquireRefunds: vi.fn(async () => [{ refundId: '123', trackId: '12345', amountRial: 2000, description, status: 2 }]),
    };
    const input = { invoiceId: String(invoice), operation: 'partial-1', amount: 200, actor: String(actor), pool,
      parts: [{ line: 0, amount: 200 }] };
    const results = await Promise.all([requestZibalRefund(client, input, gateway), requestZibalRefund(client, input, gateway)]);
    expect(results[0].id).toBe(results[1].id);
    expect(gateway.refundPayment).toHaveBeenCalledTimes(1);
    await expect(recordRefund(client, pool, String(invoice), 'manual', 200, String(actor))).rejects.toThrow('REFUND_PENDING');
    await expect(reconcileZibalRefund(client, results[0].id, gateway)).resolves.toMatchObject({ phase: 'completed' });
    await expect(reconcileZibalRefund(client, results[0].id, gateway)).resolves.toMatchObject({ phase: 'completed' });
    expect(await db.collection('campaign_ledger').findOne({ pool })).toMatchObject({ refunded: 200, restored: 20 });
    expect(await db.collection('campaign_adjustments').countDocuments({ pool })).toBe(1);
    expect(await db.collection('invoices').findOne({ _id: invoice })).not.toHaveProperty('zibalRefundLock');
    await expect(requestZibalRefund(client, { ...input, operation: 'over', amount: 900 }, gateway)).rejects.toThrow();
    const failedGateway = {
      refundPayment: vi.fn(async (request: { description?: string }) => {
        description = request.description!;
        return { accepted: true as const, reversed: false, refundIds: ['456'], raw: {} };
      }),
      inquireRefunds: vi.fn(async () => [{ refundId: '456', trackId: '12345', amountRial: 1000, description, status: 3 }]),
    };
    const next = await requestZibalRefund(client, { ...input, operation: 'failed-2', amount: 100,
      parts: [{ line: 0, amount: 100 }] }, failedGateway);
    await expect(reconcileZibalRefund(client, next.id, failedGateway)).resolves.toMatchObject({ phase: 'failed' });
    expect(await db.collection('campaign_ledger').findOne({ pool })).toMatchObject({ refunded: 200 });
    const uncertain = await requestZibalRefund(client, { ...input, operation: 'uncertain-3', amount: 100,
      parts: [{ line: 0, amount: 100 }] }, gateway);
    await expect(resolveUnsentZibalRefund(client, uncertain.id, String(actor), 'panel-review-123', gateway)).rejects.toThrow('REFUND_REVIEW');
    await db.collection('refunds').updateOne({ _id: new ObjectId(uncertain.id) }, { $set: { requestedAt: new Date(Date.now() - 700_000) } });
    await expect(resolveUnsentZibalRefund(client, uncertain.id, String(actor), 'panel-review-123', gateway)).rejects.toThrow('REFUND_EXISTS');
    const emptyInquiry = { ...gateway, inquireRefunds: vi.fn(async () => []) };
    await expect(resolveUnsentZibalRefund(client, uncertain.id, String(actor), 'panel-review-123', emptyInquiry)).resolves.toMatchObject({ phase: 'failed' });
  } finally { await client.close(); }
}, 20000);

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('encrypts the admin token and keeps new requests disabled by default', async () => {
  const client = new MongoClient('mongodb://127.0.0.1:27862/zibal_config_' + new ObjectId() + '?replicaSet=campaignDev');
  await client.connect();
  vi.stubEnv('ZIBAL_REFUND_CONFIG_KEY', Buffer.alloc(32, 7).toString('base64'));
  try {
    const db = client.db();
    expect(await readZibalRefundConfig(db)).toMatchObject({ enabled: false, tokenConfigured: false });
    const saved = await saveZibalRefundConfig(db, { enabled: false, accountId: 'account-1', accessToken: 'fixture-token' }, String(new ObjectId()));
    expect(saved).toMatchObject({ enabled: false, tokenConfigured: true });
    expect(JSON.stringify(saved)).not.toContain('fixture-token');
    const stored = await db.collection('payment_integration_settings').findOne({ _id: 'zibal_refund' } as never);
    expect(stored?.token).not.toContain('fixture-token');
    await expect(loadZibalRefundCredentials(db)).rejects.toThrow('refund_config_disabled');
    await saveZibalRefundConfig(db, { enabled: true, accountId: 'account-1' }, String(new ObjectId()));
    await expect(loadZibalRefundCredentials(db)).resolves.toEqual({ refundAccountId: 'account-1', refundAccessToken: 'fixture-token' });
  } finally { vi.unstubAllEnvs(); await client.close(); }
});

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === '1')('reconciles multiple partial refunds for a regular invoice', async () => {
  const client = new MongoClient('mongodb://127.0.0.1:27862/zibal_regular_' + new ObjectId() + '?replicaSet=campaignDev');
  await client.connect();
  try {
    const db = client.db(), invoice = new ObjectId(), account = new ObjectId(), actor = new ObjectId();
    await db.collection('invoices').insertOne({ _id: invoice, userId: account, status: 'paid', grandTotal: 1000,
      shippingTotal: 0, lines: [{ title: 'کالا', sku: 'A', lineTotal: 1000 }] });
    await db.collection('payment_transactions').insertOne({ invoiceId: invoice, userId: account, status: 'paid',
      gateway: 'zibal', amount: 1000, authority: '98765' });
    const inquiries: Array<{ refundId: string; trackId: string; amountRial: number; description: string; status: number }> = [];
    const gateway = {
      refundPayment: vi.fn(async (input: { amountRial?: number; description?: string }) => {
        const refundId = String(inquiries.length + 1);
        inquiries.push({ refundId, trackId: '98765', amountRial: input.amountRial!, description: input.description!, status: 2 });
        return { accepted: true as const, reversed: false, refundIds: [refundId], raw: {} };
      }),
      inquireRefunds: vi.fn(async () => inquiries),
    };
    const base = { invoiceId: String(invoice), actor: String(actor) };
    await expect(requestZibalRefund(client, { ...base, operation: 'missing', amount: 400 }, gateway)).rejects.toThrow('ALLOCATION_REQUIRED');
    await expect(requestZibalRefund(client, { ...base, operation: 'invalid', amount: 400,
      parts: [{ line: 0, amount: 401 }] }, gateway)).rejects.toThrow('INVALID_ALLOCATION');
    const first = await requestZibalRefund(client, { ...base, operation: 'one', amount: 400, parts: [{ line: 0, amount: 400 }] }, gateway);
    await reconcileZibalRefund(client, first.id, gateway);
    expect(await previewZibalRefund(db, String(invoice))).toMatchObject({
      remaining: 600, allocationAvailable: true, lines: [{ sku: 'A', remaining: 600 }],
    });
    expect(await db.collection('invoices').findOne({ _id: invoice })).toMatchObject({ status: 'paid' });
    await expect(requestZibalRefund(client, { ...base, operation: 'over', amount: 601 }, gateway)).rejects.toThrow('OVER_REFUND');
    const second = await requestZibalRefund(client, { ...base, operation: 'two', amount: 600 }, gateway);
    await reconcileZibalRefund(client, second.id, gateway);
    expect(await db.collection('invoices').findOne({ _id: invoice })).toMatchObject({ status: 'refunded' });
    expect(gateway.refundPayment).toHaveBeenCalledTimes(2);
  } finally { await client.close(); }
});

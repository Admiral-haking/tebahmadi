import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { MongoClient, ObjectId } from 'mongodb';
import { ensureSearchIndexes } from './search-indexes.mjs';

// Refuse any non-loopback or non-disposable database. Never drop or overwrite data.
const uri = process.env.E2E_MONGO_URI ?? '';
if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/e2e_[a-z0-9_]+\?replicaSet=[a-zA-Z0-9_-]+$/.test(uri))
  throw Error('E2E_MONGO_URI must name a new local e2e_ database on a replica set');
if (!process.env.E2E_JWT_SECRET || process.env.E2E_JWT_SECRET.length < 32)
  throw Error('E2E_JWT_SECRET is required');
const port = Number(process.env.E2E_PORT ?? 3199);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid E2E_PORT');
const f = JSON.parse(await readFile(new URL('../e2e/fixtures.json', import.meta.url), 'utf8'));
const id = value => new ObjectId(value);
const client = await MongoClient.connect(uri);
try {
  const db = client.db();
  if ((await db.listCollections({}, { nameOnly: true }).toArray()).length)
    throw Error('E2E database is not empty; use a fresh e2e_ database');
  await ensureSearchIndexes(db);
  if ((await ensureSearchIndexes(db)).some(result => result.status !== 'existing'))
    throw Error('Search index setup must be idempotent');
  await db.collection('blog_posts').insertOne({
    title: 'راهنمای نعناع آزمایشی', slug: 'e2e-mint', content: 'محتوای آزمایشی نعناع',
    status: 'published', publishedAt: new Date(), categories: [], createdAt: new Date(),
  });
  await db.collection('users').insertMany([
    { _id: id(f.admin), phone: '00000000001', roles: ['admin'], fname: 'مدیر آزمایشی' },
    { _id: id(f.customer), phone: '09120000000', roles: ['customer'], fname: 'مشتری', lname: 'آزمایشی',
      state: 'تهران', city: 'تهران', address: 'نشانی آزمایشی' },
  ]);
  await db.collection('producttypes').insertOne({ _id: id(f.type), name: 'گیاه آزمایشی', version: 1,
    attributes: [{ key: 'color', label: 'رنگ', kind: 'color', variant: true }] });
  await db.collection('products').insertOne({
    _id: id(f.product), slug: f.slug, title: f.title, productTypeId: id(f.type), typeVersion: 1,
    status: 'active', categories: [], variants: [{ _id: id(f.variant), sku: 'E2E-HERBAL', active: true,
      price: { model: 'fixed', amount: 1000 }, inventory: { trackingUnit: 'unit', quantity: 5 } }],
  });
  await db.collection('products').insertOne({
    _id: id(f.giftProduct), slug: 'e2e-gift', title: 'محصول هدیه آزمایشی', productTypeId: id(f.type), typeVersion: 1,
    status: 'active', categories: [], variants: [{ _id: id(f.giftVariant), sku: 'E2E-GIFT', active: true,
      attributeValues: [{ key: 'color', value: { rtlName: 'قرمز' } }],
      price: { model: 'fixed', amount: 200 }, inventory: { trackingUnit: 'unit', quantity: 5 } },
    { _id: id(f.giftVariantAlt), sku: 'E2E-GIFT-ALT', active: true,
      attributeValues: [{ key: 'color', value: { rtlName: 'سبز' } }],
      price: { model: 'fixed', amount: 220 }, inventory: { trackingUnit: 'unit', quantity: 5 } }],
  });
  await db.collection('transport_carriers').insertOne({ _id: id(f.transport), name: 'ارسال آزمایشی', isActive: true,
    pricingRows: [{ basePrice: 100, baseWeightLimit: 1000, baseWeightUnit: 'g',
      overageStepPrice: 0, overageStepWeight: 1, overageStepUnit: 'g' }] });
  const now = Date.now();
  await db.collection('campaign_pools').insertMany([{
    _id: 'e2e_1', version: 1, enabled: true, remaining: 1000, held: 0, consumed: 0,
    stock: { 'E2E-GIFT': 5, 'E2E-GIFT-ALT': 5 },
    timeoutMs: 600000, checkout: { refund: 'retain', stacking: 'stack', catalog: false, priority: 1, coupons: 'after',
      limit: null, actor: 'e2e', updated: new Date(), giftFreightCap: 0,
      mappings: [{ sku: 'E2E-GIFT', variant: f.giftVariant }, { sku: 'E2E-GIFT-ALT', variant: f.giftVariantAlt }] },
    data: { schema: 1, slug: 'e2e', title: 'جشنواره آزمایشی', headline: 'جشنواره آزمایشی',
      start: new Date(now - 86400000).toISOString(), end: new Date(now + 86400000).toISOString(),
      prices: [],
      freight: null, scenarios: [], groups: [{ id: 'group', title: 'گروه آزمایشی',
        policy: 'choice', limit: 1, lock: true, rules: [{ id: 'gift', title: 'هدیه آزمایشی',
          description: '', tier: 0, priority: 0, weight: 1, join: 'all', count: 0, conditions: [], branches: [],
          requires: [], excludes: [], replaces: [], action: 'gift', amount: 0, cap: 0, cost: 100,
          base: 'subtotal', sku: 'E2E-GIFT' },
        { id: 'gift_alt', title: 'هدیه آزمایشی سبز',
          description: '', tier: 0, priority: 0, weight: 1, join: 'all', count: 0, conditions: [], branches: [],
          requires: [], excludes: [], replaces: [], action: 'gift', amount: 0, cap: 0, cost: 100,
          base: 'subtotal', sku: 'E2E-GIFT-ALT' }] }] },
  }, {
    _id: 'e2e_public', version: 1, enabled: true, remaining: 1000, held: 0, consumed: 0, stock: {},
    timeoutMs: 600000, checkout: { refund: 'retain', stacking: 'stack', catalog: true, guestPricing: true,
      priority: 2, coupons: 'after', limit: null, actor: 'e2e', updated: new Date() },
    data: { schema: 1, slug: 'e2e-public', title: 'قیمت آزمایشی', headline: 'قیمت آزمایشی',
      start: new Date(now - 86400000).toISOString(), end: new Date(now + 86400000).toISOString(),
      prices: [{ id: 'giftprice', name: 'محصول آزمایشی', sku: 'E2E-GIFT', price: 150 }],
      freight: null, scenarios: [], groups: [] },
  }]);
} finally { await client.close(); }
// A loopback-only provider fixture. It cannot transfer money or contact Zibal.
const payments = new Map();
let nextTrack = 10000;
const provider = createServer(async (request, response) => {
  const json = (status, value) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(value));
  };
  try {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (request.method === 'POST' && (path === '/v1/request' || path === '/v1/verify')) {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 8192) return json(413, { result: -1 });
      }
      const input = JSON.parse(body);
      if (input.merchant !== 'e2e-fixture') return json(400, { result: -1 });
      if (path === '/v1/request') {
        const callback = new URL(input.callbackUrl);
        if (callback.origin !== `http://127.0.0.1:${port}` || callback.pathname !== '/api/payments/zibal/callback' ||
          !Number.isSafeInteger(input.amount) || input.amount < 1000) return json(400, { result: -1 });
        const trackId = String(++nextTrack);
        payments.set(trackId, { amount: input.amount, callback: callback.href, paid: false });
        return json(200, { result: 100, trackId });
      }
      const payment = payments.get(String(input.trackId));
      return payment?.paid
        ? json(200, { result: 100, status: 1, amount: payment.amount, trackId: String(input.trackId), refNumber: String(input.trackId) })
        : json(200, { result: -1, status: 0 });
    }
    const match = /^\/start\/([1-9]\d*)$/.exec(path);
    const payment = match && payments.get(match[1]);
    if (request.method === 'GET' && payment) {
      payment.paid = true;
      const callback = new URL(payment.callback);
      callback.searchParams.set('trackId', match[1]);
      callback.searchParams.set('success', '1');
      response.writeHead(303, { location: callback.href });
      return response.end();
    }
    return json(404, { result: -1 });
  } catch { return json(400, { result: -1 }); }
});
await new Promise((resolve, reject) => provider.once('error', reject).listen(0, '127.0.0.1', resolve));
const providerAddress = provider.address();
if (!providerAddress || typeof providerAddress === 'string') throw Error('Local provider failed to start');
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
  stdio: 'inherit',
  env: {
    PATH: process.env.PATH, HOME: process.env.HOME, LANG: process.env.LANG,
    NODE_ENV: 'production', MONGO_URI: uri, JWT_SECRET: process.env.E2E_JWT_SECRET,
    DISABLE_BACKGROUND_JOBS: '1', CAMPAIGN_CHECKOUT: '1', YALDA_PREVIEW: '1',
    APP_BASE_URL: `http://127.0.0.1:${port}`, ZIBAL_MERCHANT: 'e2e-fixture',
    ZIBAL_BASE_URL: `http://127.0.0.1:${providerAddress.port}`,
    NEXT_TELEMETRY_DISABLED: '1',
  },
});
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('exit', code => { provider.close(); process.exit(code ?? 0); });

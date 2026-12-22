import { test, expect, type BrowserContext } from '@playwright/test';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';
import { randomInt } from 'node:crypto';
import fixture from './fixtures.json';

async function authenticate(context: BrowserContext, role: 'admin' | 'customer', baseURL: string) {
  let id = fixture.admin;
  let phone = '00000000001';
  if (role === 'customer') {
    // Each journey needs its own account so a paid, locked choice cannot leak
    // into subsequent tests or the other viewport project.
    const userId = new ObjectId();
    id = userId.toHexString();
    phone = '0912' + String(randomInt(0, 10_000_000)).padStart(7, '0');
    const client = await MongoClient.connect(process.env.E2E_MONGO_URI!);
    try {
      await client.db().collection('users').insertOne({ _id: userId, phone, roles: ['customer'],
        fname: 'مشتری', lname: 'آزمایشی', state: 'تهران', city: 'تهران', address: 'نشانی آزمایشی' });
    } finally { await client.close(); }
  }
  const token = jwt.sign({
    sub: id, phone, roles: [role],
  }, process.env.E2E_JWT_SECRET!, { expiresIn: '10m' });
  await context.addCookies([{ name: 'auth_token', value: token, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
}

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
});

test('guest browses a product and adds it to the cart', async ({ page, context }) => {
  expect((await context.request.get('/api/admin/refund-policy')).status()).toBe(401);
  await page.goto('/yalda');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  expect((await context.request.post('/api/campaigns/yalda/fortune')).status()).toBe(404);
  expect((await page.goto('/product/' + fixture.slug))?.status()).toBe(200);
  await expect(page.getByText(fixture.title, { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await page.goto('/cart');
  await expect(page.getByText(fixture.title, { exact: true }).first()).toBeVisible();
});

test('administrator previews a fortune and downloads its image without issuing a reward', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  expect((await page.goto('/yalda'))?.status()).toBe(200);
  await page.getByRole('button', { name: 'نیت کردم، فالم را بگیر' }).click();
  await expect(page.getByRole('heading', { name: /غزل شماره/ })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'ذخیرهٔ تصویر' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^hafez-\d+\.png$/);
  await page.getByRole('button', { name: 'هدیه‌ام را باز کن' }).click();
  await expect(page.getByText('در پیش‌نمایش هدیه واقعی صادر نمی‌شود.')).toBeVisible();
});

test('customer cannot read policy settings', async ({ context, baseURL }) => {
  await authenticate(context, 'customer', baseURL!);
  expect((await context.request.get('/api/admin/refund-policy')).status()).toBe(403);
});

test('customer selects and confirms a physical gift in the real cart', async ({ page, context, baseURL }) => {
  await authenticate(context, 'customer', baseURL!);
  await page.goto('/product/' + fixture.slug);
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await page.goto('/cart?campaign=e2e');
  await page.getByRole('button', { name: 'ثبت نشانی و ادامه' }).first().click();
  await page.getByLabel('کد پستی *').fill('1234567890');
  await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
    page.getByRole('button', { name: /ارسال آزمایشی/ }),
  ).first().click();
  const dialog = page.getByRole('dialog', { name: 'انتخاب هدایا و مزایا' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: 'انتخاب', exact: true }).click();
  await dialog.getByRole('button', { name: 'تأیید', exact: true }).click();
  await dialog.getByRole('button', { name: 'بستن', exact: true }).click();
  await expect(page.getByText(/هدیه · محصول هدیه آزمایشی/)).toBeVisible();
});

test('checkout verifies the local Zibal fixture once and preserves the paid gift order', async ({ page, context, baseURL }) => {
  await authenticate(context, 'customer', baseURL!);
  const dbClient = await MongoClient.connect(process.env.E2E_MONGO_URI!);
  try {
    const db = dbClient.db();
    const product = () => db.collection('products').findOne({ _id: new ObjectId(fixture.product) });
    const before = (await product())!.variants[0].inventory.quantity;
    await page.goto('/product/' + fixture.slug);
    await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
    await page.goto('/cart?campaign=e2e');
    await page.getByRole('button', { name: 'ثبت نشانی و ادامه' }).first().click();
    await page.getByLabel('کد پستی *').fill('1234567890');
    await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
      page.getByRole('button', { name: /ارسال آزمایشی/ }),
    ).first().click();
    const dialog = page.getByRole('dialog', { name: 'انتخاب هدایا و مزایا' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await dialog.getByRole('button', { name: 'انتخاب', exact: true }).click();
    await dialog.getByRole('button', { name: 'تأیید', exact: true }).click();
    await dialog.getByRole('button', { name: 'بستن', exact: true }).click();
    await page.getByRole('button', { name: /^(ثبت سفارش و پرداخت|ثبت و پرداخت)$/ }).first().click();
    await expect(page.getByRole('heading', { name: 'پرداخت موفق بود' })).toBeVisible({ timeout: 30_000 });
    const verifyUrl = new URL(page.url());
    const invoiceId = new ObjectId(verifyUrl.searchParams.get('invoiceId')!);
    const transactionId = new ObjectId(verifyUrl.searchParams.get('tx')!);
    const invoice = await db.collection('invoices').findOne({ _id: invoiceId });
    const payment = await db.collection('payment_transactions').findOne({ _id: transactionId });
    expect(invoice?.status).toBe('paid');
    expect(payment).toMatchObject({ status: 'paid', gateway: 'zibal' });
    expect(invoice?.lines.some((line: { sku: string; unitPrice: number }) => line.sku === 'E2E-GIFT')).toBe(true);
    expect((await product())!.variants[0].inventory.quantity).toBe(before - 1);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'پرداخت موفق بود' })).toBeVisible();
    expect((await product())!.variants[0].inventory.quantity).toBe(before - 1);
    expect(await db.collection('payment_transactions').countDocuments({ invoiceId })).toBe(1);
  } finally { await dbClient.close(); }
});

test('administrator saves versioned refund policies through the panel', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  expect((await page.goto('/admin/zibal-refunds'))?.status()).toBe(200);
  await page.getByRole('combobox', { name: 'سیاست بازپرداخت هزینه ارسال' }).click();
  await page.getByRole('option', { name: 'فقط همراه بازپرداخت کامل مبلغ سفارش' }).click();
  await page.getByRole('combobox', { name: 'بازگشت هدایای فیزیکی' }).click();
  await page.getByRole('option', { name: 'تحویل همه هدایا به انبار پیش از بازپرداخت کامل' }).click();
  await page.getByRole('combobox', { name: 'بازگرداندن سهم استفاده از کد تخفیف' }).click();
  await page.getByRole('option', { name: 'پس از تأیید بازپرداخت کامل وجه' }).click();
  await page.getByRole('button', { name: 'ذخیره سیاست' }).click();
  await expect(page.getByText('سیاست برای سفارش‌های جدید ذخیره شد.')).toBeVisible();
  const response = await context.request.get('/api/admin/refund-policy');
  expect((await response.json()).policy).toMatchObject({
    shippingRefund: 'full_order_only', giftReturn: 'require_received', couponRestore: 'full_refund',
  });
});

import { test, expect, type BrowserContext } from '@playwright/test';
import jwt from 'jsonwebtoken';
import { MongoClient, ObjectId } from 'mongodb';
import { createHash, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import fixture from './fixtures.json';
import yalda from '../src/campaigns/__fixtures__/yalda.json';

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
  return id;
}

test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
});

test('cart typography is styled before client JavaScript loads', async ({ page }) => {
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, route => route.abort());
  await page.goto('/cart');
  const heading = page.getByRole('heading', { name: 'سبد خرید', exact: true });
  await expect(heading).toHaveCSS('font-size', '20px');
  await expect(heading).toHaveCSS('margin-top', '0px');
  await expect(page.locator('.teb-announcement__content')).toHaveCSS('direction', 'rtl');
  await expect(page.getByRole('contentinfo')).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) < 900) {
    await expect(page.locator('.teb-mobile-header__row')).toHaveCSS('padding-left', '8px');
    await expect(page.locator('.teb-cart-container')).toHaveCSS('padding-left', '16px');
  }
});

test('public feeds pair campaign prices with the matching variant original', async ({ request }) => {
  const azkivam = await request.get('/api/azkivam/products');
  expect(azkivam.ok()).toBe(true);
  const azkivamProduct = (await azkivam.json()).products.find((p: { ads_id: string }) => p.ads_id === fixture.giftProduct);
  expect(azkivamProduct).toMatchObject({ total_price: 150, price_before_discount: 200, availability: 'instock' });
  const torob = await request.get('/api/torob/products');
  expect(torob.ok()).toBe(true);
  const torobProduct = (await torob.json()).products.find((p: { product_id: string }) => p.product_id === fixture.giftProduct);
  expect(torobProduct).toMatchObject({ price: 150, old_price: 200, availability: 'instock' });
});

test('product details, favorite cards and cart lines show the public campaign price', async ({ page, context, baseURL }) => {
  const owner = await authenticate(context, 'customer', baseURL!);
  await page.goto('/product/e2e-gift');
  await expect(page.locator('meta[name="product_price"]')).toHaveAttribute('content', '150');
  await expect(page.getByText('۱۵۰ تومان', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('۲۰۰ تومان', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'افزودن به علاقه‌مندی‌ها · محصول هدیه آزمایشی' }).click();
  await expect.poll(async () => {
    const response = await context.request.get('/api/favorites', { headers: { 'x-favorites-owner': owner } });
    return (await response.json()).ids;
  }).toContain(fixture.giftProduct);
  await page.goto('/favorites');
  const card = page.getByRole('article').filter({ hasText: 'محصول هدیه آزمایشی' });
  await expect(card.getByText('۱۵۰', { exact: true })).toBeVisible();
  await expect(card.getByText('۲۰۰', { exact: true })).toBeVisible();
  await page.goto('/product/e2e-gift?variantId=' + fixture.giftVariant);
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await expect.poll(async () => {
    const response = await context.request.get('/api/account/cart', { headers: { 'x-cart-owner': owner } });
    return (await response.json()).cart.lines.map((line: { variantId: string }) => line.variantId);
  }).toContain(fixture.giftVariant);
  await page.goto('/cart');
  await page.getByRole('button', { name: 'ادامه به نشانی و پرداخت' }).first().click();
  await page.getByLabel('کد پستی *').fill('1234567890');
  await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
    page.getByRole('button', { name: /ارسال آزمایشی/ }),
  ).first().click();
  await expect(page.getByText('صرفه‌جویی کالا', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: '۲۵۰ تومان' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'ویرایش سبد' }).click();
  await expect(page.getByText('۱۵۰ تومان', { exact: true }).first()).toBeVisible();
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

test('customers can return from checkout and restore removed cart items', async ({ page }) => {
  await page.goto('/product/' + fixture.slug);
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await page.goto('/cart');
  await page.getByRole('button', { name: 'ادامه به نشانی و پرداخت' }).click();
  await expect(page.getByText('مرور کالاهای سفارش')).toBeVisible();
  await page.getByRole('button', { name: 'ویرایش سبد' }).click();
  await page.getByRole('button', { name: 'حذف ' + fixture.title, exact: true }).click();
  await page.getByRole('button', { name: 'بازگرداندن' }).click();
  await expect(page.getByText(fixture.title, { exact: true }).first()).toBeVisible();
});

test('cart and store keep their mobile gutters after hydration', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, selector] of [
    ['/cart', '.teb-cart-container'],
    ['/store', '.teb-store-container'],
  ]) {
    await page.goto(path);
    const containers = page.locator(selector);
    // Each of these routes has one container after streamed markup is settled.
    await expect(containers).toHaveCount(1);
    for (const container of await containers.all()) {
      await expect(container).toBeVisible();
      await expect(container).toHaveCSS('padding-left', '16px');
      await expect(container).toHaveCSS('padding-right', '16px');
    }
  }
});

test('the payment trust badge loads when the footer approaches the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto('/product/' + fixture.slug);
  const badge = page.locator('#zibal');
  await expect(badge).not.toBeInViewport();
  await expect(page.locator('#zibal-trust-script')).toHaveCount(0);
  await badge.scrollIntoViewIfNeeded();
  await expect(page.locator('#zibal-trust-script')).toHaveCount(1);
});

test('account profile remains available when opened on desktop', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await authenticate(context, 'customer', baseURL!);
  await page.goto('/');
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  await page.getByText('ویرایش پروفایل', { exact: true }).click();
  await expect(page.getByLabel('نام خانوادگی')).toBeVisible();
  await page.getByRole('button', { name: 'بستن پنل حساب کاربری' }).click();
  await expect(page.getByText('ویرایش پروفایل', { exact: true })).not.toBeVisible();
});

test('guest cart merges into the account and stays private across sessions', async ({ page, context, browser, baseURL }) => {
  await page.goto('/product/' + fixture.slug);
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('app:cart:v1') ?? '')).toContain(fixture.title);
  await page.evaluate(() => {
    const cart = JSON.parse(localStorage.getItem('app:cart:v1')!);
    cart.address = { fname: 'قدیمی', lname: 'آزمایشی', phone: '09120000000' };
    localStorage.setItem('app:cart:v1', JSON.stringify(cart));
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('app:cart:v1') ?? '{}').address)).toBeUndefined();
  const owner = await authenticate(context, 'customer', baseURL!);
  const merged = page.waitForResponse(response => response.url().endsWith('/api/account/cart') &&
    response.request().method() === 'POST' && response.status() === 200);
  await page.goto('/cart');
  const response = await merged;
  expect((await response.json()).cart.lines).toMatchObject([{ variantId: fixture.variant, qty: 1 }]);
  await expect(page.getByText(fixture.title, { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('app:cart:v1'))).toBeNull();
  const anotherDevice = await browser.newContext({ baseURL });
  try {
    await anotherDevice.addCookies(await context.cookies());
    const otherPage = await anotherDevice.newPage();
    await otherPage.goto('/cart');
    await expect(otherPage.getByText(fixture.title, { exact: true }).first()).toBeVisible();
    const otherOwner = await authenticate(anotherDevice, 'customer', baseURL!);
    expect(otherOwner).not.toBe(owner);
    const loaded = otherPage.waitForResponse(response => response.url().endsWith('/api/account/cart') &&
      response.request().method() === 'GET' && response.status() === 200);
    await otherPage.reload();
    expect((await (await loaded).json()).cart.lines).toEqual([]);
    await expect(otherPage.getByText('سبد خرید شما خالی است', { exact: true })).toBeVisible();
    expect((await anotherDevice.request.get('/api/account/cart', { headers: { 'x-cart-owner': owner } })).status()).toBe(401);
  } finally { await anotherDevice.close(); }
});

test('favorites show current campaign prices and merge into the account', async ({ page, context, baseURL }) => {
  await page.goto('/product/e2e-gift');
  await page.getByRole('button', { name: 'افزودن به علاقه‌مندی‌ها · محصول هدیه آزمایشی' }).click();
  await page.goto('/favorites');
  await expect(page.getByText(/جشنواره از ۱۵۰ تومان/)).toBeVisible();
  const owner = await authenticate(context, 'customer', baseURL!);
  await page.reload();
  await expect(page.getByText(/جشنواره از ۱۵۰ تومان/)).toBeVisible();
  await expect.poll(async () => {
    const response = await context.request.get('/api/favorites', { headers: { 'x-favorites-owner': owner } });
    return (await response.json()).ids;
  }).toContain(fixture.giftProduct);
  const other = await authenticate(context, 'customer', baseURL!);
  expect((await context.request.get('/api/favorites', { headers: { 'x-favorites-owner': owner } })).status()).toBe(401);
  expect((await (await context.request.get('/api/favorites', { headers: { 'x-favorites-owner': other } })).json()).ids).toEqual([]);
  await page.reload();
  await expect(page.getByText('هنوز محصولی ذخیره نکرده‌اید.')).toBeVisible();
});

test('administrator previews a fortune and downloads its image without issuing a reward', async ({ page, context, baseURL }, testInfo) => {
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
  const giftHeading = page.locator('#yalda-gift-result h2');
  await expect(giftHeading).toBeFocused();
  await expect(page.getByRole('region', { name: (await giftHeading.textContent())! })).toBeVisible();
  const opened = page.locator('img[src*="yalda-gift-open"]');
  await expect.poll(() => opened.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  if (process.env.E2E_CAPTURE_DIR) {
    await page.getByRole('heading', { name: 'پیشنهادهای یلدایی' }).locator('..').locator('..')
      .screenshot({ path: process.env.E2E_CAPTURE_DIR + '/yalda-gift-art-' + testInfo.project.name + '.png', animations: 'disabled' });
  }
});

test('customer cannot read policy settings', async ({ context, baseURL }) => {
  await authenticate(context, 'customer', baseURL!);
  expect((await context.request.get('/api/admin/refund-policy')).status()).toBe(403);
});

test('customer selects and confirms a physical gift in the real cart', async ({ page, context, baseURL }) => {
  const owner = await authenticate(context, 'customer', baseURL!);
  await page.goto('/product/' + fixture.slug);
  await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
  await page.goto('/cart?campaign=e2e');
  await page.getByRole('button', { name: 'ادامه به نشانی و پرداخت' }).first().click();
  await page.getByLabel('کد پستی *').fill('1234567890');
  await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
    page.getByRole('button', { name: /ارسال آزمایشی/ }),
  ).first().click();
  const dialog = page.getByRole('dialog', { name: 'انتخاب هدایا و مزایا' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  const variant = dialog.getByLabel('تنوع هدیه');
  await variant.selectOption({ label: 'رنگ: سبز · E2E-GIFT-ALT' });
  await expect(dialog.getByText('رنگ: سبز', { exact: true })).toBeVisible();
  await dialog.getByText('مقایسه گزینه‌ها').click();
  await expect(dialog.getByRole('table')).toBeVisible();
  await variant.selectOption({ label: 'رنگ: قرمز · E2E-GIFT' });
  await dialog.getByRole('button', { name: 'انتخاب', exact: true }).click();
  await dialog.getByRole('button', { name: 'تأیید', exact: true }).click();
  await dialog.getByRole('button', { name: 'بستن', exact: true }).click();
  await expect(page.getByText(/هدیه · محصول هدیه آزمایشی/)).toBeVisible();
  await expect.poll(async () => {
    const response = await context.request.get('/api/account/cart', { headers: { 'x-cart-owner': owner } });
    return (await response.json()).cart.campaignSelection?.ids ?? [];
  }).toHaveLength(1);
  await page.reload();
  await page.getByRole('button', { name: 'ادامه به نشانی و پرداخت' }).first().click();
  await page.getByLabel('کد پستی *').fill('1234567890');
  await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
    page.getByRole('button', { name: /ارسال آزمایشی/ }),
  ).first().click();
  await expect(page.getByText(/هدیه · محصول هدیه آزمایشی/)).toBeVisible({ timeout: 20_000 });
});

test('checkout verifies the local Zibal fixture once and preserves the paid gift order', async ({ page, context, baseURL }) => {
  const owner = await authenticate(context, 'customer', baseURL!);
  const dbClient = await MongoClient.connect(process.env.E2E_MONGO_URI!);
  try {
    const db = dbClient.db();
    const product = () => db.collection('products').findOne({ _id: new ObjectId(fixture.product) });
    const before = (await product())!.variants[0].inventory.quantity;
    const giftProduct = () => db.collection('products').findOne({ _id: new ObjectId(fixture.giftProduct) });
    const giftBefore = (await giftProduct())!.variants.map((variant: { inventory: { quantity: number } }) => variant.inventory.quantity);
    await page.goto('/product/' + fixture.slug);
    await page.getByRole('button', { name: 'افزودن به سبد خرید' }).first().click();
    await page.goto('/cart?campaign=e2e');
    await page.getByRole('button', { name: 'ادامه به نشانی و پرداخت' }).first().click();
    await page.getByLabel('کد پستی *').fill('1234567890');
    await page.getByRole('radio', { name: /ارسال آزمایشی/ }).or(
      page.getByRole('button', { name: /ارسال آزمایشی/ }),
    ).first().click();
    const dialog = page.getByRole('dialog', { name: 'انتخاب هدایا و مزایا' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await dialog.getByLabel('تنوع هدیه').selectOption({ label: 'رنگ: سبز · E2E-GIFT-ALT' });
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
    if (!invoice) throw new Error('Test invoice disappeared after payment verification');
    expect(invoice?.status).toBe('paid');
    expect(payment).toMatchObject({ status: 'paid', gateway: 'zibal' });
    expect(invoice?.lines.some((line: { sku: string; unitPrice: number }) => line.sku === 'E2E-GIFT-ALT')).toBe(true);
    const detail = await context.request.get('/api/invoices/' + invoiceId);
    expect(detail.ok()).toBe(true);
    const displayed = (await detail.json()).data;
    expect(displayed.campaignLineAmounts).toHaveLength(displayed.lines.length);
    expect(displayed.campaignLineAmounts.reduce((sum: number, value: number) => sum + value, 0))
      .toBe(displayed.grandTotal - displayed.shippingTotal);
    expect(displayed.campaignLineAmounts.at(-1)).toBe(0);
    expect((await product())!.variants[0].inventory.quantity).toBe(before - 1);
    expect((await giftProduct())!.variants.map((variant: { inventory: { quantity: number } }) => variant.inventory.quantity))
      .toEqual([giftBefore[0], giftBefore[1] - 1]);
    await expect.poll(async () => {
      const response = await context.request.get('/api/account/cart', { headers: { 'x-cart-owner': owner } });
      return (await response.json()).cart.lines.length;
    }).toBe(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'پرداخت موفق بود' })).toBeVisible();
    expect((await product())!.variants[0].inventory.quantity).toBe(before - 1);
    expect((await giftProduct())!.variants.map((variant: { inventory: { quantity: number } }) => variant.inventory.quantity))
      .toEqual([giftBefore[0], giftBefore[1] - 1]);
    expect(await db.collection('payment_transactions').countDocuments({ invoiceId })).toBe(1);

    const paidLineAmount = displayed.campaignLineAmounts.find((value: number) => value > 0);
    expect(paidLineAmount).toBeGreaterThan(0);
    const paidLineAmountFa = paidLineAmount.toLocaleString('fa-IR');
    await page.goto('/orders');
    await expect(page.getByText(String(invoice.number), { exact: true }).first()).toBeVisible();
    await expect(page.locator('body')).toContainText(paidLineAmountFa);

    await authenticate(context, 'admin', baseURL!);
    await page.goto('/admin/orders/' + invoiceId);
    await expect(page.getByRole('button', { name: 'پرینت فاکتور' })).toBeVisible();
    await expect(page.locator('body')).toContainText(paidLineAmountFa);
    await expect(page.locator('body')).toContainText('مبلغ قابل پرداخت');
  } finally { await dbClient.close(); }
});

test('administrator saves versioned refund policies through the panel', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  expect((await page.goto('/admin/zibal-refunds'))?.status()).toBe(200);
  await page.getByRole('combobox', { name: 'روش محاسبه و کنترل مبلغ' }).click();
  await page.getByRole('option', { name: 'محدود کردن بازپرداخت هر قلم به مقدار تحویل‌شده' }).click();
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
    method: 'received_value', shippingRefund: 'full_order_only', giftReturn: 'require_received', couponRestore: 'full_refund',
  });
});

test('administrator sees paid product amounts and refunds in campaign reports', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  const slug = 'report_' + randomInt(1_000_000_000), pool = slug + '_1';
  await page.goto('/admin/campaigns');
  await page.getByLabel('نام', { exact: true }).fill('گزارش آزمایشی');
  await page.getByLabel('شناسه لاتین').fill(slug);
  await page.getByLabel('پیام اصلی').fill('گزارش آزمایشی');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/admin/campaigns') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ذخیره پیش‌نویس' }).click();
  expect((await saved).status()).toBe(200);
  const client = await MongoClient.connect(process.env.E2E_MONGO_URI!);
  try {
    const db = client.db(), order = new ObjectId(), customer = new ObjectId(), created = new Date();
    await db.collection<{ _id: string; [key: string]: unknown }>('campaign_pools').insertOne({ _id: pool, version: 1, enabled: false,
      remaining: 0, held: 0, consumed: 0, checkout: {}, data: { slug } });
    await db.collection('invoices').insertOne({ _id: order, userId: customer, status: 'paid', paidAt: created,
      subtotal: 200, grandTotal: 140, shippingTotal: 20, discountTotal: 80,
      lines: [{ sku: 'REPORT-A', title: 'کالای اول', lineTotal: 100 }, { sku: 'REPORT-B', title: 'کالای دوم', lineTotal: 100 }],
      campaignSnapshot: { pool, version: 1, productSavings: 50, savings: 80, shippingSavings: 0, gifts: [],
        items: [{ original: 100, saving: 50, sku: 'REPORT-A' }, { original: 100, saving: 0, sku: 'REPORT-B' }] } });
    await db.collection('campaign_ledger').insertOne({ pool, version: 1, order: String(order), account: String(customer),
      status: 'redeemed', created, refunded: 30, allocated: { 0: 10, 1: 20 }, quote: { payable: 140, cost: 0 } });
  } finally { await client.close(); }
  await page.getByRole('button', { name: 'بررسی آمادگی و گزارش' }).click();
  await page.getByRole('button', { name: 'دریافت گزارش', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'فروش بر اساس روز پرداخت' })).toBeVisible();
  const paymentDay = page.getByRole('row').filter({ hasText: '۱۴۰' }).last();
  await expect(paymentDay).toContainText('۱۴۰');
  const row = page.getByRole('row').filter({ hasText: 'REPORT-A' });
  await expect(row).toContainText('۴۰');
  await expect(row).toContainText('۳۰');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'خروجی CSV کالا و هدیه' }).click();
  expect((await download).suggestedFilename()).toContain('-products.csv');
});

test('administrator saves customer targeting in a draft without publishing', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  const slug = 'target_' + randomInt(1_000_000_000);
  await page.goto('/admin/campaigns');
  await page.getByLabel('نام', { exact: true }).fill('آزمون محدودیت');
  await page.getByLabel('شناسه لاتین').fill(slug);
  await page.getByLabel('پیام اصلی').fill('آزمون محدودیت');
  await page.getByText('محدودیت مشتری و سبد', { exact: true }).click();
  await page.getByLabel('دارای سفارش پرداخت‌شده یا بازپرداخت‌شده قبلی').check();
  const saved = page.waitForResponse(r => r.url().endsWith('/api/admin/campaigns') &&
    r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ذخیره پیش‌نویس' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  expect((await response.json()).result).toMatchObject({
    operation: 'save', data: { slug, targeting: { cohorts: ['returning'], accounts: [], skus: [], categories: [] } },
  });
  expect((await context.request.get('/api/admin/campaigns/target-options?type=accounts&q=مشتری')).status()).toBe(200);
});

test('administrator saves a nested formula without publishing', async ({ page, context, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  await page.goto('/admin/campaigns');
  await page.getByLabel('نام', { exact: true }).fill('آزمون فرمول');
  await page.getByLabel('شناسه لاتین').fill('formula_' + randomInt(1_000_000_000));
  await page.getByLabel('پیام اصلی').fill('آزمون فرمول');
  await page.getByLabel('روش انتخاب گروه جدید').selectOption('first');
  await page.getByRole('button', { name: 'افزودن گروه' }).click();
  await page.getByRole('button', { name: 'افزودن قانون' }).click();
  await page.getByLabel('عنوان یا پیام').fill('قانون آزمون');
  await page.getByRole('button', { name: 'افزودن شرط' }).click();
  await page.getByLabel('فرمول چندمرحله‌ای').check();
  const root = page.getByRole('group', { name: 'جزء فرمول' }).first();
  await root.getByLabel('نوع جزء').first().selectOption('multiply');
  await root.getByRole('combobox', { name: 'متغیر', exact: true }).selectOption('quantity');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/admin/campaigns') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ذخیره پیش‌نویس' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  const revision = (await response.json()).result;
  expect(revision.operation).toBe('save');
  expect(revision.data.groups[0].rules[0].conditions[0].formula).toEqual({
    kind: 'multiply', left: { kind: 'field', field: 'quantity' }, right: { kind: 'number', value: 1 },
  });
});

test('administrator saves conditional workflow routes from the map', async ({ page, context, baseURL }, testInfo) => {
  await authenticate(context, 'admin', baseURL!);
  await page.goto('/admin/campaigns');
  await page.getByLabel('نام', { exact: true }).fill('آزمون مسیر');
  await page.getByLabel('شناسه لاتین').fill('route_' + randomInt(1_000_000_000));
  await page.getByLabel('پیام اصلی').fill('آزمون مسیر');
  await page.getByLabel('روش انتخاب گروه جدید').selectOption('first');
  await page.getByRole('button', { name: 'افزودن گروه' }).click();
  await page.getByLabel('نام گروه').first().fill('گروه اول');
  await page.getByRole('button', { name: 'افزودن گروه' }).click();
  await page.getByLabel('نام گروه').last().fill('گروه دوم');
  await page.getByRole('button', { name: 'افزودن قانون' }).first().click();
  await page.getByLabel('عنوان یا پیام').fill('قانون اول');
  await page.getByRole('button', { name: 'نمایش نقشه' }).click();
  await page.getByRole('button', { name: 'اتصال مسیر گروه‌ها' }).click();
  const firstGroup = page.getByRole('button', { name: /1 · گروه اول/ });
  const secondGroup = page.getByRole('button', { name: /2 · گروه دوم/ });
  if (testInfo.project.name === 'mobile') {
    await firstGroup.click();
    await secondGroup.click();
  } else {
    await firstGroup.dragTo(secondGroup);
  }
  const routes = page.getByRole('region', { name: 'مسیرهای گردش کار' });
  await routes.getByRole('button', { name: 'افزودن شرط مسیر' }).click();
  await routes.getByRole('combobox', { name: 'مقصد مسیر' }).first().selectOption('');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/admin/campaigns') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ذخیره پیش‌نویس' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  const { result } = await response.json();
  const [first, second] = result.data.groups;
  expect(result.data.transitions).toEqual([
    { from: first.id, to: null, when: 'selected', rule: first.rules[0].id },
    { from: first.id, to: second.id, when: 'always' },
  ]);
});

test('store and Yalda layouts fit the requested viewport widths with reduced motion', async ({ page, context, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'The width sweep runs once.');
  test.setTimeout(120_000);
  await authenticate(context, 'admin', baseURL!);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/cart', '/yalda']) {
      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.status(), path + ' at ' + width).toBe(200);
      await expect(page.locator('main').first()).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        width: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      expect(dimensions.documentWidth, path + ' at ' + width).toBeLessThanOrEqual(dimensions.width);
    }
  }
});

test('search form preserves filters and updates the displayed query', async ({ page }) => {
  await page.goto('/blog?sort=recent');
  const search = page.getByRole('textbox', { name: 'جستجوی محصول' });
  await search.fill('نعناع');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/blog\?.*q=.*sort=recent|\/blog\?.*sort=recent.*q=/);
  await expect(search).toHaveValue('نعناع');
  await expect(page.getByText('راهنمای نعناع آزمایشی', { exact: true }).first()).toBeVisible();
  await search.fill('');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/blog\?sort=recent$/);
});

test('administrator previews a generic event terms and FAQ draft without publishing', async ({ page, context, browser, baseURL }) => {
  await authenticate(context, 'admin', baseURL!);
  const slug = 'info_' + randomInt(1_000_000_000);
  await page.goto('/admin/campaigns');
  await page.getByRole('button', { name: 'جشنواره جدید' }).click();
  await page.getByLabel('نام', { exact: true }).fill('رویداد آزمایشی');
  await page.getByLabel('شناسه لاتین').fill(slug);
  await page.getByLabel('پیام اصلی').fill('متن آزمایشی رویداد');
  await page.getByText('شرایط و پرسش‌های متداول صفحه جشنواره', { exact: true }).click();
  await page.getByRole('button', { name: 'افزودن بند' }).click();
  await page.getByLabel('بند 1').fill('شرط آزمایشی');
  await page.getByRole('button', { name: 'افزودن پرسش' }).click();
  await page.getByLabel('پرسش 1').fill('پرسش آزمایشی');
  await page.getByLabel('پاسخ 1').fill('پاسخ آزمایشی');
  const saved = page.waitForResponse(r => r.url().endsWith('/api/admin/campaigns') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'ذخیره پیش‌نویس' }).click();
  const response = await saved;
  expect(response.status()).toBe(200);
  const revision = (await response.json()).result;
  expect(revision.operation).toBe('save');
  const previewPath = `/events/${slug}?version=${revision.version}`;
  expect((await page.goto(previewPath))?.status()).toBe(200);
  await expect(page.getByRole('article').getByText('پیش‌نمایش خصوصی نسخه ذخیره‌شده')).toBeVisible();
  await expect(page.getByText('شرط آزمایشی').filter({ visible: true }).first()).toBeVisible();
  await page.getByRole('region', { name: 'پرسش‌های متداول' }).locator('summary').click();
  await expect(page.getByRole('region', { name: 'پرسش‌های متداول' }).getByRole('paragraph')).toHaveText('پاسخ آزمایشی');
  await expect(page.getByRole('button', { name: 'اشتراک‌گذاری جشنواره' })).toHaveCount(0);
  const guest = await browser.newContext({ baseURL });
  try {
    const anonymousPreview = await guest.request.get(previewPath, { headers: { cookie: '' } });
    const anonymousHtml = await anonymousPreview.text();
    expect(anonymousPreview.status()).toBe(404);
    expect(anonymousHtml).not.toContain('رویداد آزمایشی');
  } finally {
    await guest.close();
  }
});

test('login dialog loads on demand and can be closed and reopened', async ({ page }) => {
  await page.goto('/');
  const entry = page.getByRole('button', { name: /^ورود(?:$| یا ثبت‌نام)/ }).first();
  await entry.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('شماره همراه')).toBeVisible();
  await dialog.getByRole('button', { name: 'بستن' }).click();
  await expect(dialog).toBeHidden();
  await entry.click();
  await expect(dialog.getByLabel('شماره همراه')).toBeVisible();
});

test('guest fortune survives login and unlocks only the authenticated account', async ({ page, context }) => {
  const client = await MongoClient.connect(process.env.E2E_MONGO_URI!);
  const db = client.db();
  const pool = 'yalda_' + randomInt(1_000_000_000);
  const phone = '+98912' + String(randomInt(0, 10_000_000)).padStart(7, '0');
  const account = new ObjectId();
  const now = Date.now();
  try {
    const readings = db.collection('campaign_fortune_readings');
    await readings.createIndex({ pool: 1, claimedBy: 1 }, { name: 'fortune_account_once', unique: true,
      partialFilterExpression: { claimedBy: { $type: 'string' } } });
    await readings.createIndex({ expiresAt: 1 }, { name: 'fortune_reading_expiry', expireAfterSeconds: 0 });
    const poems = JSON.parse(readFileSync('src/campaigns/hafez.json', 'utf8'));
    const fingerprint = createHash('sha256').update(JSON.stringify(poems)).digest('hex');
    await db.collection('campaign_publication_settings').updateOne({ _id: 'hafez' as never },
      { $setOnInsert: { approved: true, fingerprint, edition: 'isolated test', reference: 'test fixture', version: 1 } },
      { upsert: true });
    await db.collection('campaign_pools').insertOne({ _id: pool as never, version: 1, enabled: true,
      remaining: 1000, held: 0, consumed: 0, stock: {}, timeoutMs: 60000,
      checkout: { catalog: false, priority: 1, coupons: 'after', limit: null, actor: 'test', updated: new Date() },
      data: { schema: 1, ...yalda, requireFortune: true, start: new Date(now - 60000).toISOString(),
        end: new Date(now + 3600000).toISOString(), prices: [], freight: null, groups: [], scenarios: [] } });
    await db.collection('users').insertOne({ _id: account, phone, roles: ['customer'], fname: 'آزمایشی' });
    await db.collection('logincodes').insertOne({ phone, code: '4826', attempts: 0, expiresAt: new Date(now + 300000) });
    // The SMS delivery is isolated. Verification uses the real application endpoint.
    await context.route('**/api/auth/request-code', route => route.fulfill({ json: { ok: true } }));
    expect((await page.goto('/yalda'))?.status()).toBe(200);
    await page.getByRole('button', { name: 'نیت کردم، فالم را بگیر' }).click();
    await expect(page.getByRole('heading', { name: /غزل شماره/ })).toBeVisible();
    expect((await context.request.post('/api/campaigns/yalda/claim')).status()).toBe(401);
    await page.getByRole('button', { name: 'هدیه‌ام را باز کن' }).click();
    await page.getByRole('button', { name: 'ورود برای بررسی هدایا' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('شماره همراه').fill(phone);
    await dialog.getByRole('button', { name: 'ارسال کد پیامکی' }).click();
    for (const [i, digit] of [...'4826'].entries())
      await dialog.getByLabel('رقم ' + (i + 1)).fill(digit);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: /غزل شماره/ })).toBeVisible();
    await page.getByRole('button', { name: 'بررسی هدایا در سبد خرید' }).click();
    await expect(page).toHaveURL(/\/cart\?campaign=yalda/);
    expect(await readings.countDocuments({ pool, claimedBy: String(account) })).toBe(1);
    expect((await context.request.post('/api/campaigns/yalda/claim')).status()).toBe(200);
    expect(await readings.countDocuments({ pool, claimedBy: String(account) })).toBe(1);
  } finally {
    await db.collection('campaign_pools').updateOne({ _id: pool as never }, { $set: { enabled: false } });
    await client.close();
  }
});

test('administrators edit a private poetry draft without publishing it', async ({ page, context, baseURL }) => {
  expect((await context.request.get('/api/admin/campaigns/poetry-corpus')).status()).toBe(401);
  await authenticate(context, 'admin', baseURL!);
  const endpoint = '/api/admin/campaigns/poetry-corpus';
  const original = await (await context.request.get(endpoint)).json();
  await page.goto('/admin/campaigns');
  await page.getByText('مدیریت متن و نسخه مجموعه حافظ', { exact: true }).click();
  const edition = page.getByLabel('نام نسخه', { exact: true });
  await expect(edition).toBeVisible();
  await edition.fill(original.corpus.edition + ' آزمایشی');
  await page.getByRole('group', { name: 'پیش‌نویس مجموعه' })
    .getByRole('button', { name: 'ذخیره پیش‌نویس', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'پیش‌نویس ذخیره شد' })).toBeVisible();
  const saved = await (await context.request.get(endpoint)).json();
  expect(saved.version).toBe(original.version + 1);
  expect(saved.activeFingerprint).toBe(original.activeFingerprint);
  expect(saved.corpus.edition).toBe(original.corpus.edition + ' آزمایشی');
});

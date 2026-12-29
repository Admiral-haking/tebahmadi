import { NextRequest } from 'next/server';
import { Types } from 'mongoose';
import type { AssistantMcpAction, AssistantOperation } from './contracts';
import { publicCampaignSummary, publicOrderSummary, tapinRecipientFromAddressSnapshot,
  tapinRecipientSnapshotFingerprint } from './operations-core';
import { connectMongoose } from '@/lib/mongoose';
import ProductModel from '@/catalog/models/Product';
import { InvoiceModel } from '@/orders/models/Invoice';
import { listVersions, readVersion } from '@/campaigns/store';
import { updateInvoiceProgress } from '@/orders/services/invoiceService';
import { getTapinOrder } from '@/services/tapin/orders';
import { persistTapinStatus } from '@/services/tapin/persist-status';
import { advanceTapinInvoiceProgress } from '@/services/tapin/sync';
import { tapinStatusLabel } from '@/services/tapin/statuses';
import { toCampaignDefinition } from '@/campaigns/brief';
import { previewCampaign } from '@/campaigns/preview';
import { definition } from '@/campaigns/definition';
import { evaluate } from '@/campaigns/evaluate';

export type AssistantOperationResult = { ok: true; summaryFa: string; details?: Record<string, unknown> } | { ok: false; summaryFa: string };

export async function bindAssistantAddressSnapshot(operation: AssistantOperation): Promise<AssistantOperation> {
  if (operation.type !== 'tapin.register' && operation.type !== 'tapin.edit') return operation;
  await connectMongoose();
  const invoice = await InvoiceModel.findById(operation.invoiceId).select('addressSnapshot').lean();
  if (!tapinRecipientFromAddressSnapshot(invoice?.addressSnapshot)) {
    throw new Error('assistant_address_snapshot_invalid');
  }
  return { ...operation, expectedAddressHash: tapinRecipientSnapshotFingerprint(invoice?.addressSnapshot) };
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function internalRequest(request: NextRequest, path: string, method: 'POST' | 'PATCH' | 'PUT', body: unknown) {
  const headers = new Headers({
    'content-type': 'application/json',
    'sec-fetch-site': 'same-origin',
  });
  const cookie = request.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  const url = new URL(path, request.nextUrl.origin);
  return new NextRequest(url, { method, headers, body: JSON.stringify(body), cache: 'no-store' });
}

async function invoke(request: NextRequest, path: string, method: 'POST' | 'PATCH' | 'PUT', body: unknown,
  handler: (request: NextRequest, context: { params: Promise<{ id: string; invoiceId: string }> }) => Promise<Response>,
  params?: { id: string; invoiceId: string }): Promise<AssistantOperationResult> {
  try {
    const response = await handler(internalRequest(request, path, method, body), {
      params: Promise.resolve(params ?? { id: '', invoiceId: '' }),
    });
    if (!response.ok) return { ok: false, summaryFa: response.status === 409
      ? 'داده با وضعیت فعلی تغییر کرده است؛ اطلاعات را دوباره بررسی کنید.'
      : 'عملیات انجام نشد؛ جزئیات را در پنل همان بخش بررسی کنید.' };
    const readBack = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!readBack || !['result', 'product', 'data'].some((key) => key in readBack)) {
      return { ok: false, summaryFa: 'درخواست پاسخ بازخوانی‌شده نداشت؛ نتیجه را در پنل همان بخش بررسی کنید و عملیات را تکرار نکنید.' };
    }
    return { ok: true, summaryFa: 'تغییر با موفقیت ثبت شد.' };
  } catch {
    return { ok: false, summaryFa: 'نتیجهٔ عملیات قطعی نیست؛ وضعیت را در پنل بررسی کنید و آن را دوباره اجرا نکنید.' };
  }
}

export async function executeAssistantOperation(
  request: NextRequest,
  operation: AssistantOperation,
): Promise<AssistantOperationResult> {
  if (operation.type === 'campaign.saveBrief') {
    const route = await import('@/app/api/admin/campaigns/route');
    return invoke(request, '/api/admin/campaigns', 'POST', {
      operation: 'save', expected: operation.expected, data: toCampaignDefinition(operation.brief),
    }, route.POST);
  }
  if (operation.type === 'campaign.save') {
    const route = await import('@/app/api/admin/campaigns/route');
    return invoke(request, '/api/admin/campaigns', 'POST', {
      operation: 'save', expected: operation.expected, data: operation.data,
    }, route.POST);
  }
  if (operation.type === 'campaign.enable' || operation.type === 'campaign.stop') {
    const route = await import('@/app/api/admin/campaigns/checkout/route');
    const body = operation.type === 'campaign.stop'
      ? { operation: 'stop', slug: operation.slug, version: operation.version }
      : { operation: 'enable', slug: operation.slug, version: operation.version, ...operation.config };
    return invoke(request, '/api/admin/campaigns/checkout', 'POST', body, route.POST);
  }
  if (operation.type === 'product.create') {
    const route = await import('@/app/api/catalog/products/route');
    return invoke(request, '/api/catalog/products', 'POST', operation.payload, route.POST);
  }
  if (operation.type === 'product.update') {
    const route = await import('@/app/api/catalog/products/[id]/route');
    return invoke(request, `/api/catalog/products/${operation.productId}`, 'PATCH', {
      ...operation.payload, assistantExpectedUpdatedAt: operation.expectedUpdatedAt,
    },
      route.PATCH, { id: operation.productId, invoiceId: operation.productId });
  }
  if (operation.type === 'order.progress') {
    try {
      await connectMongoose();
      const result = await updateInvoiceProgress(operation.invoiceId, operation.progress,
        operation.trackingCode ? { trackingCode: operation.trackingCode } : undefined);
      if (!result.ok) return { ok: false, summaryFa: `تغییر مرحله انجام نشد (${result.reason}). سفارش را در پنل بررسی کنید.` };
      if (result.invoice.progress?.current !== operation.progress ||
          (operation.trackingCode && result.invoice.progress?.packagedPostedTrackingNumber !== operation.trackingCode)) {
        return { ok: false, summaryFa: 'ذخیره انجام شد اما بازخوانی مرحله با درخواست برابر نیست؛ سفارش را در پنل بررسی کنید و عملیات را تکرار نکنید.' };
      }
      return { ok: true, summaryFa: 'مرحلهٔ انجام سفارش از فاکتور ذخیره‌شده بازخوانی و تأیید شد.' };
    } catch {
      return { ok: false, summaryFa: 'نتیجهٔ تغییر مرحله قطعی نیست؛ سفارش را در پنل بررسی کنید و طرح را دوباره اجرا نکنید.' };
    }
  }
  if (operation.type === 'tapin.register' || operation.type === 'tapin.edit' || operation.type === 'tapin.status') {
    if (operation.type === 'tapin.register') {
      if (!operation.expectedAddressHash) return { ok: false, summaryFa: 'نسخهٔ نشانی سفارش برای این طرح ثبت نشده است؛ طرح را دوباره بسازید.' };
      const route = await import('@/app/api/admin/tapin/shipments/route');
      return invoke(request, '/api/admin/tapin/shipments', 'POST',
        { invoiceId: operation.invoiceId, ...operation.input, assistantExpectedAddressHash: operation.expectedAddressHash }, route.POST,
        { id: operation.invoiceId, invoiceId: operation.invoiceId });
    }
    const route = await import('@/app/api/admin/tapin/shipments/[invoiceId]/route');
    if (operation.type === 'tapin.edit') {
      if (!operation.expectedAddressHash) return { ok: false, summaryFa: 'نسخهٔ نشانی سفارش برای این طرح ثبت نشده است؛ طرح را دوباره بسازید.' };
      await connectMongoose();
      const invoice = await InvoiceModel.findById(operation.invoiceId).select('addressSnapshot').lean();
      const recipient = tapinRecipientFromAddressSnapshot(invoice?.addressSnapshot);
      if (!recipient) {
        return { ok: false, summaryFa: 'اطلاعات گیرندهٔ سفارش کامل یا معتبر نیست؛ ابتدا مشخصات ارسال را در پنل سفارش اصلاح کنید.' };
      }
      return invoke(request, `/api/admin/tapin/shipments/${operation.invoiceId}`, 'PUT',
        { invoiceId: operation.invoiceId, ...operation.input, assistantExpectedAddressHash: operation.expectedAddressHash,
          recipient }, route.PUT,
        { id: operation.invoiceId, invoiceId: operation.invoiceId });
    }
    return invoke(request, `/api/admin/tapin/shipments/${operation.invoiceId}`, 'PATCH',
      { status: operation.status }, route.PATCH,
      { id: operation.invoiceId, invoiceId: operation.invoiceId });
  }
  return { ok: false, summaryFa: 'این عملیات در نسخهٔ فعلی پشتیبانی نمی‌شود.' };
}

async function invoiceByAssistantIdentifier(identifier: string) {
  await connectMongoose();
  if (Types.ObjectId.isValid(identifier)) return InvoiceModel.findById(identifier).lean();
  if (/^INV-[A-Z0-9-]+$/i.test(identifier)) return InvoiceModel.findOne({ number: identifier }).lean();
  if (/^\d{5,9}$/.test(identifier)) return InvoiceModel.findOne({ 'tapinShipment.orderId': Number(identifier) }).lean();
  return InvoiceModel.findOne({ $or: [
    { 'tapinShipment.barcode': identifier },
    { 'progress.packagedPostedTrackingNumber': identifier },
  ] }).lean();
}

export async function executeAssistantReadAction(
  action: Exclude<AssistantMcpAction, { action: 'plans.create' | 'plans.status' }>,
): Promise<Record<string, unknown>> {
  if (action.action === 'campaigns.get') {
    const revision = await readVersion(action.slug, action.version);
    if (!revision) return { campaign: null };
    const data = definition.parse(revision.data);
    const createdAt = revision.created instanceof Date && Number.isFinite(revision.created.getTime())
      ? revision.created.toISOString()
      : undefined;
    return { campaign: {
      slug: revision.slug,
      version: revision.version,
      title: data.title,
      operation: revision.operation,
      live: revision.live,
      ...(createdAt ? { createdAt } : {}),
      data,
    } };
  }
  if (action.action === 'campaigns.simulate') {
    return { simulation: evaluate(action.definition, action.input) };
  }
  if (action.action === 'campaigns.preview') {
    const mongo = await connectMongoose();
    const data = toCampaignDefinition(action.brief);
    return { preview: await previewCampaign(mongo.connection.db!, {
      data, version: action.version, amount: action.amount, quantity: action.quantity,
      budget: action.budget, shipping: action.shipping, at: action.at,
    }) };
  }
  if (action.action === 'campaigns.list') {
    const result = await listVersions(action.slug ?? null, 0);
    const revisions = Array.isArray(result) ? result : result ? [result] : [];
    return { campaigns: revisions.slice(0, 20).map((row) => publicCampaignSummary(row as Record<string, unknown>)) };
  }
  if (action.action === 'products.search') {
    await connectMongoose();
    const needle = new RegExp(escapeRegex(action.query), 'i');
    const products = await ProductModel.find({ $or: [{ title: needle }, { slug: needle }] })
      .select('title slug status brand updatedAt variants.title variants.sku variants.price.amount variants.inventory.quantity')
      .limit(20).lean();
    return { products: products.map((product) => ({
      id: String(product._id), title: product.title, slug: product.slug, status: product.status,
      brand: product.brand,
      ...(product.updatedAt instanceof Date && Number.isFinite(product.updatedAt.getTime())
        ? { updatedAt: product.updatedAt.toISOString() } : {}),
      variants: (product.variants ?? []).slice(0, 20).map((variant) => ({
        sku: variant.sku, price: variant.price?.amount, stock: variant.inventory?.quantity,
      })),
    })) };
  }
  if (action.action === 'orders.search') {
    const invoice = await invoiceByAssistantIdentifier(action.query);
    return { order: invoice ? publicOrderSummary(invoice as never) : null };
  }
  if (action.action === 'tapin.refresh') {
    await connectMongoose();
    const invoice = await InvoiceModel.findById(action.invoiceId).select('tapinShipment').lean();
    if (!invoice?.tapinShipment?.orderId) return { error: 'برای این سفارش مرسولهٔ تاپین ثبت نشده است.' };
    const detail = await getTapinOrder(invoice.tapinShipment.orderId, invoice.tapinShipment.shopId ?? undefined);
    const status = typeof detail.status === 'number' ? detail.status : invoice.tapinShipment.status;
    const barcode = typeof detail.barcode === 'string' ? detail.barcode : invoice.tapinShipment.barcode;
    const persisted = await persistTapinStatus({ invoiceId: action.invoiceId, status, barcode, source: 'sync' });
    if (persisted.found) await advanceTapinInvoiceProgress(action.invoiceId);
    return { tapinOrderId: invoice.tapinShipment.orderId, status, statusFa: tapinStatusLabel(status),
      ...(persisted.barcode ? { barcode: persisted.barcode } : {}) };
  }
  if (action.action === 'tapin.label') {
    await connectMongoose();
    const invoice = await InvoiceModel.findById(action.invoiceId).select('number tapinShipment.id tapinShipment.orderId').lean();
    return invoice?.tapinShipment?.id
      ? { available: true, invoiceNumber: invoice.number,
          adminPath: `/api/admin/tapin/shipments/${action.invoiceId}/label` }
      : { available: false, messageFa: 'برای این سفارش لیبل تاپین ثبت نشده است.' };
  }
  return {};
}

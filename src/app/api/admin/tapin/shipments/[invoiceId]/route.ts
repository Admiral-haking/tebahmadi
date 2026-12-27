import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { orderCorrelationId } from '@/orders/services/order-correlation';
import { z, ZodError } from 'zod';

import { requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { syncInvoiceTracker } from '@/orders/services/invoiceService';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';
import { TapinError } from '@/services/tapin/client';
import {
  checkTapinPrice,
  changeTapinOrderStatus,
  editTapinOrder,
  getTapinOrder,
} from '@/services/tapin/orders';
import { invoiceToTapin } from '@/services/tapin/invoice';
import { assertTapinLocation } from '@/services/tapin/location';
import {
  resolveTapinInsurance,
  resolveTapinPayType,
  resolveTapinPrePaidPrice,
} from '@/services/tapin/payment';
import { persistTapinStatus, recordTapinSyncFailure } from '@/services/tapin/persist-status';
import { advanceTapinInvoiceProgress } from '@/services/tapin/sync';
import { canChangeTapinAdminStatus } from '@/services/tapin/operational-status';
import { tapinShipmentEditRequestSchema, tapinShipmentSchema } from '@/services/tapin/validation';
import { tapinRecipientFromAddressSnapshot, tapinRecipientSnapshotFingerprint } from '@/assistant-ops/operations-core';

type Context = { params: Promise<{ invoiceId: string }> };

class TapinShipmentNotEditableError extends Error {}
class InvalidTapinShipmentEditError extends Error {}

async function invoiceShipment(invoiceId: string) {
  if (!Types.ObjectId.isValid(invoiceId)) return null;
  await connectMongoose();
  return InvoiceModel.findById(invoiceId).select('tapinShipment number').lean();
}

export async function GET(request: NextRequest, context: Context) {
  const user = await requirePermission(request, 'orders:read');
  if (!user.roles?.some((role) => role === 'admin' || role === 'manager')) {
    return NextResponse.json({ error: 'دسترسی به مدیریت مرسولهٔ تاپین ندارید.' }, { status: 403 });
  }
  const { invoiceId } = await context.params;
  const invoice = await invoiceShipment(invoiceId);
  if (!invoice) return NextResponse.json({ error: 'سفارش یافت نشد.' }, { status: 404 });
  if (!invoice.tapinShipment?.orderId) {
    return NextResponse.json({ error: 'برای این سفارش مرسوله تاپین ثبت نشده است.' }, { status: 409 });
  }
  try {
    const detail = await getTapinOrder(
      invoice.tapinShipment.orderId,
      invoice.tapinShipment.shopId ?? undefined,
    );
    const status = typeof detail.status === 'number' ? detail.status : invoice.tapinShipment.status;
    const barcode =
      typeof detail.barcode === 'string' ? detail.barcode : invoice.tapinShipment.barcode;
    const persisted = await persistTapinStatus({
      invoiceId,
      status,
      barcode,
      changedAt: typeof detail.last_change_status === 'string' ? detail.last_change_status : undefined,
      source: 'sync',
    });
    if (persisted.found) {
      await advanceTapinInvoiceProgress(invoiceId);
    }
    const lock = invoice.tapinShipment.actionLock;
    if (lock && lock.state === 'unknown' && status === lock.target && persisted.status === status) {
      await InvoiceModel.updateOne({ _id: invoiceId, 'tapinShipment.actionLock.owner': lock.owner },
        { $unset: { 'tapinShipment.actionLock': 1 } });
    }
    return NextResponse.json({ data: { ...detail, status, barcode: persisted.barcode } });
  } catch (error) {
    await recordTapinSyncFailure(invoiceId, error).catch(() => undefined);
    if (error instanceof TapinError) {
      return NextResponse.json({ error: error.message, details: error.data }, { status: error.status });
    }
    return NextResponse.json({ error: 'دریافت وضعیت تاپین ناموفق بود.' }, { status: 502 });
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.some((role) => role === 'admin' || role === 'manager')) {
    return NextResponse.json({ error: 'دسترسی به مدیریت مرسولهٔ تاپین ندارید.' }, { status: 403 });
  }
  try {
    let owner: string | undefined;
    let sent = false;
    let invoiceKey: string | undefined;
    try {
    const { status, reason } = z
      .object({ status: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(80)]),
        reason: z.string().trim().min(5).max(250).optional() })
      .refine(value => value.status !== 80 || Boolean(value.reason), 'دلیل حذف مرسوله لازم است.')
      .parse(await request.json());
    if (status === 80 && !user.roles?.includes('admin')) {
      return NextResponse.json({ error: 'حذف مرسوله به دسترسی مدیر نیاز دارد.' }, { status: 403 });
    }
    const { invoiceId } = await context.params;
    const invoice = await invoiceShipment(invoiceId);
    if (!invoice) return NextResponse.json({ error: 'سفارش یافت نشد.' }, { status: 404 });
    if (!invoice.tapinShipment?.orderId) {
      return NextResponse.json({ error: 'مرسوله تاپین ثبت نشده است.' }, { status: 409 });
    }
    invoiceKey = invoiceId;
    owner = randomUUID();
    const claimed = await InvoiceModel.updateOne({ _id: invoiceId, 'tapinShipment.actionLock': { $exists: false } },
      { $set: { 'tapinShipment.actionLock': { owner, startedAt: new Date(), target: status, state: 'running' } } });
    if (!claimed.matchedCount) return NextResponse.json({ error: 'تغییر دیگری در حال بررسی است. وضعیت را تازه‌سازی کنید.' }, { status: 409 });
    const detail = await getTapinOrder(invoice.tapinShipment.orderId, invoice.tapinShipment.shopId ?? undefined);
    if (typeof detail.status !== 'number') throw new Error('وضعیت معتبر از تاپین دریافت نشد.');
    const refreshed = await persistTapinStatus({ invoiceId, status: detail.status,
      barcode: typeof detail.barcode === 'string' ? detail.barcode : undefined,
      changedAt: typeof detail.last_change_status === 'string' ? detail.last_change_status : undefined, source: 'sync' });
    const current = await InvoiceModel.findById(invoiceId).select('tapinShipment').lean();
    if (!current?.tapinShipment || refreshed.status !== detail.status ||
      !canChangeTapinAdminStatus(current.tapinShipment.status, current.tapinShipment.statusHistory ?? [], status)) {
      return NextResponse.json({ error: 'این تغییر برای مرحله فعلی مرسوله مجاز نیست. وضعیت را دوباره دریافت کنید.' }, { status: 409 });
    }
    sent = true;
    const changed = await changeTapinOrderStatus(
      invoice.tapinShipment.orderId,
      status,
      invoice.tapinShipment.shopId ?? undefined,
    );
    const persisted = await persistTapinStatus({
      invoiceId,
      status: changed.status,
      barcode: changed.barcode,
      source: 'manual',
    });
    if (persisted.found) {
      await advanceTapinInvoiceProgress(invoiceId);
    }
    await InvoiceModel.updateOne({ _id: invoiceId }, { $push: { operationHistory: {
      id: owner, at: new Date(), actor: actorFromUser(user).name ?? String(user._id),
      kind: 'shipment_status', correlationId: orderCorrelationId(invoiceId), reason, before: invoice.tapinShipment.status, after: changed.status,
    } } });
    logAuditLater({
      action: 'update',
      entity: 'tapinShipment',
      entityId: invoice.tapinShipment.id,
      entityLabel: invoice.number,
      summary: 'تغییر وضعیت مرسوله تاپین',
      actor: actorFromUser(user),
      changes: [{ field: 'status', before: invoice.tapinShipment.status, after: changed.status }],
      ...requestContext(request),
    });
    return NextResponse.json({ data: { ...changed, barcode: persisted.barcode } });
    } catch (error) {
      if (sent && !(error instanceof TapinError && error.status >= 400 && error.status < 500 && error.status !== 429)) {
        if (invoiceKey && owner) await InvoiceModel.updateOne({ _id: invoiceKey, 'tapinShipment.actionLock.owner': owner },
          { $set: { 'tapinShipment.actionLock.state': 'unknown' } });
        return NextResponse.json({ error: 'نتیجه تغییر نامشخص است. پیش از تلاش دوباره وضعیت تاپین را بررسی کنید.' }, { status: 409 });
      }
      throw error;
    } finally {
      if (invoiceKey && owner) await InvoiceModel.updateOne({ _id: invoiceKey, 'tapinShipment.actionLock.owner': owner,
        'tapinShipment.actionLock.state': 'running' }, { $unset: { 'tapinShipment.actionLock': 1 } });
    }
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    if (error instanceof TapinError) {
      return NextResponse.json({ error: error.message, details: error.data }, { status: error.status });
    }
    return NextResponse.json({ error: 'تغییر وضعیت تاپین ناموفق بود.' }, { status: 502 });
  }
}

// A timed-out mutation must never be retried automatically. An administrator
// can release its lock only after checking the provider and recording why.
export async function POST(request: NextRequest, context: Context) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.includes('admin')) return NextResponse.json({ error: 'دسترسی ندارید.' }, { status: 403 });
  const parsed = z.object({ owner: z.string().uuid(), reason: z.string().trim().min(20).max(250), reviewed: z.literal(true) })
    .safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'شرح و تأیید بررسی لازم است.' }, { status: 400 });
  const { invoiceId } = await context.params;
  const invoice = await invoiceShipment(invoiceId);
  const lock = invoice?.tapinShipment?.actionLock;
  if (!invoice?.tapinShipment?.orderId || !lock || lock.owner !== parsed.data.owner ||
      !lock.startedAt || new Date(lock.startedAt).getTime() > Date.now() - 15 * 60_000) {
    return NextResponse.json({ error: 'قفل قابل بررسی نیست یا هنوز ۱۵ دقیقه نگذشته است.' }, { status: 409 });
  }
  try {
    const detail = await getTapinOrder(invoice.tapinShipment.orderId, invoice.tapinShipment.shopId ?? undefined);
    if (typeof detail.status !== 'number') throw new Error('وضعیت معتبر دریافت نشد.');
    const persisted = await persistTapinStatus({ invoiceId, status: detail.status,
      barcode: typeof detail.barcode === 'string' ? detail.barcode : undefined,
      changedAt: typeof detail.last_change_status === 'string' ? detail.last_change_status : undefined, source: 'sync' });
    if (persisted.status !== detail.status) return NextResponse.json({ error: 'وضعیت‌ها مغایرت دارند. بررسی دستی لازم است.' }, { status: 409 });
    const result = await InvoiceModel.updateOne({ _id: invoiceId, 'tapinShipment.actionLock.owner': lock.owner },
      { $unset: { 'tapinShipment.actionLock': 1 } });
    if (!result.modifiedCount) return NextResponse.json({ error: 'قفل تغییر کرده است.' }, { status: 409 });
    await advanceTapinInvoiceProgress(invoiceId);
    logAuditLater({ action: 'update', entity: 'tapinShipment', entityId: invoice.tapinShipment.id,
      entityLabel: invoice.number, summary: 'آزادسازی قفل تغییر وضعیت پس از بررسی', actor: actorFromUser(user),
      metadata: { reason: parsed.data.reason, status: detail.status, target: lock.target }, ...requestContext(request) });
    return NextResponse.json({ data: { status: detail.status } });
  } catch {
    return NextResponse.json({ error: 'بررسی وضعیت تاپین ممکن نشد. قفل حفظ شد.' }, { status: 502 });
  }
}

export async function PUT(request: NextRequest, context: Context) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.some((role) => role === 'admin' || role === 'manager')) {
    return NextResponse.json({ error: 'دسترسی به مدیریت مرسولهٔ تاپین ندارید.' }, { status: 403 });
  }
  let editOwner: string | undefined;
  let editInvoiceId: string | undefined;
  let editSent = false;
  try {
    const input = tapinShipmentEditRequestSchema.parse(await request.json());
    const { invoiceId } = await context.params;
    if (!Types.ObjectId.isValid(invoiceId) || input.invoiceId !== invoiceId) {
      return NextResponse.json({ error: 'شناسه سفارش معتبر نیست.' }, { status: 400 });
    }
    await connectMongoose();
    const invoice = await InvoiceModel.findById(invoiceId).lean();
    if (!invoice?.tapinShipment?.orderId) {
      return NextResponse.json({ error: 'مرسوله تاپین ثبت نشده است.' }, { status: 409 });
    }
    if (input.assistantExpectedAddressHash) {
      try {
        const currentRecipient = tapinRecipientFromAddressSnapshot(invoice.addressSnapshot);
        const sameRecipient = currentRecipient && ['fname', 'lname', 'phone', 'state', 'city', 'address', 'postalCode']
          .every((key) => currentRecipient[key as keyof typeof currentRecipient] === input.recipient[key as keyof typeof input.recipient]);
        if (!sameRecipient || tapinRecipientSnapshotFingerprint(invoice.addressSnapshot) !== input.assistantExpectedAddressHash) {
          return NextResponse.json({ error: 'نشانی سفارش پس از ساخت طرح تغییر کرده است؛ پیش‌نمایش را دوباره بسازید.' }, { status: 409 });
        }
      } catch (error) {
        if (error instanceof Error && error.message === 'tapin_snapshot_secret_missing') {
          return NextResponse.json({ error: 'تنظیم امنیتی برای بررسی نشانی در دسترس نیست.' }, { status: 503 });
        }
        return NextResponse.json({ error: 'نشانی گیرندهٔ سفارش کامل یا معتبر نیست.' }, { status: 409 });
      }
    }
    const config = invoice.tapinShipment;
    editOwner = randomUUID();
    editInvoiceId = invoiceId;
    const claimed = await InvoiceModel.updateOne(
      { _id: invoiceId, 'tapinShipment.orderId': config.orderId, 'tapinShipment.actionLock': { $exists: false }, updatedAt: invoice.updatedAt },
      { $set: { 'tapinShipment.actionLock': { owner: editOwner, startedAt: new Date(), target: -2, state: 'running' } } },
      { timestamps: false },
    );
    if (!claimed.matchedCount) return NextResponse.json({ error: 'سفارش تغییر کرده یا عملیات دیگری در حال بررسی است. صفحه را تازه‌سازی کنید.' }, { status: 409 });

    const getEditableStatus = async () => {
      let detail: Record<string, unknown>;
      try {
        detail = await getTapinOrder(config.orderId, config.shopId ?? undefined);
      } catch (error) {
        await recordTapinSyncFailure(invoiceId, error).catch(() => undefined);
        throw error;
      }
      const status = typeof detail.status === 'number' ? detail.status : config.status;
      const persisted = await persistTapinStatus({
        invoiceId,
        status,
        barcode: typeof detail.barcode === 'string' ? detail.barcode : config.barcode,
        changedAt: typeof detail.last_change_status === 'string' ? detail.last_change_status : undefined,
        source: 'sync',
      });
      if (persisted.changed) {
        await advanceTapinInvoiceProgress(invoiceId);
      }
      if (![0, 1, 100, -1].includes(status)) {
        throw new TapinShipmentNotEditableError(
          'وضعیت مرسوله در تاپین تغییر کرده و اکنون قابل ویرایش نیست؛ وضعیت را تازه‌سازی کنید.',
        );
      }
    };

    await getEditableStatus();
    await assertTapinLocation(input.provinceCode, input.cityCode, input.shopId);
    let payload: ReturnType<typeof invoiceToTapin>;
    try {
      payload = invoiceToTapin(invoice, {
        provinceCode: input.provinceCode,
        cityCode: input.cityCode,
        boxId: input.boxId,
        packageWeight: input.packageWeight,
        orderType: input.orderType,
        registerType: 0,
        contentType: input.contentType,
        hasInsurance: input.hasInsurance,
        itemWeights: input.itemWeights,
        recipient: input.recipient,
      });
    } catch (error) {
      throw new InvalidTapinShipmentEditError(
        error instanceof Error ? error.message : 'مشخصات مرسوله معتبر نیست.',
      );
    }
    const shopId = input.shopId || config.shopId || undefined;
    const payType = resolveTapinPayType(invoice, input.payType ?? config.payType ?? undefined);
    const hasInsurance = resolveTapinInsurance(payType, input.hasInsurance);
    const prePaidPrice = resolveTapinPrePaidPrice(payType, input.prePaidPrice ?? 0);
    const employeeCode = input.employeeCode ?? payload.employee_code ?? -1;
    const editPayload = {
      ...payload,
      description: input.description ?? payload.description,
      shop_id: shopId,
      pay_type: payType,
      has_insurance: hasInsurance,
      content_type: input.contentType,
      pre_paid_price: prePaidPrice,
      employee_code: employeeCode,
      ...(input.presenterCode ? { presenter_code: input.presenterCode } : {}),
      ...(input.kioskId ? { kiosk_id: input.kioskId } : {}),
    };
    const { register_type: _registerType, manual_id: _manualId, ...tapinEditPayload } = editPayload;
    const quotePayload = tapinShipmentSchema.parse(tapinEditPayload);
    const currentQuote = await checkTapinPrice(quotePayload);
    const currentSendPrice = currentQuote.total_send_price ?? currentQuote.send_price;
    if (
      !Number.isFinite(currentQuote.total_price) ||
      !Number.isFinite(currentSendPrice) ||
      Math.round(currentQuote.total_price) !== input.expectedQuote.totalPrice ||
      Math.round(currentSendPrice) !== input.expectedQuote.sendPrice
    ) {
      return NextResponse.json(
        { error: 'هزینهٔ تاپین تغییر کرده است؛ دوباره استعلام بگیرید و مبلغ تازه را بررسی کنید.' },
        { status: 409 },
      );
    }
    await getEditableStatus();
    const recipientFingerprint = tapinRecipientSnapshotFingerprint(input.recipient);
    editSent = true;
    const changed = await editTapinOrder(config.orderId, tapinEditPayload, shopId ?? undefined);
    const persisted = await persistTapinStatus({
      invoiceId,
      status: changed.status,
      barcode: changed.barcode,
      source: 'manual',
    });
    const set: Record<string, unknown> = {
      'tapinShipment.shopId': shopId,
      'tapinShipment.provinceCode': input.provinceCode,
      'tapinShipment.cityCode': input.cityCode,
      'tapinShipment.boxId': input.boxId,
      'tapinShipment.packageWeight': input.packageWeight,
      'tapinShipment.orderType': input.orderType,
      'tapinShipment.contentType': input.contentType,
      'tapinShipment.hasInsurance': hasInsurance,
      'tapinShipment.payType': payType,
      'tapinShipment.prePaidPrice': prePaidPrice,
      'tapinShipment.employeeCode': employeeCode,
      'tapinShipment.totalPrice': changed.total_price ?? currentQuote.total_price,
      'tapinShipment.sendPrice': changed.send_price ?? currentQuote.send_price,
      'tapinShipment.syncFailureCount': 0,
      'tapinShipment.recipientFingerprint': recipientFingerprint,
      'tapinShipment.description': editPayload.description,
    };
    const unset: Record<string, 1> = {
      'tapinShipment.syncLastError': 1,
      'tapinShipment.syncLastErrorAt': 1,
    };
    if (input.itemWeights) {
      set['tapinShipment.itemWeights'] = input.itemWeights.map((item) => ({
        variantId: new Types.ObjectId(item.variantId),
        weightGrams: item.weightGrams,
      }));
    }
    if (input.presenterCode) set['tapinShipment.presenterCode'] = input.presenterCode;
    else unset['tapinShipment.presenterCode'] = 1;
    if (input.kioskId) set['tapinShipment.kioskId'] = input.kioskId;
    else unset['tapinShipment.kioskId'] = 1;
    set['addressSnapshot.fname'] = input.recipient.fname;
    set['addressSnapshot.lname'] = input.recipient.lname;
    set['addressSnapshot.phone'] = input.recipient.phone;
    set['addressSnapshot.state'] = input.recipient.state;
    set['addressSnapshot.city'] = input.recipient.city;
    set['addressSnapshot.address'] = input.recipient.address;
    set['addressSnapshot.postalCode'] = input.recipient.postalCode;
    const saved = await InvoiceModel.updateOne(
      { _id: invoice._id, 'tapinShipment.orderId': config.orderId, 'tapinShipment.actionLock.owner': editOwner },
      { $set: set, $unset: unset, $push: { operationHistory: {
        id: editOwner, at: new Date(), actor: actorFromUser(user).name ?? String(user._id), kind: 'shipment_edit', correlationId: orderCorrelationId(invoice._id),
        reason: input.reason,
        before: { boxId: config.boxId, packageWeight: config.packageWeight, itemWeights: config.itemWeights, sendPrice: config.sendPrice },
        after: { boxId: input.boxId, packageWeight: input.packageWeight, itemWeights: input.itemWeights, sendPrice: currentSendPrice },
      } } },
    );
    if (saved.matchedCount !== 1) {
      throw new Error('مرسوله در تاپین ویرایش شد، اما ذخیرهٔ مشخصات سفارش در فروشگاه انجام نشد؛ وضعیت را همگام کنید.');
    }
    if (persisted.found) {
      await advanceTapinInvoiceProgress(invoiceId);
    }
    let trackerSynced = false;
    try {
      const updatedInvoice = await InvoiceModel.findById(invoice._id);
      if (updatedInvoice) {
        await syncInvoiceTracker(updatedInvoice);
        trackerSynced = true;
      }
    } catch {
      // The confirmed Tapin and invoice updates must not be reported as failed
      // just because the denormalized tracking view needs a later refresh.
    }
    logAuditLater({
      action: 'update',
      entity: 'tapinShipment',
      entityId: config.id,
      entityLabel: invoice.number,
      summary: 'ویرایش مرسوله تاپین',
      actor: actorFromUser(user),
      metadata: {
        correlationId: 'order:' + invoiceId, operationId: editOwner,
        orderId: config.orderId,
        editableFields: [
          'recipient', 'shopId', 'provinceCode', 'cityCode', 'boxId', 'packageWeight',
          'orderType', 'contentType', 'itemWeights', 'payType', 'insurance', 'prePaidPrice',
          'employeeCode', 'presenterCode', 'kioskId', 'quote',
        ],
      },
      ...requestContext(request),
    });
    return NextResponse.json({
      data: { ...changed, barcode: persisted.barcode },
      quote: currentQuote,
      warnings: trackerSynced ? [] : ['مشخصات سفارش ذخیره شد اما فهرست رهگیری هنوز همگام نشده است.'],
    });
  } catch (error) {
    if (editSent && editOwner && editInvoiceId && !(error instanceof TapinError && error.status >= 400 && error.status < 500 && error.status !== 429)) {
      await InvoiceModel.updateOne({ _id: editInvoiceId, 'tapinShipment.actionLock.owner': editOwner },
        { $set: { 'tapinShipment.actionLock.state': 'unknown' } });
      return NextResponse.json({ error: 'نتیجه ویرایش مشخص نیست. مشخصات را در تاپین بررسی کنید و پیش از تکرار، قفل را با ثبت دلیل آزاد کنید.' }, { status: 409 });
    }
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    if (error instanceof TapinError) {
      return NextResponse.json({ error: error.message, details: error.data }, { status: error.status });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: 'بدنهٔ درخواست ویرایش معتبر نیست.' }, { status: 400 });
    }
    if (error instanceof TapinShipmentNotEditableError || error instanceof InvalidTapinShipmentEditError) {
      return NextResponse.json({ error: error.message }, { status: error instanceof TapinShipmentNotEditableError ? 409 : 400 });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'ویرایش مرسوله ناموفق بود.' },
      { status: 500 },
    );
  } finally {
    if (editOwner && editInvoiceId) await InvoiceModel.updateOne({
      _id: editInvoiceId, 'tapinShipment.actionLock.owner': editOwner, 'tapinShipment.actionLock.state': 'running',
    }, { $unset: { 'tapinShipment.actionLock': 1 } }, { timestamps: false });
  }
}

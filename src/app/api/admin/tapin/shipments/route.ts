import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { z, ZodError } from 'zod';

import { requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel, type InvoiceDocument } from '@/orders/models/Invoice';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';
import { TapinError } from '@/services/tapin/client';
import { invoiceToTapin } from '@/services/tapin/invoice';
import { assertTapinLocation } from '@/services/tapin/location';
import { getTapinOrder, registerTapinOrder } from '@/services/tapin/orders';
import { matchesTapinRegistration } from '@/services/tapin/registration-recovery';
import {
  resolveTapinInsurance,
  resolveTapinPayType,
  resolveTapinPrePaidPrice,
} from '@/services/tapin/payment';
import { ensureTapinIndexes } from '@/services/tapin/indexes';
import {
  tapinManualInvoiceRequestSchema,
  tapinRegisterSchema,
  tapinRegisteredOrderSchema,
} from '@/services/tapin/validation';
import {
  isAmbiguousTapinRegistrationFailure,
  safeTapinErrorMessage,
} from '@/services/tapin/manual-registration-safety';
import { tapinRecipientSnapshotFingerprint } from '@/assistant-ops/operations-core';

type ManualTapinInput = z.infer<typeof tapinManualInvoiceRequestSchema>;
type PreparedTapinRegistration = {
  payload: z.infer<typeof tapinRegisterSchema>;
};

function prepareTapinRegistration(
  invoice: Parameters<typeof invoiceToTapin>[0],
  input: ManualTapinInput,
): PreparedTapinRegistration {
  const payload = invoiceToTapin(invoice, {
    provinceCode: input.provinceCode,
    cityCode: input.cityCode,
    boxId: input.boxId,
    packageWeight: input.packageWeight,
    orderType: input.orderType,
    registerType: input.registerType,
    contentType: input.contentType,
    hasInsurance: input.hasInsurance,
    itemWeights: input.itemWeights,
  });
  if (input.shopId) payload.shop_id = input.shopId;

  const payType = resolveTapinPayType(
    invoice as Pick<InvoiceDocument, 'shippingPaymentMethod'>,
    input.payType,
  );
  payload.pay_type = payType;
  payload.has_insurance = resolveTapinInsurance(payType, input.hasInsurance);
  if (input.employeeCode !== undefined) payload.employee_code = input.employeeCode;
  payload.pre_paid_price = resolveTapinPrePaidPrice(payType, input.prePaidPrice ?? 0);
  if (input.presenterCode !== undefined) payload.presenter_code = input.presenterCode;
  if (input.kioskId !== undefined) payload.kiosk_id = input.kioskId;

  const parsed = tapinRegisterSchema.parse(payload);
  return { payload: parsed };
}

function dateOrFallback(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  // Tapin documents dates as Jalali strings (for example 1405-09-29).
  // JavaScript parses those as Gregorian year 1405, so keep the known local
  // registration time instead of storing a misleading date centuries earlier.
  const year = Number(/^(\d{4})[-/]/.exec(value)?.[1]);
  if (!Number.isFinite(year) || year < 1900) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function buildPersistedShipment(
  registered: z.infer<typeof tapinRegisteredOrderSchema>,
  input: ManualTapinInput,
  prepared: PreparedTapinRegistration,
  fallbackRegisteredAt: Date,
  recipient: unknown,
) {
  const now = new Date();
  const barcode = registered.barcode?.trim() || undefined;
  return {
    id: registered.id || String(registered.order_id),
    orderId: registered.order_id,
    ...(barcode ? { barcode } : {}),
    status: registered.status,
    statusChangedAt: now,
    totalPrice: registered.total_price,
    sendPrice: registered.send_price,
    registeredAt: dateOrFallback(registered.created_at, fallbackRegisteredAt),
    syncedAt: now,
    provinceCode: prepared.payload.province_code,
    cityCode: prepared.payload.city_code,
    boxId: prepared.payload.box_id,
    packageWeight: prepared.payload.package_weight,
    orderType: prepared.payload.order_type,
    contentType: prepared.payload.content_type,
    hasInsurance: Boolean(prepared.payload.has_insurance),
    shopId: input.shopId,
    description: prepared.payload.description ?? undefined,
    recipientFingerprint: tapinRecipientSnapshotFingerprint(recipient),
    payType: prepared.payload.pay_type,
    employeeCode: prepared.payload.employee_code,
    prePaidPrice: prepared.payload.pre_paid_price,
    presenterCode: prepared.payload.presenter_code,
    kioskId: prepared.payload.kiosk_id,
    itemWeights: input.itemWeights?.map((item) => ({
      variantId: new Types.ObjectId(item.variantId),
      weightGrams: item.weightGrams,
    })),
    statusHistory: [
      {
        status: registered.status,
        ...(barcode ? { barcode } : {}),
        changedAt: now,
        source: 'register' as const,
      },
    ],
    syncFailureCount: 0,
  };
}

async function releaseTapinAttempt(invoiceId: string, manualId: string) {
  await InvoiceModel.updateOne(
    { _id: invoiceId, 'tapinRegistrationAttempt.manualId': manualId },
    { $unset: { tapinRegistrationAttempt: 1, tapinRegistrationLock: 1 } },
  );
}

async function markTapinAttemptUnknown(invoiceId: string, manualId: string, error: unknown) {
  try {
    await InvoiceModel.updateOne(
      { _id: invoiceId, 'tapinRegistrationAttempt.manualId': manualId },
      {
        $set: {
          'tapinRegistrationAttempt.state': 'unknown',
          'tapinRegistrationAttempt.lastCheckedAt': new Date(),
          'tapinRegistrationAttempt.lastError': safeTapinErrorMessage(error),
        },
        $unset: { tapinRegistrationLock: 1 },
      },
    );
  } catch {
    // Keeping the durable attempt is safer than allowing a second external
    // registration when the recovery write itself fails.
  }
}

async function persistTapinShipment(
  invoiceId: string,
  manualId: string,
  shipment: ReturnType<typeof buildPersistedShipment>,
) {
  return InvoiceModel.updateOne(
    {
      _id: invoiceId,
      'tapinShipment.orderId': { $exists: false },
      'tapinRegistrationAttempt.manualId': manualId,
    },
    {
      $set: { tapinShipment: shipment },
      $unset: { tapinRegistrationAttempt: 1, tapinRegistrationLock: 1 },
    },
  );
}

function ambiguousRegistrationResponse(manualId: string, error: unknown) {
  return NextResponse.json(
    {
      error: 'نتیجه ثبت در تاپین نامشخص است؛ برای جلوگیری از ثبت تکراری، ثبت مجدد انجام نشد.',
      manualId,
      details: safeTapinErrorMessage(error),
    },
    { status: 409 },
  );
}

// Recovery never issues another registration. Attach only a verified remote
// order whose recipient matches the original frozen registration request.
export async function PUT(request: NextRequest) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.includes('admin')) return NextResponse.json({ error: 'دسترسی ندارید.' }, { status: 403 });
  const parsed = z.object({
    invoiceId: z.string().regex(/^[a-f0-9]{24}$/i), manualId: z.string().min(1).max(128),
    orderId: z.number().int().positive(), reason: z.string().trim().min(20).max(250), reviewed: z.literal(true),
  }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'اطلاعات بررسی کامل نیست.' }, { status: 400 });
  await connectMongoose();
  await ensureTapinIndexes();
  const input = parsed.data;
  const invoice = await InvoiceModel.findOne({ _id: input.invoiceId, 'tapinRegistrationAttempt.manualId': input.manualId,
    'tapinShipment.orderId': { $exists: false } }).lean();
  const attempt = invoice?.tapinRegistrationAttempt;
  if (!invoice || !attempt || new Date(attempt.startedAt).getTime() > Date.now() - 15 * 60_000)
    return NextResponse.json({ error: 'تلاش ثبت قابل بازیابی نیست یا هنوز ۱۵ دقیقه نگذشته است.' }, { status: 409 });
  try {
    const form = tapinManualInvoiceRequestSchema.parse(attempt.input);
    const prepared = prepareTapinRegistration(invoice, form);
    const detail = await getTapinOrder(input.orderId, form.shopId);
    if (!matchesTapinRegistration(detail, { ...prepared.payload, manualId: input.manualId }))
      return NextResponse.json({ error: 'مشخصات گیرنده با درخواست اصلی تطبیق ندارد.' }, { status: 409 });
    const registered = tapinRegisteredOrderSchema.parse({ ...detail, order_id: input.orderId });
    const shipment = buildPersistedShipment(registered, form, prepared, new Date(attempt.startedAt), invoice.addressSnapshot);
    const result = await persistTapinShipment(input.invoiceId, input.manualId, shipment);
    if (!result.matchedCount) return NextResponse.json({ error: 'سفارش هم‌زمان تغییر کرده است.' }, { status: 409 });
    logAuditLater({ action: 'update', entity: 'tapinShipment', entityId: shipment.id, entityLabel: invoice.number,
      summary: 'بازیابی مرسوله ثبت‌شده', actor: actorFromUser(user),
      metadata: { reason: input.reason, manualId: input.manualId, orderId: input.orderId }, ...requestContext(request) });
    return NextResponse.json({ data: shipment });
  } catch {
    return NextResponse.json({ error: 'بازیابی تأیید نشد. اطلاعات و اتصال تاپین را بررسی کنید.' }, { status: 409 });
  }
}

async function reconcilePreviousAttempt(invoice: any, attempt: any) {
  const manualId = String(attempt.manualId || '');
  // Tapin's documented order list does not filter or return manual_id. Picking
  // the first order with a barcode can attach another customer's old shipment.
  // Keep the attempt locked for an admin to inspect rather than guessing.
  return NextResponse.json(
    {
      error:
        'نتیجه ثبت قبلی در تاپین قطعی نیست و API امکان تطبیق امن با شناسهٔ دستی را نمی‌دهد. برای جلوگیری از اتصال مرسولهٔ اشتباه، ثبت خودکار انجام نشد؛ سفارش را در پنل تاپین بررسی کنید.',
      manualId: manualId || undefined,
    },
    { status: 409 },
  );
}

// An administrator may release only an old, unresolved attempt after checking
// the provider directly and confirming that no shipment was created.
export async function PATCH(request: NextRequest) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.includes('admin')) return NextResponse.json({ error: 'دسترسی ندارید.' }, { status: 403 });
  const parsed = z.object({ invoiceId: z.string().regex(/^[a-f0-9]{24}$/i), manualId: z.string().min(1).max(128),
    reason: z.string().trim().min(20).max(250), confirmedAbsent: z.literal(true) }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'تأیید و شرح بررسی لازم است.' }, { status: 400 });
  await connectMongoose();
  const input = parsed.data;
  const result = await InvoiceModel.updateOne({ _id: input.invoiceId, 'tapinShipment.orderId': { $exists: false },
    'tapinRegistrationAttempt.manualId': input.manualId,
    'tapinRegistrationAttempt.startedAt': { $lt: new Date(Date.now() - 15 * 60_000) } },
    { $unset: { tapinRegistrationAttempt: 1, tapinRegistrationLock: 1 } });
  if (!result.modifiedCount) return NextResponse.json({ error: 'تلاش ثبت قابل آزادسازی نیست.' }, { status: 409 });
  logAuditLater({ action: 'update', entity: 'tapinShipment', entityId: input.invoiceId,
    summary: 'آزادسازی تلاش ثبت پس از تأیید نبود مرسوله', actor: actorFromUser(user),
    metadata: { manualId: input.manualId, reason: input.reason }, ...requestContext(request) });
  return NextResponse.json({ ok: true });
}

export async function POST(request: NextRequest) {
  const user = await requirePermission(request, 'orders:write');
  try {
    const input = tapinManualInvoiceRequestSchema.parse(await request.json());
    if (!Types.ObjectId.isValid(input.invoiceId)) {
      return NextResponse.json({ error: 'شناسه سفارش معتبر نیست.' }, { status: 400 });
    }
    await connectMongoose();
    await ensureTapinIndexes();
    let invoice = await InvoiceModel.findById(input.invoiceId).lean();
    if (!invoice) return NextResponse.json({ error: 'سفارش یافت نشد.' }, { status: 404 });
    if (input.assistantExpectedAddressHash) {
      try {
        if (tapinRecipientSnapshotFingerprint(invoice.addressSnapshot) !== input.assistantExpectedAddressHash) {
          return NextResponse.json({ error: 'نشانی سفارش پس از ساخت طرح تغییر کرده است؛ پیش‌نمایش را دوباره بسازید.' }, { status: 409 });
        }
      } catch (error) {
        if (error instanceof Error && error.message === 'tapin_snapshot_secret_missing') {
          return NextResponse.json({ error: 'تنظیم امنیتی برای بررسی نشانی در دسترس نیست.' }, { status: 503 });
        }
        return NextResponse.json({ error: 'نشانی گیرندهٔ سفارش کامل یا معتبر نیست.' }, { status: 409 });
      }
    }
    if (invoice.tapinShipment?.orderId) {
      return NextResponse.json({ data: invoice.tapinShipment, alreadyRegistered: true });
    }

    if (invoice.tapinRegistrationAttempt?.manualId) {
      return reconcilePreviousAttempt(invoice, invoice.tapinRegistrationAttempt);
    }

    // Validate all invoice and admin packaging data before claiming the lock.
    const { assistantExpectedAddressHash: _assistantExpectedAddressHash, ...registrationInput } = input;
    await assertTapinLocation(registrationInput.provinceCode, registrationInput.cityCode, registrationInput.shopId);
    const prepared = prepareTapinRegistration(invoice, registrationInput);
    // Validate the audit fingerprint before sending an irreversible request.
    tapinRecipientSnapshotFingerprint(invoice.addressSnapshot);
    const lockToken = randomUUID();
    const manualId = prepared.payload.manual_id;
    const claimed = await InvoiceModel.findOneAndUpdate(
      {
        _id: input.invoiceId,
        'tapinShipment.orderId': { $exists: false },
        'tapinRegistrationAttempt.manualId': { $exists: false },
        'tapinRegistrationLock.token': { $exists: false },
        addressSnapshot: invoice.addressSnapshot,
      },
      {
        $set: {
          tapinRegistrationLock: { token: lockToken, claimedAt: new Date() },
          tapinRegistrationAttempt: {
            manualId,
            state: 'registering',
            startedAt: new Date(),
            input: registrationInput,
          },
        },
      },
      { new: true },
    ).lean();
    if (!claimed) {
      if (input.assistantExpectedAddressHash) {
        const latest = await InvoiceModel.findById(input.invoiceId).select('addressSnapshot').lean();
        try {
          if (tapinRecipientSnapshotFingerprint(latest?.addressSnapshot) !== input.assistantExpectedAddressHash) {
            return NextResponse.json({ error: 'نشانی سفارش هم‌زمان تغییر کرده است؛ پیش‌نمایش را دوباره بسازید.' }, { status: 409 });
          }
        } catch {
          return NextResponse.json({ error: 'نشانی گیرندهٔ سفارش کامل یا معتبر نیست.' }, { status: 409 });
        }
      }
      return NextResponse.json(
        { error: 'برای این سفارش یک تلاش ثبت فعال یا نامشخص وجود دارد؛ ثبت مجدد انجام نشد.' },
        { status: 409 },
      );
    }
    invoice = claimed;

    let registeredRaw;
    try {
      registeredRaw = await registerTapinOrder(prepared.payload);
    } catch (error) {
      if (isAmbiguousTapinRegistrationFailure(error)) {
        await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
        return ambiguousRegistrationResponse(manualId, error);
      }
      try {
        await releaseTapinAttempt(invoice._id.toString(), manualId);
      } catch {
        await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
      }
      throw error;
    }

    const parsedRegistered = tapinRegisteredOrderSchema.safeParse(registeredRaw);
    if (!parsedRegistered.success) {
      const error = new Error('پاسخ ثبت تاپین ناقص است و نتیجه قابل تأیید نیست.');
      await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
      return ambiguousRegistrationResponse(manualId, error);
    }
    if (input.registerType !== 0 && !parsedRegistered.data.barcode.trim()) {
      const error = new Error('تاپین برای نوع ثبت انتخاب‌شده بارکد صادر نکرد.');
      await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
      return ambiguousRegistrationResponse(manualId, error);
    }

    const shipment = buildPersistedShipment(parsedRegistered.data, registrationInput, prepared, new Date(), invoice.addressSnapshot);
    try {
      const persisted = await persistTapinShipment(invoice._id.toString(), manualId, shipment);
      if (persisted.matchedCount !== 1) {
        const error = new Error('مرسوله در سفارش ذخیره نشد؛ نتیجه ثبت تاپین نامشخص است.');
        await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
        return ambiguousRegistrationResponse(manualId, error);
      }
    } catch (error) {
      await markTapinAttemptUnknown(invoice._id.toString(), manualId, error);
      return ambiguousRegistrationResponse(manualId, error);
    }

    logAuditLater({
      action: 'create',
      entity: 'tapinShipment',
      entityId: parsedRegistered.data.id || String(parsedRegistered.data.order_id),
      entityLabel: invoice.number,
      summary: 'ثبت مرسوله در تاپین',
      actor: actorFromUser(user),
      metadata: { invoiceId: input.invoiceId, tapinOrderId: parsedRegistered.data.order_id },
      ...requestContext(request),
    });
    return NextResponse.json({ data: shipment }, { status: 201 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    if (error instanceof TapinError) {
      return NextResponse.json({ error: error.message, details: error.data }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : 'ثبت مرسوله در تاپین ناموفق بود.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

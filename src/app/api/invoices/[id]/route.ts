import { NextRequest, NextResponse } from 'next/server';
import { Types } from 'mongoose';
import { ZodError } from 'zod';
import { connectMongoose } from '@/lib/mongoose';
import { getInvoiceById, updateInvoiceProgress, updateInvoiceStatus } from '@/orders/services/invoiceService';
import { invoicePatchUpdateSchema } from '@/orders/validation/invoiceSchemas';
import { requirePermission } from '@/lib/auth';

function isValidId(id: string) {
  return Types.ObjectId.isValid(id);
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const params = await context.params;
  await connectMongoose();
  const user = await requirePermission(request, 'orders:read');
  const { id } = params;
  if (!isValidId(id)) {
    return NextResponse.json({ error: 'Invalid invoice id' }, { status: 400 });
  }

  const invoice = await getInvoiceById(id);
  if (!invoice) {
    return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
  }

  const privileged = new Set(['admin', 'manager']);
  const isPrivileged = (user.roles ?? []).some((role) => privileged.has(role));
  if (!isPrivileged && invoice.userId?.toString() !== user._id.toString()) {
    return NextResponse.json({ error: 'forbidden_for_user' }, { status: 403 });
  }

  if (isPrivileged) {
    const { scanStalledPaymentRequests } = await import('@/payments/payment-review');
    if (await scanStalledPaymentRequests(id)) Object.assign(invoice, await getInvoiceById(id));
    if (invoice.tapinShipment) {
      const { InvoiceModel } = await import('@/orders/models/Invoice');
      const { tapinRecipientSnapshotFingerprint } = await import('@/assistant-ops/operations-core');
      const stored = await InvoiceModel.findById(id).select('+tapinShipment.recipientFingerprint').lean();
      const fingerprint = stored?.tapinShipment?.recipientFingerprint;
      let recipientMismatch: boolean | null = null;
      try { if (fingerprint) recipientMismatch = fingerprint !== tapinRecipientSnapshotFingerprint(invoice.addressSnapshot); } catch { /* Legacy or incomplete recipient. */ }
      return NextResponse.json({ data: { ...invoice, tapinRecipientMismatch: recipientMismatch } });
    }
  }

  if (!isPrivileged) {
    const data = JSON.parse(JSON.stringify(invoice)) as Record<string, unknown>;
    for (const key of ['recipientHistory', 'operationHistory', 'telegramEvents', 'operationalIncidents', 'statusTransitionLock',
      'tapinRegistrationLock', 'tapinRegistrationAttempt', 'shipmentSms']) delete data[key];
    if (data.tapinShipment && typeof data.tapinShipment === 'object')
      for (const key of ['actionLock', 'syncHistory', 'syncLastError', 'syncLastErrorAt'])
        delete (data.tapinShipment as Record<string, unknown>)[key];
    return NextResponse.json({ data });
  }
  return NextResponse.json({ data: invoice });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const params = await context.params;
  await connectMongoose();
  const user = await requirePermission(request, 'orders:write');
  const { id } = params;
  if (!isValidId(id)) {
    return NextResponse.json({ error: 'Invalid invoice id' }, { status: 400 });
  }

  const privileged = new Set(['admin', 'manager']);
  const isPrivileged = (user.roles ?? []).some((role) => privileged.has(role));
  if (!isPrivileged) {
    return NextResponse.json({ error: 'forbidden_for_user' }, { status: 403 });
  }

  try {
    const json = await request.json();
    const parsed = invoicePatchUpdateSchema.parse(json);
    const reason = typeof json.reason === 'string' ? json.reason.trim() : '';
    const version = typeof json.version === 'string' ? json.version : '';
    if (reason.length < 5 || reason.length > 250 || !version || !Number.isFinite(Date.parse(version)))
      return NextResponse.json({ error: 'reason_and_version_required' }, { status: 400 });
    if (parsed.status && parsed.progress)
      return NextResponse.json({ error: 'one_operation_at_a_time' }, { status: 400 });
    const audit = { actor: String(user._id), reason };
    let updatedInvoice = null;

    if (parsed.status) {
      const result = await updateInvoiceStatus(id, parsed.status, undefined, undefined, version, audit);
      if (!result.ok) {
        const status = result.reason === 'not_found' ? 404 : 400;
        return NextResponse.json({ error: result.reason }, { status });
      }
      updatedInvoice = result.invoice;
    }

    if (parsed.progress) {
      const result = await updateInvoiceProgress(id, parsed.progress, {
        trackingCode: parsed.trackingCode,
        expectedVersion: version, audit,
      });
      if (!result.ok) {
        const status = result.reason === 'not_found' ? 404 : 400;
        return NextResponse.json({ error: result.reason }, { status });
      }
      updatedInvoice = result.invoice;
    }

    return NextResponse.json({ data: updatedInvoice });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    console.error('Failed to update invoice status', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

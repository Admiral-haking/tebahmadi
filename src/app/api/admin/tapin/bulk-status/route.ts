import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { changeTapinOrderStatus, getTapinOrder } from '@/services/tapin/orders';
import { TapinError } from '@/services/tapin/client';
import { persistTapinStatus } from '@/services/tapin/persist-status';
import { canChangeTapinAdminStatus } from '@/services/tapin/operational-status';
import { advanceTapinInvoiceProgress } from '@/services/tapin/sync';
import { actorFromUser, logAuditLater, requestContext } from '@/observability/audit-log';

const schema = z.object({
  ids: z.array(z.string().min(1).max(80)).min(1).max(200),
  status: z.union([z.literal(1), z.literal(2), z.literal(80)]),
  shopId: z.string().uuid().optional(),
  reason: z.string().trim().min(5).max(250).optional(),
}).refine(value => value.status !== 80 || Boolean(value.reason), 'دلیل حذف مرسوله لازم است.');

export async function POST(request: NextRequest) {
  const user = await requirePermission(request, 'orders:write');
  if (!user.roles?.some(role => role === 'admin' || role === 'manager'))
    return NextResponse.json({ error: 'دسترسی ندارید.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  if (parsed.data.status === 80 && !user.roles?.includes('admin'))
    return NextResponse.json({ error: 'حذف مرسوله به دسترسی مدیر نیاز دارد.' }, { status: 403 });
  await connectMongoose();
  const results: Array<{ id: string; ok: boolean; message?: string }> = [];
  for (const id of new Set(parsed.data.ids)) {
    const invoice = await InvoiceModel.findOne({ 'tapinShipment.id': id }).select('number tapinShipment').lean();
    const shipment = invoice?.tapinShipment;
    if (!invoice || !shipment || (parsed.data.shopId && shipment.shopId !== parsed.data.shopId)) {
      results.push({ id, ok: false, message: 'مرسوله محلی یا فروشگاه تطبیق ندارد.' });
      continue;
    }
    const owner = randomUUID();
    const claim = await InvoiceModel.updateOne({ _id: invoice._id, 'tapinShipment.actionLock': { $exists: false } },
      { $set: { 'tapinShipment.actionLock': { owner, startedAt: new Date(), target: parsed.data.status, state: 'running' } } });
    if (!claim.matchedCount) { results.push({ id, ok: false, message: 'عملیات دیگری در حال بررسی است.' }); continue; }
    let sent = false;
    try {
      const detail = await getTapinOrder(shipment.orderId, shipment.shopId ?? undefined);
      if (typeof detail.status !== 'number') throw new Error('وضعیت معتبر دریافت نشد.');
      const persisted = await persistTapinStatus({ invoiceId: String(invoice._id), status: detail.status,
        barcode: typeof detail.barcode === 'string' ? detail.barcode : undefined,
        changedAt: typeof detail.last_change_status === 'string' ? detail.last_change_status : undefined, source: 'sync' });
      const current = await InvoiceModel.findById(invoice._id).select('tapinShipment').lean();
      if (!current?.tapinShipment || persisted.status !== detail.status ||
          !canChangeTapinAdminStatus(current.tapinShipment.status, current.tapinShipment.statusHistory ?? [], parsed.data.status)) {
        results.push({ id, ok: false, message: 'تغییر برای وضعیت فعلی مجاز نیست.' });
        continue;
      }
      sent = true;
      const changed = await changeTapinOrderStatus(shipment.orderId, parsed.data.status, shipment.shopId ?? undefined);
      await persistTapinStatus({ invoiceId: String(invoice._id), status: changed.status, barcode: changed.barcode, source: 'manual' });
      await advanceTapinInvoiceProgress(String(invoice._id));
      await InvoiceModel.updateOne({ _id: invoice._id }, { $push: { operationHistory: {
        id: owner, at: new Date(), actor: actorFromUser(user).name ?? String(user._id),
        kind: 'shipment_status', reason: parsed.data.reason, before: detail.status, after: changed.status,
      } } });
      logAuditLater({ action: 'update', entity: 'tapinShipment', entityId: id, entityLabel: invoice.number,
        summary: 'تغییر گروهی وضعیت مرسوله', actor: actorFromUser(user),
        changes: [{ field: 'status', before: detail.status, after: changed.status }], ...requestContext(request) });
      results.push({ id, ok: true });
    } catch (error) {
      const unknown = sent && !(error instanceof TapinError && error.status >= 400 && error.status < 500 && error.status !== 429);
      if (unknown) await InvoiceModel.updateOne({ _id: invoice._id, 'tapinShipment.actionLock.owner': owner },
        { $set: { 'tapinShipment.actionLock.state': 'unknown' } });
      results.push({ id, ok: false, message: unknown ? 'نتیجه نامشخص است؛ وضعیت را بررسی کنید.' :
        error instanceof Error ? error.message : 'عملیات انجام نشد.' });
    } finally {
      await InvoiceModel.updateOne({ _id: invoice._id, 'tapinShipment.actionLock.owner': owner, 'tapinShipment.actionLock.state': 'running' },
        { $unset: { 'tapinShipment.actionLock': 1 } });
    }
  }
  return NextResponse.json({ results, succeeded: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length });
}

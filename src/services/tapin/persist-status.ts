import { InvoiceModel } from '@/orders/models/Invoice';
import { parseTapinStatusTime } from './status-time';
import { acceptTapinTransition } from './status-transition';
import { tapinExceptionEvent } from './reconciliation-policy';
import { orderCorrelationId } from '@/orders/services/order-correlation';
import { normalizeTrackingCode } from '@/orders/services/tracking-code';

export type TapinStatusSource = 'register' | 'sync' | 'manual';

function parsedDate(value?: Date | string | null, fallback = new Date()) {
  return parseTapinStatusTime(value) ?? fallback;
}

export async function persistTapinStatus(input: {
  invoiceId: string;
  status: number;
  barcode?: string | null;
  changedAt?: Date | string | null;
  source: TapinStatusSource;
}) {
  const invoice = await InvoiceModel.findById(input.invoiceId)
    .select('tapinShipment.orderId tapinShipment.status tapinShipment.barcode tapinShipment.statusChangedAt tapinShipment.statusHistory tapinShipment.registeredAt')
    .lean();
  const shipment = invoice?.tapinShipment;
  if (!invoice || !shipment) return { found: false, changed: false, barcode: null, status: null };

  const barcode = normalizeTrackingCode(input.barcode) || normalizeTrackingCode(shipment.barcode);
  const changed = input.status !== shipment.status || barcode !== (shipment.barcode?.trim() || undefined);
  const now = new Date();
  const syncEntry = (outcome: 'changed' | 'unchanged' | 'ignored' | 'conflict') =>
    input.source === 'sync' ? { 'tapinShipment.syncHistory': {
      $each: [{ at: now, outcome, status: input.status }], $slice: -30,
    } } : {};
  const reportedChangedAt = input.changedAt ? parsedDate(input.changedAt, now) : null;
  const changedAt = reportedChangedAt ?? now;

  // Tapin reports can arrive out of order when a status request overlaps a
  // scheduled sync. Keep the newest known state when its event timestamp is
  // newer than the response being persisted.
  const knownChangedAt = shipment.statusChangedAt
    ? parsedDate(shipment.statusChangedAt, now)
    : shipment.statusHistory?.length
      ? parsedDate(shipment.statusHistory[shipment.statusHistory.length - 1]?.changedAt, now)
      : null;
  const accepted = acceptTapinTransition(shipment.status, shipment.statusHistory ?? [], input.status, reportedChangedAt);
  const sameCategoryOlder = input.status === shipment.status && reportedChangedAt && knownChangedAt && reportedChangedAt < knownChangedAt;
  const olderUnclassified = input.status !== shipment.status && ![5,7,8,9,10,11,12,13,14,15,16,17,18,70,71,72,82,83,102].includes(input.status) &&
    reportedChangedAt && knownChangedAt && reportedChangedAt < knownChangedAt;
  if (!accepted || sameCategoryOlder || olderUnclassified) {
    await InvoiceModel.updateOne({ _id: invoice._id }, {
      $set: { 'tapinShipment.syncedAt': now, 'tapinShipment.syncFailureCount': 0 },
      $unset: { 'tapinShipment.syncLastError': 1, 'tapinShipment.syncLastErrorAt': 1 },
      ...(input.source === 'sync' ? { $push: syncEntry('ignored') } : {}),
    });
    return { found: true, changed: false, barcode: shipment.barcode ?? null, status: shipment.status };
  }
  const set: Record<string, unknown> = {
    'tapinShipment.syncedAt': now,
    'tapinShipment.syncFailureCount': 0,
  };
  if (changed) {
    set['tapinShipment.status'] = input.status;
    set['tapinShipment.statusChangedAt'] = changedAt;
    if (barcode) set['tapinShipment.barcode'] = barcode;
  }

  const exception = tapinExceptionEvent(shipment.orderId, input.status);
  if (changed) {
    const oldBarcode = shipment.barcode?.trim();
    const changedWrite = await InvoiceModel.updateOne(
      {
        _id: invoice._id,
        'tapinShipment.status': shipment.status,
        'tapinShipment.barcode': oldBarcode ? oldBarcode : { $in: [null, ''] },
      },
      {
        $set: set,
        $unset: {
          'tapinShipment.syncLastError': 1,
          'tapinShipment.syncLastErrorAt': 1,
        },
        $push: {
          ...syncEntry('changed'),
          'tapinShipment.statusHistory': {
            $each: [
              ...(!(shipment.statusHistory ?? []).some(entry => entry.status === shipment.status)
                ? [{ status: shipment.status, barcode: shipment.barcode, changedAt: shipment.statusChangedAt ?? shipment.registeredAt ?? now, source: 'sync', correlationId: orderCorrelationId(invoice._id) }]
                : []),
              { status: input.status, barcode, changedAt, source: input.source, correlationId: orderCorrelationId(invoice._id) },
            ],
            $slice: -100,
          },
        },
      },
    );

    if (changedWrite.matchedCount === 0) {
      // Another refresh won the compare-and-set. Do not overwrite its newer
      // status with a response that may have arrived later but be older.
      await InvoiceModel.updateOne(
        { _id: invoice._id },
        {
          $set: { 'tapinShipment.syncedAt': now },
          $unset: {
            'tapinShipment.syncLastError': 1,
            'tapinShipment.syncLastErrorAt': 1,
          },
          ...(input.source === 'sync' ? { $push: syncEntry('conflict') } : {}),
        },
      );
      const current = await InvoiceModel.findById(invoice._id)
        .select('tapinShipment.barcode tapinShipment.status')
        .lean();
      return { found: true, changed: false, barcode: current?.tapinShipment?.barcode ?? null, status: current?.tapinShipment?.status ?? shipment.status };
    }
  } else {
    await InvoiceModel.updateOne(
      { _id: invoice._id, 'tapinShipment.status': input.status },
      {
        $set: set,
        $unset: {
          'tapinShipment.syncLastError': 1,
          'tapinShipment.syncLastErrorAt': 1,
        },
        ...(input.source === 'sync' ? { $push: syncEntry('unchanged') } : {}),
      },
    );
  }

  if (exception) {
    await InvoiceModel.updateOne(
      { _id: invoice._id, 'tapinShipment.status': input.status, 'telegramEvents.id': { $ne: exception.id } },
      { $set: { 'tapinShipment.exceptionEventStatus': input.status },
        $push: { telegramEvents: { ...exception, at: changedAt } } },
    );
    // Older records may already contain the event without the polling marker.
    await InvoiceModel.updateOne(
      { _id: invoice._id, 'tapinShipment.status': input.status, 'tapinShipment.exceptionEventStatus': { $ne: input.status }, 'telegramEvents.id': exception.id },
      { $set: { 'tapinShipment.exceptionEventStatus': input.status } },
    );
  }
  return { found: true, changed, barcode: barcode ?? null, status: input.status };
}

export async function recordTapinSyncFailure(invoiceId: string, error: unknown) {
  const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
  const at = new Date();
  await InvoiceModel.updateOne(
    ({ _id: invoiceId, 'tapinShipment.orderId': { $type: 'number' } } as import("mongoose").QueryFilter<Record<string, unknown>>),
    {
      $inc: { 'tapinShipment.syncFailureCount': 1 },
      $set: {
        'tapinShipment.syncLastError': message,
        'tapinShipment.syncLastErrorAt': at,
      },
      $push: { 'tapinShipment.syncHistory': { $each: [{ at, outcome: 'failed', error: message }], $slice: -30 } },
    },
  );
}

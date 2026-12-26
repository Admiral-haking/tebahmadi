import { InvoiceModel } from '@/orders/models/Invoice';
import { parseTapinStatusTime } from './status-time';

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
    .select('tapinShipment.status tapinShipment.barcode tapinShipment.statusChangedAt tapinShipment.statusHistory')
    .lean();
  const shipment = invoice?.tapinShipment;
  if (!invoice || !shipment) return { found: false, changed: false, barcode: null, status: null };

  const barcode = input.barcode?.trim() || shipment.barcode?.trim() || undefined;
  const changed = input.status !== shipment.status || barcode !== (shipment.barcode?.trim() || undefined);
  const now = new Date();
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
  if (
    input.source === 'sync' &&
    changed &&
    reportedChangedAt &&
    knownChangedAt &&
    reportedChangedAt < knownChangedAt
  ) {
    await InvoiceModel.updateOne(
      { _id: invoice._id },
      {
        $set: { 'tapinShipment.syncedAt': now },
        $unset: {
          'tapinShipment.syncLastError': 1,
          'tapinShipment.syncLastErrorAt': 1,
        },
      },
    );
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
          'tapinShipment.statusHistory': {
            $each: [{ status: input.status, barcode, changedAt, source: input.source }],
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
      },
    );
  }

  return { found: true, changed, barcode: barcode ?? null, status: input.status };
}

export async function recordTapinSyncFailure(invoiceId: string, error: unknown) {
  const message = error instanceof Error ? error.message.slice(0, 300) : 'خطای ناشناخته';
  await InvoiceModel.updateOne(
    ({ _id: invoiceId, 'tapinShipment.orderId': { $type: 'number' } } as import("mongoose").QueryFilter<Record<string, unknown>>),
    {
      $inc: { 'tapinShipment.syncFailureCount': 1 },
      $set: {
        'tapinShipment.syncLastError': message,
        'tapinShipment.syncLastErrorAt': new Date(),
      },
    },
  );
}

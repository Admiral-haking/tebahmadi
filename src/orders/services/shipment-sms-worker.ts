import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';
import { sendShipmentTrackingSms, shipmentSmsTemplateReady } from '@/lib/sms';
import { randomUUID } from 'node:crypto';
import { shipmentSmsFailure } from './shipment-sms-policy';

// A claimed message is never automatically resent after an uncertain response.
// SMS.ir does not provide an idempotency key for Verify requests.
export async function processShipmentSms(limit = 30) {
  await connectMongoose();
  let sent = 0, failed = 0, unknown = 0;
  const collection = InvoiceModel.collection;
  const now = new Date();
  await collection.updateMany(
    { shipmentSms: { $elemMatch: { state: 'sending', leaseUntil: { $lte: now } } } },
    { $set: { 'shipmentSms.$[entry].state': 'unknown', 'shipmentSms.$[entry].error': 'interrupted' } },
    { arrayFilters: [{ 'entry.state': 'sending', 'entry.leaseUntil': { $lte: now } }] },
  );
  // Keep pending messages untouched until the provider approves the template.
  if (!await collection.findOne({ shipmentSms: { $elemMatch: { state: 'pending' } } }, { projection: { _id: 1 } }) ||
      !await shipmentSmsTemplateReady()) return { sent, failed, unknown };
  for (let i = 0; i < Math.min(100, Math.max(0, limit)); i++) {
    const owner = randomUUID();
    const claimed = await collection.findOneAndUpdate(
      { shipmentSms: { $elemMatch: { state: 'pending' } } },
      { $set: { 'shipmentSms.$.state': 'sending', 'shipmentSms.$.owner': owner,
        'shipmentSms.$.leaseUntil': new Date(Date.now() + 60_000) } },
      { returnDocument: 'after', projection: { shipmentSms: 1, addressSnapshot: 1, number: 1, transportName: 1 } },
    );
    if (!claimed) break;
    const entry = claimed.shipmentSms.find((item: {owner?:string}) => item.owner === owner);
    if (!entry) continue;
    let state: 'sent' | 'failed' | 'unknown' = 'sent', error: string | undefined;
    try {
      await sendShipmentTrackingSms(String(claimed.addressSnapshot?.phone ?? ''), {
        trackingCode: entry.trackingCode, orderNumber: claimed.number, transportName: claimed.transportName ?? '',
      });
      sent++;
    } catch (e) {
      state = shipmentSmsFailure(e);
      error = state === 'failed' && e instanceof Error ? e.message : 'delivery_unknown';
      if (state === 'failed') failed++; else unknown++;
    }
    await collection.updateOne(
      { _id: claimed._id, shipmentSms: { $elemMatch: { id: entry.id, owner, state: 'sending' } } },
      { $set: { 'shipmentSms.$.state': state, 'shipmentSms.$.completedAt': new Date(),
        ...(error ? { 'shipmentSms.$.error': error } : {}) },
        $unset: { 'shipmentSms.$.owner': '', 'shipmentSms.$.leaseUntil': '' } },
    );
  }
  return { sent, failed, unknown };
}

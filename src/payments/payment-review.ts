import { InvoiceModel } from '@/orders/models/Invoice';
import { PaymentTransactionModel } from '@/models/Payment';

// Keep a single review event per transaction and reason, including on repeated callbacks.
export async function recordPaymentAmountReview(invoiceId: string, transactionId: string, reason: string) {
  const eventId = `payment-review:${transactionId}:${reason}`;
  const at = new Date();
  await InvoiceModel.updateOne(
    { _id: invoiceId, 'telegramEvents.id': { $ne: eventId } },
    {
      $set: { 'paymentMethodData.review': { transactionId, reason, at, state: 'open' } },
      $push: { telegramEvents: { id: eventId, kind: 'processing_error', reason, at } },
    },
  );
}

// Recover a process that stopped after reserving a request but before recording
// the gateway result. Never reissue the request automatically.
export async function scanStalledPaymentRequests(invoiceId?: string) {
  const rows = await PaymentTransactionModel.find({
    activePaymentGuard: true, status: 'initiated', createdAt: { $lt: new Date(Date.now() - 15 * 60_000) },
    ...(invoiceId ? { invoiceId } : {}),
  }).select('_id invoiceId').limit(100).lean();
  for (const row of rows) await recordPaymentAmountReview(String(row.invoiceId), String(row._id), 'payment_request_unknown');
  return rows.length;
}

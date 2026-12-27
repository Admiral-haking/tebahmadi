import { PaymentTransactionModel } from '@/models/Payment';
import { InvoiceModel } from '@/orders/models/Invoice';

let ready: Promise<unknown> | undefined;
// Production disables autoIndex. Fail closed if idempotency indexes cannot
// be installed, including when existing duplicate keys require review.
export function ensureCheckoutIdempotencyIndexes() {
  ready ??= Promise.all([
    PaymentTransactionModel.collection.createIndex(
      { invoiceId: 1, gateway: 1, requestKey: 1 },
      { unique: true, partialFilterExpression: { requestKey: { $type: 'string' } } },
    ),
    PaymentTransactionModel.collection.createIndex(
      { invoiceId: 1 },
      { unique: true, name: 'one_guarded_payment_per_invoice',
        partialFilterExpression: { activePaymentGuard: true,
          status: { $in: ['initiated', 'requested', 'redirected', 'verified', 'paid'] } } },
    ),
    InvoiceModel.collection.createIndex(
      { userId: 1, checkoutAttemptKey: 1 },
      { unique: true, name: 'userId_1_checkoutAttemptKey_1',
        partialFilterExpression: { userId: { $type: 'objectId' }, checkoutAttemptKey: { $type: 'string' } } },
    ),
  ]).catch(error => { ready = undefined; throw error; });
  return ready;
}

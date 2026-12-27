'use server';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import { connectMongoose } from '@/lib/mongoose';
import { hasPermission } from '@/lib/auth';
import UserModel from '@/models/User';
import { reconcileVerifiedPaymentReview } from '@/payments/paymentService';
import { PaymentTransactionModel } from '@/models/Payment';
import { InvoiceModel } from '@/orders/models/Invoice';
import { writeTelegramAudit } from '@/telegram/audit';
import { revalidatePath } from 'next/cache';

export async function reconcilePaymentReviewAction(invoiceId: string, transactionId: string, reason: string, reviewed: boolean) {
  const id = z.string().regex(/^[a-f0-9]{24}$/i);
  if (!id.safeParse(invoiceId).success || !id.safeParse(transactionId).success || !reviewed ||
      !z.string().trim().min(20).max(250).safeParse(reason).success) return false;
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return false;
  await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  if (!user?.roles.includes('admin') || !hasPermission(user, 'orders:write')) return false;
  try {
    const ok = await reconcileVerifiedPaymentReview(invoiceId, transactionId, String(user._id), reason.trim());
    if (ok) revalidatePath('/admin/orders/' + invoiceId);
    return ok;
  } catch { return false; }
}

// The provider must have been checked for an uncharged request. This only
// releases the local guard; it never creates or refunds a payment.
export async function releaseUnknownPaymentAction(invoiceId: string, transactionId: string, reason: string, confirmedNoCharge: boolean) {
  const id = z.string().regex(/^[a-f0-9]{24}$/i);
  if (!id.safeParse(invoiceId).success || !id.safeParse(transactionId).success || !confirmedNoCharge ||
      !z.string().trim().min(20).max(250).safeParse(reason).success) return false;
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return false;
  const mongo = await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  if (!user?.roles.includes('admin') || !hasPermission(user, 'orders:write')) return false;
  const tx = await PaymentTransactionModel.updateOne({
    _id: transactionId, invoiceId, status: 'initiated', activePaymentGuard: true,
    createdAt: { $lt: new Date(Date.now() - 15 * 60_000) },
  }, { $set: { status: 'failed', errorMessage: 'admin_confirmed_no_charge' } });
  if (!tx.modifiedCount) return false;
  await InvoiceModel.updateOne({ _id: invoiceId, 'paymentMethodData.review.transactionId': transactionId,
    'paymentMethodData.review.state': 'open' }, {
    $set: { 'paymentMethodData.review.state': 'resolved', 'paymentMethodData.review.resolvedAt': new Date() },
    $push: { operationHistory: { id: randomUUID(), at: new Date(), actor: String(user._id),
      kind: 'payment_review', reason: reason.trim(), before: 'initiated', after: 'failed' } },
  });
  await writeTelegramAudit(mongo.connection.db!, { action: 'release_payment_request', orderId: invoiceId,
    transactionId, user: String(user._id), reason: reason.trim() });
  revalidatePath('/admin/orders/' + invoiceId);
  return true;
}

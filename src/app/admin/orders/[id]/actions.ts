'use server';

import { revalidatePath } from 'next/cache';

import { updateInvoiceProgress, updateInvoiceStatus } from '@/orders/services/invoiceService';
import { cancelSnappPayPayment, settleTorobPayment, updateSnappPayPayment } from '@/payments/paymentService';
import type { InvoiceDocument } from '@/orders/models/Invoice';
import type { InvoiceProgressState } from '@/orders/constants/progress';
import { INVOICE_PROGRESS_STATES } from '@/orders/constants/progress';
import { invoiceStatusUpdateSchema } from '@/orders/validation/invoiceSchemas';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import { connectMongoose } from '@/lib/mongoose';
import { hasPermission } from '@/lib/auth';
import type { Permission } from '@/types';
import UserModel from '@/models/User';
import { z } from 'zod';

async function canManageOrders(permission: Permission = 'orders:write') {
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return false;
  await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  return Boolean(user && user.roles.some(role => role === 'admin' || role === 'manager') && hasPermission(user, permission));
}

export async function changeInvoiceStatusAction(invoiceId: string, status: InvoiceDocument['status']) {
  if (!await canManageOrders()) return { ok: false as const, reason: 'forbidden' };
  if (!invoiceStatusUpdateSchema.safeParse({ status }).success) return { ok: false as const, reason: 'invalid_status' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await updateInvoiceStatus(invoiceId, status);
  if (!result.ok) {
    return { ok: false as const, reason: result.reason };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const };
}

export async function changeInvoiceProgressAction(
  invoiceId: string,
  progress: InvoiceProgressState,
  trackingCode?: string,
) {
  if (!await canManageOrders()) return { ok: false as const, reason: 'forbidden' };
  if (!z.enum(INVOICE_PROGRESS_STATES).safeParse(progress).success) return { ok: false as const, reason: 'invalid_progress' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await updateInvoiceProgress(invoiceId, progress, { trackingCode });
  if (!result.ok) {
    return { ok: false as const, reason: result.reason };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const };
}

export async function settleTorobInvoiceAction(invoiceId: string) {
  if (!await canManageOrders('accounting:admin')) return { ok: false as const, reason: 'forbidden' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await settleTorobPayment(invoiceId);
  if (!result.ok) {
    return { ok: false as const, reason: result.reason };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const, alreadySettled: result.alreadySettled ?? false };
}

export async function updateSnappPayInvoiceAction(invoiceId: string, updateInput?: unknown) {
  if (!await canManageOrders('accounting:admin')) return { ok: false as const, reason: 'forbidden' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await updateSnappPayPayment(invoiceId, updateInput);
  if (!result.ok) {
    return { ok: false as const, reason: result.reason, code: result.code };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const, transactionId: result.transactionId };
}

export async function cancelSnappPayInvoiceAction(invoiceId: string) {
  if (!await canManageOrders('accounting:admin')) return { ok: false as const, reason: 'forbidden' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await cancelSnappPayPayment(invoiceId);
  if (!result.ok) {
    return { ok: false as const, reason: result.reason, code: result.code };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const, transactionId: result.transactionId };
}

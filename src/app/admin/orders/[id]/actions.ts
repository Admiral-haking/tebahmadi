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
import { InvoiceModel } from '@/orders/models/Invoice';
import { checklistHash, checklistLabels } from '@/telegram/checklist';
import type { Order } from '@/telegram/order';
import { writeTelegramAudit } from '@/telegram/audit';
import { savePackingEvidence, savePackageWeight } from '@/telegram/packing-records';
import { findPackingScan } from '@/telegram/packing-scan';
import { updateOrderRecipient } from '@/orders/services/recipient-update';

export async function updateOrderRecipientAction(invoiceId: string, value: unknown, version: string) {
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return { ok: false as const, reason: 'forbidden' };
  await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  if (!user || !user.roles.some(role => role === 'admin' || role === 'manager') || !hasPermission(user, 'orders:write'))
    return { ok: false as const, reason: 'forbidden' };
  const result = await updateOrderRecipient(invoiceId, value, String(user._id), version);
  if (result.ok) {
    revalidatePath('/admin/orders');
    revalidatePath('/admin/orders/' + invoiceId);
  }
  return result;
}

async function canManageOrders(permission: Permission = 'orders:write') {
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return false;
  await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  return Boolean(user && user.roles.some(role => role === 'admin' || role === 'manager') && hasPermission(user, permission));
}
export async function scanPackingItemAction(invoiceId:string,code:string) {
  if(!await canManageOrders()||!z.string().regex(/^[a-f0-9]{24}$/i).safeParse(invoiceId).success)
    return {ok:false as const};
  const order=await InvoiceModel.findById(invoiceId).lean();
  if(!order||order.status!=='paid')return {ok:false as const};
  const index=await findPackingScan(order as unknown as Order,code);
  return index===null?{ok:false as const}:{ok:true as const,index};
}

async function matchesVersion(invoiceId:string,version?:string) {
  if(!version)return true;
  if(!/^[a-f0-9]{24}$/i.test(invoiceId))return false;
  const order=await InvoiceModel.findById(invoiceId).select('updatedAt').lean();
  return Boolean(order&&order.updatedAt&&new Date(order.updatedAt).toISOString()===version);
}
export async function changeInvoiceStatusAction(invoiceId: string, status: InvoiceDocument['status'],version?:string,reason?:string) {
  if (!await canManageOrders()) return { ok: false as const, reason: 'forbidden' };
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth || !reason || reason.trim().length < 5 || reason.length > 250) return { ok: false as const, reason: 'reason_required' };
  if(!await matchesVersion(invoiceId,version))return {ok:false as const,reason:'invoice_progress_conflict'};
  if (!invoiceStatusUpdateSchema.safeParse({ status }).success) return { ok: false as const, reason: 'invalid_status' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await updateInvoiceStatus(invoiceId, status,undefined,undefined,version,{actor:auth.sub,reason:reason.trim()});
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
  version?:string,
  reason?:string,
  manualOverride?:boolean,
) {
  if (!await canManageOrders()) return { ok: false as const, reason: 'forbidden' };
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth) return { ok: false as const, reason: 'forbidden' };
  const requestedOverride = manualOverride === true;
  const normalizedReason = typeof reason === 'string' ? reason.trim() : '';
  if (requestedOverride && (normalizedReason.length < 5 || normalizedReason.length > 230))
    return { ok: false as const, reason: 'reason_required' };
  if(!await matchesVersion(invoiceId,version))return {ok:false as const,reason:'invoice_progress_conflict'};
  if (!z.enum(INVOICE_PROGRESS_STATES).safeParse(progress).success) return { ok: false as const, reason: 'invalid_progress' };
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const auditReason = requestedOverride
    ? `اصلاح دستی مدیر: ${normalizedReason}`
    : normalizedReason.length >= 5 && normalizedReason.length <= 250
      ? normalizedReason
      : 'تغییر مرحله از پنل مدیریت';
  const result = await updateInvoiceProgress(invoiceId, progress, {
    trackingCode,
    expectedVersion: version,
    manualOverride: requestedOverride,
    audit: { actor: auth.sub, reason: auditReason },
  });
  if (!result.ok) {
    return { ok: false as const, reason: result.reason };
  }

  revalidatePath('/admin/orders');
  revalidatePath(`/admin/orders/${invoiceId}`);

  return { ok: true as const };
}

export async function getPackingChecklistAction(invoiceId: string) {
  if (!await canManageOrders() || !z.string().regex(/^[a-f0-9]{24}$/i).safeParse(invoiceId).success) {
    return { ok: false as const };
  }
  const db = (await connectMongoose()).connection.db!;
  const settings = await db.collection('telegram_settings').findOne(
    { _id: 'main' as never },
    { projection: { 'settings.enabled': 1, 'settings.checklistRequired': 1 } },
  );
  if (!settings?.settings?.enabled || !settings.settings.checklistRequired) {
    return { ok: true as const, required: false, items: [], hash: '' };
  }
  const order = await InvoiceModel.findById(invoiceId).lean();
  if (!order) return { ok: false as const };
  const labels = checklistLabels(order as unknown as Order);
  const hash = checklistHash(labels);
  const state = await db.collection('telegram_checklists').findOne({ _id: invoiceId as never });
  const items = state?.labelsHash === hash ? state.items ?? {} : {};
  const overridden = Boolean(state?.override?.reason && state.override.orderVersion === String(order.updatedAt));
  return {
    ok: true as const, required: true, hash, overridden,
    packageWeightGrams:state?.labelsHash===hash?Number(state?.packageWeightGrams??0):0,
    evidence:state?.labelsHash===hash?(state?.evidence??{}) as Record<string,import('@/telegram/packing-evidence').PackingEvidence>:{},
    lines:order.lines.map(line=>({
      title:line.title,
      quantity:line.qty??line.requestedQty??1,
      variantSummary:line.variantSummary,
    })),
    items: labels.map((label, index) => ({ label, done: items[String(index)]?.done === true })),
  };
}

export async function savePackingEvidenceAction(invoiceId:string,hash:string,index:number,input:unknown,packageWeight=false) {
  if(!await canManageOrders()||!z.string().regex(/^[a-f0-9]{24}$/i).safeParse(invoiceId).success)
    return {ok:false};
  const db=(await connectMongoose()).connection.db!;
  const order=await InvoiceModel.findById(invoiceId).lean();
  if(!order)return {ok:false};
  const auth=await requireAuthenticatedUser('/admin/orders');
  const ok=packageWeight
    ?await savePackageWeight(db,order as unknown as Order,hash,Number(input),String(auth?.sub))
    :await savePackingEvidence(db,order as unknown as Order,hash,index,input,String(auth?.sub));
  if(ok)await writeTelegramAudit(db,{action:packageWeight?'package_weight':'packing_evidence',orderId:order._id,index,actor:auth?.sub});
  return {ok};
}

export async function setPackingChecklistItemAction(invoiceId: string, hash: string, index: number, done: boolean) {
  if (!await canManageOrders()) return { ok: false as const, reason: 'forbidden' };
  if (!z.string().regex(/^[a-f0-9]{24}$/i).safeParse(invoiceId).success ||
      !Number.isInteger(index) || index < 0 || typeof done !== 'boolean') {
    return { ok: false as const, reason: 'invalid' };
  }
  const db = (await connectMongoose()).connection.db!;
  const order = await InvoiceModel.findById(invoiceId).lean();
  if (!order || order.status !== 'paid' || order.progress?.current !== 'in-progress') {
    return { ok: false as const, reason: 'order_unavailable' };
  }
  const labels = checklistLabels(order as unknown as Order);
  if (checklistHash(labels) !== hash || index >= labels.length) {
    return { ok: false as const, reason: 'order_changed' };
  }
  const collection = db.collection('telegram_checklists');
  await collection.updateOne(
    { _id: invoiceId as never, labelsHash: { $ne: hash } },
    { $set: { labelsHash: hash, items: {}, evidence:{}, packageWeightGrams:0, updatedAt: new Date() } },
  );
  await collection.updateOne(
    { _id: invoiceId as never },
    { $setOnInsert: { labelsHash: hash, items: {} } },
    { upsert: true },
  );
  const auth = await requireAuthenticatedUser('/admin/orders');
  const changed = await collection.updateOne(
    { _id: invoiceId as never, labelsHash: hash },
    { $set: { [`items.${index}`]: { done, user: auth?.sub, at: new Date() }, updatedAt: new Date() } },
  );
  if (!changed.matchedCount) return { ok: false as const, reason: 'order_changed' };
  await writeTelegramAudit(db, { action: 'web_checklist', orderId: invoiceId, index, done, actor: auth?.sub });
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

export async function updateSnappPayInvoiceAction(invoiceId: string, updateInput?: unknown, reason?:string) {
  if (!await canManageOrders('accounting:admin')) return { ok: false as const, reason: 'forbidden' };
  const auth=await requireAuthenticatedUser('/admin/orders');
  if(!auth||!reason||reason.trim().length<5||reason.length>250) return {ok:false as const,reason:'reason_required'};
  if (!invoiceId) {
    return { ok: false as const, reason: 'missing_id' };
  }

  const result = await updateSnappPayPayment(invoiceId, updateInput,{actor:auth.sub,reason:reason.trim()});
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

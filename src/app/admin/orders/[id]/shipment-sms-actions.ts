'use server';

import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import { connectMongoose } from '@/lib/mongoose';
import { hasPermission } from '@/lib/auth';
import UserModel from '@/models/User';
import { InvoiceModel } from '@/orders/models/Invoice';
import { writeTelegramAudit } from '@/telegram/audit';
import { revalidatePath } from 'next/cache';

const invoiceIdSchema=z.string().regex(/^[a-f0-9]{24}$/i);
const entryIdSchema=z.string().regex(/^[a-f0-9]{64}$/);
async function actor() {
  const auth=await requireAuthenticatedUser('/admin/orders');
  if(!auth)return null;
  await connectMongoose();
  const user=await UserModel.findById(auth.sub);
  return user&&user.roles.some(r=>r==='admin'||r==='manager')&&hasPermission(user,'orders:write')?String(user._id):null;
}
export async function getShipmentSmsAction(invoiceId:string) {
  if(!invoiceIdSchema.safeParse(invoiceId).success||!await actor())return {ok:false as const};
  const order=await InvoiceModel.findById(invoiceId).select('shipmentSms').lean();
  if(!order)return {ok:false as const};
  return {ok:true as const,entries:(order.shipmentSms??[]).map(e=>({
    id:e.id,state:e.state,trackingCode:e.trackingCode,error:e.error,createdAt:e.createdAt?.toISOString(),
  }))};
}
export async function retryShipmentSmsAction(invoiceId:string,entryId:string,reason:string,reviewed:boolean) {
  if(!invoiceIdSchema.safeParse(invoiceId).success||!entryIdSchema.safeParse(entryId).success||
    !z.string().trim().min(10).max(250).safeParse(reason).success)return {ok:false as const};
  const user=await actor();
  if(!user)return {ok:false as const};
  const states=reviewed?['failed','unknown']:['failed'];
  const result=await InvoiceModel.collection.updateOne(
    {_id:new (await import('mongoose')).Types.ObjectId(invoiceId),shipmentSms:{$elemMatch:{id:entryId,state:{$in:states}}}},
    {$set:{'shipmentSms.$.state':'pending'},$unset:{'shipmentSms.$.error':'','shipmentSms.$.completedAt':'',
      'shipmentSms.$.owner':'','shipmentSms.$.leaseUntil':''}},
  );
  if(!result.matchedCount)return {ok:false as const};
  const db=(await connectMongoose()).connection.db!;
  await writeTelegramAudit(db,{action:'shipment_sms_retry',orderId:invoiceId,entryId,user,reason:reason.trim(),reviewed,at:new Date()});
  revalidatePath('/admin/orders/'+invoiceId);
  return {ok:true as const};
}

'use server';
import { z } from 'zod';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import { connectMongoose } from '@/lib/mongoose';
import { hasPermission } from '@/lib/auth';
import UserModel from '@/models/User';
import { InvoiceModel } from '@/orders/models/Invoice';
import { writeTelegramAudit } from '@/telegram/audit';
import { revalidatePath } from 'next/cache';

async function actor() {
  const auth=await requireAuthenticatedUser('/admin/orders');
  if(!auth)return null;
  await connectMongoose();
  const user=await UserModel.findById(auth.sub);
  return user&&user.roles.includes('admin')&&hasPermission(user,'orders:write')?String(user._id):null;
}
const idSchema=z.string().regex(/^[a-f0-9]{24}$/i);
export async function getTransitionReviewAction(id:string) {
  if(!idSchema.safeParse(id).success||!await actor())return null;
  const order=await InvoiceModel.findById(id).select('statusTransitionLock').lean();
  return order?.statusTransitionLock??null;
}
export async function releaseTransitionLockAction(id:string,owner:string,reason:string,reviewed:boolean) {
  if(!idSchema.safeParse(id).success||!reviewed||!z.string().uuid().safeParse(owner).success||
    !z.string().trim().min(20).max(250).safeParse(reason).success)return false;
  const user=await actor();
  if(!user)return false;
  const cutoff=new Date(Date.now()-15*60*1000);
  const result=await InvoiceModel.updateOne({_id:id,'statusTransitionLock.owner':owner,'statusTransitionLock.startedAt':{$lt:cutoff}},
    {$unset:{statusTransitionLock:''}});
  if(!result.modifiedCount)return false;
  await writeTelegramAudit((await connectMongoose()).connection.db!,{action:'release_status_lock',orderId:id,user,reason:reason.trim(),at:new Date()});
  revalidatePath('/admin/orders/'+id);
  return true;
}

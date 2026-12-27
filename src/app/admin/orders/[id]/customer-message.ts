'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireAuthenticatedUser } from '@/lib/require-auth';
import { connectMongoose } from '@/lib/mongoose';
import { hasPermission } from '@/lib/auth';
import UserModel from '@/models/User';
import { InvoiceModel } from '@/orders/models/Invoice';

export async function publishOrderMessage(id: string, value: string) {
  const auth = await requireAuthenticatedUser('/admin/orders');
  if (!auth || !/^[a-f0-9]{24}$/i.test(id)) return { ok:false };
  await connectMongoose();
  const user = await UserModel.findById(auth.sub);
  if (!user || !user.roles.some(role => role === 'admin' || role === 'manager') || !hasPermission(user, 'orders:write'))
    return { ok:false };
  const text = value.trim();
  if (text.length < 5 || text.length > 1000) return { ok:false };
  const message = { id:randomUUID(), at:new Date(), actor:String(user._id), text };
  const result = await InvoiceModel.updateOne({ _id:id }, { $push:{ customerMessages:message } });
  if (!result.matchedCount) return { ok:false };
  revalidatePath('/orders');
  revalidatePath('/admin/orders/' + id);
  return { ok:true };
}

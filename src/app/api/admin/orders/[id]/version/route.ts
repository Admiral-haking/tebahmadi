import { Types } from 'mongoose';
import type { NextRequest } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { InvoiceModel } from '@/orders/models/Invoice';

export async function GET(request:NextRequest,context:{params:Promise<{id:string}>}) {
  const user=await requirePermission(request,'orders:read');
  if(!user.roles.some(role=>role==='admin'||role==='manager'))
    return Response.json({error:'forbidden'},{status:403});
  const {id}=await context.params;
  if(!Types.ObjectId.isValid(id))return Response.json({error:'invalid_id'},{status:400});
  await connectMongoose();
  const invoice=await InvoiceModel.findById(id).select('updatedAt').lean();
  if(!invoice)return Response.json({error:'not_found'},{status:404});
  return Response.json({version:invoice.updatedAt},{headers:{'Cache-Control':'private, no-store'}});
}

import { randomBytes } from 'node:crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requirePermission, HttpError } from '@/lib/auth';
import { connectMongoose } from '@/lib/mongoose';
import { operationFilter, tehranDateBoundary } from '../operation-filters';

const querySchema=z.string().max(800).refine(value=>{
  const p=new URLSearchParams(value);
  const allowed=new Set(['operation','assignee','payment','shipping','from','to','status','q']);
  return [...p.keys()].every(k=>allowed.has(k)&&p.getAll(k).length===1)&&
    (!p.has('operation')||Boolean(operationFilter(p.get('operation'))))&&
    (!p.has('from')||Boolean(tehranDateBoundary(p.get('from'))))&&
    (!p.has('to')||Boolean(tehranDateBoundary(p.get('to'))))&&
    (!p.has('assignee')||/^\d{1,20}$/.test(p.get('assignee')??''))&&
    (!p.has('payment')||/^[a-z0-9_-]{1,32}$/.test(p.get('payment')??''))&&
    (!p.has('status')||['draft','pending','paid','canceled','refunded'].includes(p.get('status')??''))&&
    (p.get('shipping')??'').length<=80&&(p.get('q')??'').length<=100;
});
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('save'),name:z.string().trim().min(1).max(50),query:querySchema}),
  z.object({action:z.literal('delete'),id:z.string().regex(/^[a-f0-9]{24}$/)}),
]);
function error(e:unknown) {
  return Response.json({error:'درخواست انجام نشد'}, {status:e instanceof HttpError?e.status:400});
}
async function context(req:NextRequest) {
  const user=await requirePermission(req,'orders:read');
  const db=(await connectMongoose()).connection.db!;
  return {owner:String(user._id),collection:db.collection('order_filter_presets')};
}
export async function GET(req:NextRequest) {
  try {
    const {owner,collection}=await context(req);
    const presets=await collection.find({_id:owner as never},{projection:{presets:1}}).toArray();
    return Response.json({presets:presets[0]?.presets??[]},{headers:{'Cache-Control':'private, no-store'}});
  } catch(e){return error(e);}
}
export async function POST(req:NextRequest) {
  try {
    if(req.headers.get('sec-fetch-site')==='cross-site'||req.headers.get('content-type')?.split(';')[0]!=='application/json')
      return Response.json({error:'درخواست نامعتبر'}, {status:403});
    const {owner,collection}=await context(req);
    const cmd=command.parse(await req.json());
    if(cmd.action==='delete') {
      await collection.updateOne({_id:owner as never},{$pull:{presets:{id:cmd.id}} as never});
    } else {
      const preset={id:randomBytes(12).toString('hex'),name:cmd.name,query:cmd.query,createdAt:new Date()};
      await collection.updateOne({_id:owner as never},{$setOnInsert:{presets:[]}},{upsert:true});
      const saved=await collection.updateOne({_id:owner as never,$expr:{$lt:[{$size:{$ifNull:['$presets',[]]}},20]}},
        {$push:{presets:preset} as never});
      if(!saved.matchedCount)return Response.json({error:'حداکثر ۲۰ فیلتر قابل ذخیره است'}, {status:409});
    }
    return Response.json({ok:true});
  } catch(e){return error(e);}
}

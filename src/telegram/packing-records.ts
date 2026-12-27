import type { Db } from 'mongodb';
import type { Order } from './order';
import { checklistHash, checklistLabels } from './checklist';
import { packingEvidenceInput } from './packing-evidence';

export async function savePackingEvidence(db:Db,order:Order,hash:string,index:number,input:unknown,actor:string) {
  const parsed=packingEvidenceInput.safeParse(input);
  if(!parsed.success||!Number.isInteger(index)||index<0||index>10000||!order.lines?.[index]||
    hash!==checklistHash(checklistLabels(order))||order.status!=='paid'||
    ['packaged-posted','order-finished'].includes(order.progress?.current??''))return false;
  const records=db.collection('telegram_checklists');
  await records.updateOne({_id:String(order._id) as never},
    {$setOnInsert:{labelsHash:hash,items:{},updatedAt:new Date()}},{upsert:true});
  const result=await records.updateOne({_id:String(order._id) as never,labelsHash:hash},
    {$set:{['evidence.'+index]:{...parsed.data,user:actor,at:new Date()},updatedAt:new Date()}});
  return result.matchedCount===1;
}
export async function savePackageWeight(db:Db,order:Order,hash:string,weight:number,actor:string) {
  if(!Number.isFinite(weight)||weight<=0||weight>1000000||order.status!=='paid'||
    ['packaged-posted','order-finished'].includes(order.progress?.current??'')||
    hash!==checklistHash(checklistLabels(order)))return false;
  const result=await db.collection('telegram_checklists').updateOne({_id:String(order._id) as never,labelsHash:hash},
    {$set:{packageWeightGrams:weight,packageWeightBy:actor,updatedAt:new Date()}});
  return result.matchedCount===1;
}

import mongoose from "mongoose";
import { createHash } from "node:crypto";
import type { Order } from "./order";
import { packingEvidenceSummary, type PackingEvidence } from './packing-evidence';

export function checklistLabels(order:Order) {
  return [
    ...(order.lines??[]).map(l=>(l.title??"")+" × "+(l.qty??l.requestedQty??1)+" "+(l.variantSummary??"")+" "+String(l.variantId??l.sku??"")),
    ...(order.campaignSnapshot?.gifts??[]).map(g=>"🎁 "+g.title),
    "اقلام جانبی","فاکتور","توضیحات مشتری","بررسی نهایی بسته",
  ];
}
export async function packingReady(order:Order, force=false) {
  const db=mongoose.connection.db;
  if(!db)return false;
  const settings=await db.collection("telegram_settings").findOne({_id:"main" as never},{projection:{"settings.enabled":1,"settings.checklistRequired":1}});
  if(!force&&(!settings?.settings?.enabled||!settings.settings.checklistRequired))return true;
  const state=await db.collection("telegram_checklists").findOne({_id:String(order._id) as never});
  if(state?.override?.reason&&state.override.orderVersion===String((order as {updatedAt?:unknown}).updatedAt))return true;
  const labels=checklistLabels(order);
  return state?.labelsHash===checklistHash(labels)&&labels.every((_,i)=>state?.items?.[i]?.done===true)&&
    packingEvidenceSummary(order,(state?.evidence??{}) as Record<string,PackingEvidence>).complete&&
    typeof state?.packageWeightGrams==='number'&&state.packageWeightGrams>0;
}
export function checklistHash(labels:string[]) {
  // Stable digest prevents completed indices from applying to a changed order.
  return createHash("sha256").update(JSON.stringify(labels)).digest("hex") as string;
}

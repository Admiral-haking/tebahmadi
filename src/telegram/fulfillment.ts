import { randomUUID } from "node:crypto";
import { InvoiceModel } from "@/orders/models/Invoice";
import { packingReady } from "./checklist";
import type { Order } from "./order";

export type FulfillmentAction="confirmed"|"packing"|"packed";
type Fulfillment={confirmedAt?:Date;packingAt?:Date;packedAt?:Date};
export function canRecordFulfillment(action:FulfillmentAction,state:Fulfillment) {
  if(action==="confirmed")return !state.confirmedAt;
  if(action==="packing")return !state.packingAt&&!state.packedAt;
  return Boolean(state.packingAt)&&!state.packedAt;
}

// The state and notification are committed in the same invoice update.
export async function recordFulfillment(orderId:string,action:FulfillmentAction,actor:string) {
  const order=await InvoiceModel.findById(orderId).lean();
  if(!order||order.status!=="paid"||order.statusTransitionLock||order.progress?.current==="packaged-posted"||order.progress?.current==="order-finished")return false;
  const state=(order as unknown as {fulfillment?:Fulfillment}).fulfillment??{};
  if(!canRecordFulfillment(action,state))return false;
  if(action==="packed"&&!await packingReady(order as unknown as Order,true))return false;
  const field=({confirmed:"confirmedAt",packing:"packingAt",packed:"packedAt"} as const)[action];
  const now=new Date();
  const result=await InvoiceModel.updateOne(
    {_id:order._id,status:"paid",updatedAt:order.updatedAt,statusTransitionLock:{$exists:false},["fulfillment."+field]:{$exists:false}},
    {$set:{["fulfillment."+field]:now,["fulfillment."+action+"By"]:actor},
      $push:{telegramEvents:{id:randomUUID(),kind:action,at:now}}},
  );
  return result.modifiedCount===1;
}

import { randomUUID } from 'node:crypto';
import { InvoiceModel } from '@/orders/models/Invoice';
import { tapinOperationalStatus } from '@/services/tapin/operational-status';
import { TAPIN_STATUS_LABELS, tapinStatusAdvancesToShipment, tapinStatusMeansDelivered } from '@/services/tapin/statuses';
import { orderCorrelationId } from './order-correlation';

type OrderState={status?:string;paidAt?:Date|string;createdAt?:Date|string;progress?:{current?:string;packagedPostedTrackingNumber?:string};
  fulfillment?:{packingAt?:Date|string;packedAt?:Date|string};
  tapinShipment?:{status:number;barcode?:string;statusHistory?:Array<{status:number}>;syncFailureCount?:number}|null};
export type IncidentKind='paid_unprepared'|'packing_stalled'|'missing_tracking'|'status_mismatch'|'tapin_failure'|'unknown_tapin_status';
export function detectOrderIncidents(order:OrderState,now:Date):IncidentKind[] {
  if(order.status!=='paid')return [];
  const found:IncidentKind[]=[];
  const current=order.progress?.current;
  const paid=new Date(order.paidAt??order.createdAt??0).getTime();
  if(!current&&paid>0&&now.getTime()-paid>=24*3600000)found.push('paid_unprepared');
  const packingAt=new Date(order.fulfillment?.packingAt??0).getTime();
  if(packingAt>0&&!order.fulfillment?.packedAt&&(!current||current==='in-progress')&&now.getTime()-packingAt>=24*3600000)found.push('packing_stalled');
  if((current==='packaged-posted'||current==='order-finished')&&!order.progress?.packagedPostedTrackingNumber&&!order.tapinShipment?.barcode)found.push('missing_tracking');
  const shipment=order.tapinShipment;
  if(shipment) {
    const postal=tapinOperationalStatus(shipment.status,shipment.statusHistory??[]);
    if((postal!==null&&tapinStatusMeansDelivered(postal)&&current!=='order-finished')||
      (postal!==null&&tapinStatusAdvancesToShipment(postal)&&!['packaged-posted','order-finished'].includes(current??'')))
      found.push('status_mismatch');
    if((shipment.syncFailureCount??0)>0)found.push('tapin_failure');
    if(shipment.status===74||!(String(shipment.status) in TAPIN_STATUS_LABELS))
      found.push('unknown_tapin_status');
  }
  return found;
}
export async function scanOrderIncidents() {
  const now=new Date();
  const filter={$or:[
    {status:'paid','progress.current':{$in:[null,'','in-progress','packaged-posted']}},
    {status:'paid','tapinShipment.status':{$in:[5,7,8,9,10,11,12,13,14,15,16,17,18,82,83,102]},'progress.current':{$ne:'order-finished'}},
    {status:'paid','tapinShipment.syncFailureCount':{$gt:0}},
    {status:'paid','fulfillment.packingAt':{$lt:new Date(now.getTime()-24*3600000)},'fulfillment.packedAt':{$exists:false}},
    {status:'paid','tapinShipment.status':{$exists:true,$nin:Object.keys(TAPIN_STATUS_LABELS).map(Number)}},
    {status:'paid','tapinShipment.status':74},
    {operationalIncidents:{$exists:true}},
  ]};
  const cursor=InvoiceModel.find(filter as import('mongoose').QueryFilter<Record<string,unknown>>)
    .select('status paidAt createdAt progress fulfillment tapinShipment operationalIncidents').lean().cursor();
  let checked=0,opened=0;
  try {
    for await(const order of cursor) {
      checked++;
      const kinds=detectOrderIncidents(order as OrderState,now);
      for(const kind of kinds) {
        const path='operationalIncidents.'+kind;
        const result=await InvoiceModel.updateOne({_id:order._id,[path+'.active']:{$ne:true}},
          {$push:{telegramEvents:{id:'incident:'+randomUUID(),kind:kind==='paid_unprepared'||kind==='packing_stalled'?'processing_error':'shipment_exception',at:now,reason:kind,correlationId:orderCorrelationId(order._id)}},
            $set:{[path]:{active:true,openedAt:now}}});
        opened+=result.modifiedCount;
      }
      const previous=(order.operationalIncidents??{}) as Record<string,{active?:boolean}>;
      for(const [kind,state] of Object.entries(previous)) {
        if(state.active&&!kinds.includes(kind as IncidentKind)&&/^[a-z_]+$/.test(kind))
          await InvoiceModel.updateOne({_id:order._id,['operationalIncidents.'+kind+'.active']:true},
            {$set:{['operationalIncidents.'+kind+'.active']:false,['operationalIncidents.'+kind+'.resolvedAt']:now}});
      }
    }
  } finally {await cursor.close();}
  return {checked,opened};
}

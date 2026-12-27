import { createHash } from 'node:crypto';
import { tapinOperationalStatus } from './operational-status';
import { TAPIN_TERMINAL_STATUSES, tapinStatusAdvancesToShipment, tapinStatusMeansDelivered } from './statuses';
import { normalizeTrackingCode } from '@/orders/services/tracking-code';

type Shipment = { exceptionEventStatus?:number; orderId?:number; status:number; barcode?:string|null; statusHistory?:Array<{status:number}> };
type Order = { telegramEvents?:Array<{id:string}>; status?:string; progress?:{current?:string;packagedPostedTrackingNumber?:string|null}|null; tapinShipment?:Shipment|null };

// A terminal provider state can still require a local transition after a failed write.
export function shipmentNeedsReconciliation(order:Order) {
  const shipment=order.tapinShipment;
  if(!shipment)return false;
  const operational=tapinOperationalStatus(shipment.status,shipment.statusHistory);
  if(order.status==='paid'&&operational!==null&&tapinStatusAdvancesToShipment(operational)) {
    const current=order.progress?.current;
    const code=normalizeTrackingCode(shipment.barcode);
    if(!current||current==='in-progress')return true;
    if(current==='order-finished'&&!code)return true;
    if(current==='packaged-posted'&&(tapinStatusMeansDelivered(operational)||
      (code&&order.progress?.packagedPostedTrackingNumber!==code)))return true;
  }
  const exception=shipment.orderId===undefined?null:tapinExceptionEvent(shipment.orderId,shipment.status);
  if(exception && (shipment.exceptionEventStatus!==shipment.status || !order.telegramEvents?.some(event=>event.id===exception.id)))return true;
  return !TAPIN_TERMINAL_STATUSES.includes(shipment.status as never);
}

// Include terminal records with a potentially unfinished local transition.
// The in-memory policy verifies the actual operational evidence.
export function tapinSyncSelection() {
  return {
    'tapinShipment.orderId':{$type:'number'},
    $or:[
      {'tapinShipment.status':{$nin:[...TAPIN_TERMINAL_STATUSES]}},
      {'tapinShipment.status':{$in:[7,17]},status:'paid','progress.current':{$ne:'order-finished'}},
      {'tapinShipment.status':{$in:[7,17]},status:'paid','tapinShipment.barcode':{$not:/^[a-zA-Z0-9-]{4,80}$/}},
      {'tapinShipment.status':{$in:[11,83,102]},status:'paid','progress.current':{$nin:['packaged-posted','order-finished']}},
      {'tapinShipment.status':{$in:[11,80,83,102]},$expr:{$ne:['$tapinShipment.status',{$ifNull:['$tapinShipment.exceptionEventStatus',-9999]}]}},
    ],
  };
}

const exceptions=new Set([3,4,6,9,10,11,12,18,80,81,83,102]);
export function tapinExceptionEvent(shipmentId:string|number,status:number) {
  if(!exceptions.has(status))return null;
  const id='tapin:'+createHash('sha256').update(JSON.stringify([String(shipmentId),status])).digest('hex');
  return {id,kind:'shipment_exception' as const};
}

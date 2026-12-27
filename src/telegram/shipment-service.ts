import { InvoiceModel } from "@/orders/models/Invoice";
import { changeTapinOrderStatus, getTapinOrderStatuses } from "@/services/tapin/orders";
import { persistTapinStatus } from "@/services/tapin/persist-status";
import { advanceTapinInvoiceProgress } from "@/services/tapin/sync";
import { canChangeTapinAdminStatus } from "@/services/tapin/operational-status";
import { randomUUID } from "node:crypto";
import { TapinError } from "@/services/tapin/client";
import { getTapinOrder } from "@/services/tapin/orders";
import type { Shipment } from "./shipment-view";

const failure=(message:string)=>({ok:false as const,message});
const unavailable=()=>failure("ارتباط با تاپین برقرار نشد. کمی بعد دوباره استعلام بگیرید.");

export async function refreshTelegramShipment(invoiceId:string, shipment?:(Pick<Shipment,"orderId">&{shopId?:string})|null) {
  if(!shipment?.orderId)return failure("مرسوله تاپین ثبت نشده است.");
  try {
    const response=await getTapinOrderStatuses([shipment.orderId],shipment.shopId);
    const remote=response.list?.find(item=>item.order_id===shipment.orderId);
    if(!remote)return failure("تاپین وضعیت این مرسوله را برنگرداند.");
    const saved=await persistTapinStatus({invoiceId,status:remote.status,barcode:remote.barcode,changedAt:remote.last_change_status,source:"sync"});
    if(!saved.found)return failure("مرسوله دیگر در دسترس نیست.");
    await advanceTapinInvoiceProgress(invoiceId);
    const order=await InvoiceModel.findById(invoiceId).lean();
    return order?{ok:true as const,order}:failure("سفارش یافت نشد.");
  } catch {
    return unavailable();
  }
}

export async function changeTelegramShipment(invoiceId:string,next:number,version:string) {
  if(![1,2].includes(next))return failure("مرحله درخواستی مجاز نیست.");
  const order=await InvoiceModel.findById(invoiceId).lean();
  const shipment=order?.tapinShipment;
  if(!order||!shipment?.orderId)return failure("مرسوله ثبت نشده است.");
  if(String(order.updatedAt??"")!==version||
     !canChangeTapinAdminStatus(shipment.status,shipment.statusHistory??[],next))
    return failure("وضعیت مرسوله تغییر کرده است. دوباره استعلام بگیرید.");
  const owner=randomUUID();
  const claim=await InvoiceModel.updateOne({_id:invoiceId,'tapinShipment.actionLock':{$exists:false},updatedAt:order.updatedAt},
    {$set:{'tapinShipment.actionLock':{owner,startedAt:new Date(),target:next,state:'running'}}},{timestamps:false});
  if(!claim.matchedCount)return failure("عملیات دیگری در حال بررسی است. وضعیت را تازه‌سازی کنید.");
  let sent=false;
  try {
    const remote=await getTapinOrder(shipment.orderId,shipment.shopId??undefined);
    if(typeof remote.status!=='number'||remote.status!==shipment.status)
      return failure("وضعیت تاپین تغییر کرده است. ابتدا دوباره استعلام بگیرید.");
    sent=true;
    const changed=await changeTapinOrderStatus(shipment.orderId,next,shipment.shopId??undefined);
    const saved=await persistTapinStatus({invoiceId,status:changed.status,barcode:changed.barcode,source:"manual"});
    if(saved.found)await advanceTapinInvoiceProgress(invoiceId);
    const fresh=await InvoiceModel.findById(invoiceId).lean();
    return fresh?{ok:true as const,order:fresh}:failure("سفارش یافت نشد.");
  } catch (error) {
    if(sent&&!(error instanceof TapinError&&error.status>=400&&error.status<500&&error.status!==429))
      await InvoiceModel.updateOne({_id:invoiceId,'tapinShipment.actionLock.owner':owner},
        {$set:{'tapinShipment.actionLock.state':'unknown'}});
    return failure(sent?"نتیجه ثبت قطعی نیست. پیش از تلاش دوباره وضعیت تاپین را استعلام کنید.":"دریافت وضعیت تاپین ناموفق بود.");
  } finally {
    await InvoiceModel.updateOne({_id:invoiceId,'tapinShipment.actionLock.owner':owner,'tapinShipment.actionLock.state':'running'},
      {$unset:{'tapinShipment.actionLock':1}});
  }
}

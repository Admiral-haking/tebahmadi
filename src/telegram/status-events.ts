import { randomUUID } from "node:crypto";
import type { EventKind } from "./order";

export function statusTelegramEvents(status:string,shippingDeferred:number|undefined,at:Date) {
  const kinds:EventKind[]=[status==="paid"?"paid":status==="canceled"?"canceled":status==="refunded"?"refunded":"pending"];
  if(status==="paid"&&typeof shippingDeferred==="number"&&Number.isSafeInteger(shippingDeferred)&&shippingDeferred>0)kinds.push("payment_partial");
  kinds.push("status_changed");
  return kinds.map(kind=>({id:randomUUID(),kind,at,...(kind==="payment_partial"?{amount:shippingDeferred}:{})}));
}

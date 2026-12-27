import type {EventKind} from "./order";

type TimedEvent={kind:EventKind;at:Date|string};
// The specific event already communicates the transition. Keep standalone
// status changes and respect installations that only enable generic events.
export function redundantNotification(kind:EventKind,at:Date|string,events:TimedEvent[],enabled?:EventKind[],routes:Partial<Record<EventKind,number>>={}) {
  if(kind!=="pending"&&kind!=="status_changed")return false;
  const specific:EventKind[]=["created","paid","payment_failed","payment_partial","canceled","refunded","preparing","packing","packed","shipped","delivered","tracking"];
  return events.some(e=>specific.includes(e.kind)&&(!enabled||enabled.includes(e.kind))&&
    new Date(e.at).getTime()===new Date(at).getTime()&&
    (kind!=="pending"||e.kind==="created")&&(routes[e.kind]??0)===(routes[kind]??0));
}

// Automatic notices show the ordered variant's primary image. A requested
// gallery may include its other images, each at most once.
export function orderPhotoIds(variantIds:string[],snapshotId:string|undefined,gallery:boolean) {
  const ids=[...new Set([...(snapshotId?[snapshotId]:[]),...variantIds].filter(Boolean))];
  return gallery?ids:ids.slice(0,1);
}

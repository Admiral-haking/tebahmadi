const financial = [70, 71, 72];
const terminal = [7, 11, 17, 80, 83, 102];

type Shipment = { status:number; statusChangedAt?:Date|string|null; registeredAt?:Date|string|null;
  statusHistory?:Array<{status:number;changedAt?:Date|string|null}> };

// Financial events do not reset the clock for a parcel's operational progress.
export function tapinStalledSince(shipment:Shipment):Date|null {
  if(terminal.includes(shipment.status))return null;
  let value=shipment.statusChangedAt??shipment.registeredAt;
  if(financial.includes(shipment.status)) {
    const last=[...(shipment.statusHistory??[])].reverse().find(e=>!financial.includes(e.status));
    value=last?.changedAt??shipment.registeredAt;
    if(last&&terminal.includes(last.status))return null;
  }
  if(!value)return null;
  const date=new Date(value);
  return Number.isFinite(date.getTime())?date:null;
}

export function tapinStalledQuery(now=new Date()) {
  const cutoff=new Date(now.getTime()-3*86400000);
  // Match the same last nonfinancial history entry used by tapinStalledSince.
  const lastOperational={$arrayElemAt:[{$filter:{input:{$ifNull:['$tapinShipment.statusHistory',[]]},
    as:'event',cond:{$not:[{$in:['$$event.status',financial]}]}}},-1]};
  const since={$cond:[{$in:['$tapinShipment.status',financial]},
    {$ifNull:['$$last.changedAt','$tapinShipment.registeredAt']},
    {$ifNull:['$tapinShipment.statusChangedAt','$tapinShipment.registeredAt']}]};
  return {'tapinShipment.orderId':{$type:'number'},'tapinShipment.status':{$nin:terminal},
    $expr:{$let:{vars:{last:lastOperational},in:{$and:[
      {$not:[{$in:[{$ifNull:['$$last.status',-9999]},terminal]}]},
      {$eq:[{$type:since},'date']},{$lt:[since,cutoff]},
    ]}}}};
}

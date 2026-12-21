import { DateTime } from "luxon";
import type {Db} from "mongodb";
import { z } from "zod";

export const reportPeriod=z.object({
  start:z.iso.date(),
  end:z.iso.date(),
}).transform(({start,end},ctx)=>{
  const zone="Asia/Tehran";
  const from=DateTime.fromISO(start,{zone});
  const until=DateTime.fromISO(end,{zone}).plus({days:1});
  if(!from.isValid||!until.isValid||until<=from||until.diff(from,"days").days>93){
    ctx.addIssue({code:"custom",message:"بازه باید بین یک تا ۹۳ روز باشد"});
    return z.NEVER;
  }
  return {from:from.toJSDate(),until:until.toJSDate()};
});
export function refundBreakdown(refunded:number, allocated:number, shipping:number) {
  return {productRefund:allocated-shipping, shippingRefund:shipping, unallocatedRefund:refunded-allocated};
}

export type DayReport={
  _id:string; reserved:number; released:number; paid:number; customers:number;
  payable:number; refunded:number; cost:number; restored:number;
  grossMerchandise:number; netMerchandise:number; campaignDiscount:number;
  shippingSubsidy:number; giftRetail:number; giftCost:number|null; averageOrderValue:number;
} & ReturnType<typeof refundBreakdown>;
export async function dailyReport(db:Db,pools:string[],period:z.infer<typeof reportPeriod>){
  const count=(s:string)=>({$sum:{$cond:[{$eq:["$status",s]},1,0]}});
  const paidSum=(field:string)=>({$sum:{$cond:[{$eq:["$status","redeemed"]},field,0]}});
  const paidInvoice={$and:[{$eq:["$status","redeemed"]},{$in:["$invoice.status",["paid","refunded"]]}]};
  const invoiceSum=(value:unknown)=>({$sum:{$cond:[paidInvoice,{$ifNull:[value,0]},0]}});
  const giftLines={
    $filter:{input:{$ifNull:["$invoice.lines",[]]},as:"line",cond:{$ne:[{$ifNull:["$$line.giftRule",null]},null]}},
  };
  const giftCostAvailable={$allElementsTrue:{$map:{input:"$giftLines",as:"line",in:{$and:[
    {$isNumber:"$$line.unitCostSnapshot"},{$ne:[{$ifNull:["$$line.costSnapshotEstimated",false]},true]}
  ]}}}};
  const days = await db.collection("campaign_ledger").aggregate<DayReport & {allocated:number;shipping:number}>([
    {$match:{pool:{$in:pools},created:{$gte:period.from,$lt:period.until}}},
    {$set:{invoiceId:{$convert:{input:"$order",to:"objectId",onError:null,onNull:null}}}},
    {$lookup:{from:"invoices",localField:"invoiceId",foreignField:"_id",pipeline:[{$project:{status:1,subtotal:1,discountTotal:1,grandTotal:1,campaignSnapshot:1,lines:1}}],as:"invoice"}},
    {$unwind:{path:"$invoice",preserveNullAndEmptyArrays:true}},
    {$set:{giftLines}},
    {$group:{
      _id:{$dateToString:{date:"$created",format:"%Y-%m-%d",timezone:"Asia/Tehran"}},
      reserved:count("reserved"),released:count("released"),paid:count("redeemed"),
      accounts:{$addToSet:{$cond:[{$eq:["$status","redeemed"]},"$account",null]}},
      payable:paidSum("$quote.payable"),cost:paidSum("$quote.cost"),
      grossMerchandise:invoiceSum("$invoice.subtotal"),
      netMerchandise:invoiceSum({$max:[0,{$subtract:["$invoice.subtotal",{$ifNull:["$invoice.discountTotal",0]}]}]}),
      campaignDiscount:invoiceSum({$add:[{$ifNull:["$invoice.campaignSnapshot.productSavings",0]},{$ifNull:["$invoice.campaignSnapshot.savings",0]}]}),
      shippingSubsidy:invoiceSum("$invoice.campaignSnapshot.shippingSavings"),
      giftRetail:invoiceSum({$reduce:{input:{$ifNull:["$invoice.campaignSnapshot.gifts",[]]},initialValue:0,in:{$add:["$$value",{$ifNull:["$$this.retail",0]}]}}}),
      giftCost:{$sum:{$cond:[{$and:[paidInvoice,giftCostAvailable]},{$reduce:{input:"$giftLines",initialValue:0,in:{$add:["$$value",{$multiply:[{$ifNull:["$$this.unitCostSnapshot",0]},{$ifNull:["$$this.qty",1]}]}]}}},0]}},
      giftCostUnknown:{$sum:{$cond:[{$and:[paidInvoice,{$not:[giftCostAvailable]}]},1,0]}},
      allocated:{$sum:{$sum:{$map:{input:{$objectToArray:{$ifNull:["$allocated",{}]}},as:"part",in:"$$part.v"}}}},
      shipping:{$sum:"$allocated.shipping"},
      refunded:paidSum("$refunded"),restored:paidSum("$restored")
    }},
    {$project:{_id:1,reserved:1,released:1,paid:1,payable:1,cost:1,refunded:1,restored:1,allocated:1,shipping:1,
      grossMerchandise:1,netMerchandise:1,campaignDiscount:1,shippingSubsidy:1,giftRetail:1,giftCost:{$cond:[{$gt:["$giftCostUnknown",0]},null,"$giftCost"]},
      averageOrderValue:{$cond:[{$gt:["$paid",0]},{$divide:["$payable","$paid"]},0]},customers:{$size:{$setDifference:["$accounts",[null]]}}}},
    {$sort:{_id:-1}}
  ],{maxTimeMS:4000}).toArray();
  return days.map(({allocated,shipping,...day})=>({...day,...refundBreakdown(day.refunded,allocated,shipping)}));
}

export type RewardReport={_id:string;title:string;action:string;assigned:number;redeemed:number;released:number;value:number};
export async function rewardReport(db:Db,pools:string[],period:z.infer<typeof reportPeriod>) {
  return db.collection("campaign_ledger").aggregate<RewardReport>([
    {$match:{pool:{$in:pools},created:{$gte:period.from,$lt:period.until}}},
    {$unwind:"$quote.effects"},
    {$group:{
      _id:"$quote.effects.id",title:{$first:"$quote.effects.title"},action:{$first:"$quote.effects.action"},
      assigned:{$sum:1},
      redeemed:{$sum:{$cond:[{$eq:["$status","redeemed"]},1,0]}},
      released:{$sum:{$cond:[{$eq:["$status","released"]},1,0]}},
      value:{$sum:{$cond:[{$eq:["$status","redeemed"]},"$quote.effects.amount",0]}}
    }},
    {$sort:{redeemed:-1,title:1}},
    {$limit:200}
  ],{maxTimeMS:4000}).toArray();
}

export function fillReportDays(start:string,end:string,rows:DayReport[]) {
  const byDate=new Map(rows.map(row=>[row._id,row]));
  const first=DateTime.fromISO(start,{zone:"Asia/Tehran"});
  const last=DateTime.fromISO(end,{zone:"Asia/Tehran"});
  if(!first.isValid||!last.isValid||last<first||last.diff(first,"days").days>92)throw Error("INVALID_PERIOD");
  const result:DayReport[]=[];
  for(let day=first;day<=last;day=day.plus({days:1})){
    const key=day.toISODate()!;
    result.push(byDate.get(key)??{
      _id:key,reserved:0,released:0,paid:0,customers:0,payable:0,refunded:0,cost:0,restored:0,
      grossMerchandise:0,netMerchandise:0,campaignDiscount:0,shippingSubsidy:0,giftRetail:0,giftCost:0,averageOrderValue:0,
      productRefund:0,shippingRefund:0,unallocatedRefund:0
    });
  }
  return result;
}

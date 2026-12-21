import { DateTime } from "luxon";
import type {Db} from "mongodb";
import { z } from "zod";
import { reportCampaignPart, reportLineInPools } from "./report-parts";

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
  uniqueVisitors:number; landingViews:number; fortuneReadings:number; campaignViews:number;
  rewardImpressions:number; rewardSelections:number; rewardRemovals:number; checkoutStarts:number;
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
  const [days,events] = await Promise.all([
  db.collection("campaign_ledger").aggregate<DayReport & {allocated:number;shipping:number}>([
    {$match:{pool:{$in:pools},created:{$gte:period.from,$lt:period.until}}},
    // A stacked order has one ledger row per campaign. Count the order once,
    // while attributing each campaign's own costs and benefits to the selection.
    {$group:{_id:{order:"$order",pool:"$pool"},row:{$first:"$$ROOT"}}},
    {$replaceRoot:{newRoot:"$row"}},
    {$set:{invoiceId:{$convert:{input:"$order",to:"objectId",onError:null,onNull:null}}}},
    {$lookup:{from:"invoices",localField:"invoiceId",foreignField:"_id",pipeline:[{$project:{status:1,subtotal:1,discountTotal:1,grandTotal:1,campaignSnapshot:1,lines:1}}],as:"invoice"}},
    {$unwind:{path:"$invoice",preserveNullAndEmptyArrays:true}},
    {$set:{part:reportCampaignPart()}},
    {$group:{_id:"$order",created:{$first:"$created"},status:{$first:"$status"},account:{$first:"$account"},
      invoice:{$first:"$invoice"},payable:{$first:"$quote.payable"},cost:{$sum:"$quote.cost"},
      refunded:{$max:"$refunded"},restored:{$sum:"$restored"},allocated:{$first:"$allocated"},pools:{$addToSet:"$pool"},
      campaignSavings:{$sum:{$ifNull:["$part.savings",0]}},shippingSavings:{$sum:{$ifNull:["$part.shippingSavings",0]}},
      giftRetail:{$sum:{$reduce:{input:{$ifNull:["$part.gifts",[]]},initialValue:0,in:{$add:["$$value",{$ifNull:["$$this.retail",0]}]}}}},
    }},
    {$set:{"invoice.lines":{$filter:{input:{$ifNull:["$invoice.lines",[]]},as:"line",cond:reportLineInPools("$$line.giftRule","$pools")}}}},
    {$set:{giftLines}},
    {$group:{
      _id:{$dateToString:{date:"$created",format:"%Y-%m-%d",timezone:"Asia/Tehran"}},
      reserved:count("reserved"),released:count("released"),paid:count("redeemed"),
      accounts:{$addToSet:{$cond:[{$eq:["$status","redeemed"]},"$account",null]}},
      payable:paidSum("$payable"),cost:paidSum("$cost"),
      grossMerchandise:invoiceSum("$invoice.subtotal"),
      netMerchandise:invoiceSum({$max:[0,{$subtract:["$invoice.subtotal",{$ifNull:["$invoice.discountTotal",0]}]}]}),
      campaignDiscount:invoiceSum("$campaignSavings"),
      shippingSubsidy:invoiceSum("$shippingSavings"),
      giftRetail:invoiceSum("$giftRetail"),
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
  ],{maxTimeMS:4000}).toArray(),
  db.collection("campaign_events").aggregate<{
    _id:string;uniqueVisitors:number;landingViews:number;fortuneReadings:number;campaignViews:number;
    rewardImpressions:number;rewardSelections:number;rewardRemovals:number;checkoutStarts:number;
  }>([
    {$match:{pool:{$in:pools},created:{$gte:period.from,$lt:period.until}}},
    {$group:{
      _id:{day:{$dateToString:{date:"$created",format:"%Y-%m-%d",timezone:"Asia/Tehran"}},visitor:"$visitor"},
      landingViews:{$sum:{$cond:[{$eq:["$event","landing_view"]},1,0]}},
      fortuneReadings:{$sum:{$cond:[{$eq:["$event","fortune_read"]},1,0]}},
      campaignViews:{$sum:{$cond:[{$eq:["$event","campaign_view"]},1,0]}},
      rewardImpressions:{$sum:{$cond:[{$eq:["$event","reward_impression"]},1,0]}},
      rewardSelections:{$sum:{$cond:[{$eq:["$event","reward_selected"]},1,0]}},
      rewardRemovals:{$sum:{$cond:[{$eq:["$event","reward_removed"]},1,0]}},
      checkoutStarts:{$sum:{$cond:[{$eq:["$event","checkout_started"]},1,0]}},
    }},
    {$group:{
      _id:"$_id.day",uniqueVisitors:{$sum:1},landingViews:{$sum:"$landingViews"},fortuneReadings:{$sum:"$fortuneReadings"},
      campaignViews:{$sum:"$campaignViews"},rewardImpressions:{$sum:"$rewardImpressions"},rewardSelections:{$sum:"$rewardSelections"},
      rewardRemovals:{$sum:"$rewardRemovals"},checkoutStarts:{$sum:"$checkoutStarts"},
    }},
    {$sort:{_id:-1}},
  ],{maxTimeMS:4000,allowDiskUse:true}).toArray(),
  ]);
  const result=new Map(days.map(({allocated,shipping,...day})=>[day._id,{...day,...refundBreakdown(day.refunded,allocated,shipping)}]));
  for(const event of events){
    const current=result.get(event._id)??{
      _id:event._id,reserved:0,released:0,paid:0,customers:0,payable:0,refunded:0,cost:0,restored:0,
      grossMerchandise:0,netMerchandise:0,campaignDiscount:0,shippingSubsidy:0,giftRetail:0,giftCost:0,averageOrderValue:0,
      productRefund:0,shippingRefund:0,unallocatedRefund:0,
    };
    result.set(event._id,{...current,
      uniqueVisitors:event.uniqueVisitors,landingViews:event.landingViews,fortuneReadings:event.fortuneReadings,
      campaignViews:event.campaignViews,rewardImpressions:event.rewardImpressions,rewardSelections:event.rewardSelections,
      rewardRemovals:event.rewardRemovals,checkoutStarts:event.checkoutStarts,
    });
  }
  return [...result.values()].map(day=>({...day,
    uniqueVisitors:day.uniqueVisitors??0,landingViews:day.landingViews??0,fortuneReadings:day.fortuneReadings??0,
    campaignViews:day.campaignViews??0,rewardImpressions:day.rewardImpressions??0,rewardSelections:day.rewardSelections??0,
    rewardRemovals:day.rewardRemovals??0,checkoutStarts:day.checkoutStarts??0,
  })).sort((a,b)=>b._id.localeCompare(a._id));
}

export type RewardReport={_id:string;title:string;action:string;assigned:number;redeemed:number;released:number;value:number};
export type ProductReport={_id:string;productSlug:string;sku:string;title:string;giftRule:string|null;gift:boolean;units:number;lineAmount:number;lineCount:number};
export async function productReport(db:Db,pools:string[],period:z.infer<typeof reportPeriod>) {
  if(!pools.length)return [] as ProductReport[];
  return db.collection("campaign_ledger").aggregate<ProductReport>([
    {$match:{pool:{$in:pools},status:"redeemed",created:{$gte:period.from,$lt:period.until}}},
    {$group:{_id:"$order",pools:{$addToSet:"$pool"}}},
    {$set:{invoiceId:{$convert:{input:"$_id",to:"objectId",onError:null,onNull:null}}}},
    {$lookup:{from:"invoices",localField:"invoiceId",foreignField:"_id",pipeline:[{$project:{status:1,lines:1}}],as:"invoice"}},
    {$unwind:"$invoice"},
    {$match:{"invoice.status":{$in:["paid","refunded"]}}},
    {$set:{"invoice.lines":{$filter:{input:{$ifNull:["$invoice.lines",[]]},as:"line",cond:reportLineInPools("$$line.giftRule","$pools")}}}},
    {$unwind:"$invoice.lines"},
    {$group:{
      _id:{$concat:[{$ifNull:["$invoice.lines.productSlug","unknown"]},"|",{$ifNull:["$invoice.lines.sku","unknown"]},"|",{$ifNull:["$invoice.lines.giftRule",""]}]},
      productSlug:{$first:{$ifNull:["$invoice.lines.productSlug","unknown"]}},
      sku:{$first:{$ifNull:["$invoice.lines.sku","unknown"]}},
      title:{$first:"$invoice.lines.title"},
      giftRule:{$first:{$ifNull:["$invoice.lines.giftRule",null]}},
      gift:{$first:{$ne:[{$ifNull:["$invoice.lines.giftRule",null]},null]}},
      units:{$sum:{$ifNull:["$invoice.lines.requestedQty",{$ifNull:["$invoice.lines.qty",1]}]}},
      lineAmount:{$sum:{$ifNull:["$invoice.lines.lineTotal",0]}},
      lineCount:{$sum:1},
    }},
    {$sort:{gift:1,lineAmount:-1,title:1}},
    {$limit:200},
  ],{maxTimeMS:4000,allowDiskUse:true}).toArray();
}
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
      uniqueVisitors:0,landingViews:0,fortuneReadings:0,campaignViews:0,rewardImpressions:0,rewardSelections:0,rewardRemovals:0,checkoutStarts:0,
      productRefund:0,shippingRefund:0,unallocatedRefund:0
    });
  }
  return result;
}

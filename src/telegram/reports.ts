import { DateTime } from "luxon";
import type { Db } from "mongodb";
import { InvoiceModel } from "@/orders/models/Invoice";
import { PaymentTransactionModel } from "@/models/Payment";
import ProductModel from "@/catalog/models/Product";
import { TelegramError, retryDelay } from "./api";
import { sendWithReceipt } from "./delivery-receipt";
import { reportSections, type ReportSection, type Settings } from "./config";
import { escapeHtml } from "./order";
import { canSendReportToDestination } from './report-destination';
import { tapinStalledQuery } from '@/services/tapin/stalled';

type Period="daily"|"weekly"|"monthly";
const zone="Asia/Tehran";
function persianDay(date:DateTime) {
  return Number(new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{timeZone:zone,day:"numeric"}).format(date.toJSDate()));
}
export function reportWindows(now:Date, hour:number):Array<{period:Period;start:Date;end:Date;key:string}> {
  const local=DateTime.fromJSDate(now,{zone}), end=local.startOf("day");
  if(local.hour<hour)return [];
  const windows:Array<{period:Period;start:Date;end:Date;key:string}>=[];
  const add=(period:Period,start:DateTime)=>windows.push({period,start:start.toJSDate(),end:end.toJSDate(),key:period+":"+end.toISODate()});
  add("daily",end.minus({days:1}));
  if(local.weekday===6)add("weekly",end.minus({days:7}));
  if(persianDay(end)===1) {
    let start=end.minus({days:1});
    while(persianDay(start)!==1&&start> end.minus({days:35}))start=start.minus({days:1});
    add("monthly",start);
  }
  return windows;
}
// The cursor is the first local day not yet scheduled. Advance it only after
// every window for that day has been durably inserted.
export function reportCatchup(now:Date,cursor:Date,hour:number,retentionDays:number) {
  const local=DateTime.fromJSDate(now,{zone}), today=local.startOf("day");
  const original=DateTime.fromJSDate(cursor,{zone}).startOf("day");
  const earliest=today.minus({days:retentionDays});
  let day=original<earliest?earliest:original;
  const windows:ReturnType<typeof reportWindows>=[];
  for(let n=0;n<31;n++) {
    const scheduled=day.set({hour});
    if(scheduled>local)break;
    windows.push(...reportWindows(scheduled.toJSDate(),hour));
    day=day.plus({days:1});
  }
  return {windows,next:day.toJSDate()};
}
export async function buildReport(start:Date,end:Date,fields:ReportSection[]=[...reportSections]) {
  const match={createdAt:{$gte:start,$lt:end}};
  const paidMatch={$or:[
    {paidAt:{$gte:start,$lt:end}},
    {paidAt:{$exists:false},status:"paid",...match},
  ]};
  const [statuses,products,campaigns,operations,sales,failed,stock,sold,variants,attribution,shipments,refunds,operatorStats,shippingStats,deliveryStats,returnRequests,stalled,lowStock]=await Promise.all([
    InvoiceModel.aggregate([{$match:match},{$group:{_id:"$status",count:{$sum:1},sales:{$sum:"$grandTotal"},discount:{$sum:"$discountTotal"},shipping:{$sum:"$shippingTotal"}}}]),
    InvoiceModel.aggregate([{$match:paidMatch},{$unwind:"$lines"},{$group:{_id:"$lines.title",qty:{$sum:{$ifNull:["$lines.qty",1]}}}},{$sort:{qty:-1}},{$limit:10}]),
    InvoiceModel.aggregate([{$match:paidMatch},{$group:{_id:"$campaignSnapshot.title",gifts:{$sum:{$size:{$ifNull:["$campaignSnapshot.gifts",[]]}}},count:{$sum:1}}}]),
    InvoiceModel.aggregate([{$match:{...match,status:"paid"}},{$group:{_id:null,
      unprepared:{$sum:{$cond:[{$eq:[{$ifNull:["$progress.current",""]},""]},1,0]}},
      unshipped:{$sum:{$cond:[{$in:[{$ifNull:["$progress.current",""]},["","in-progress"]]},1,0]}},
      averageMs:{$avg:{$cond:[{$and:[{$ne:[{$ifNull:["$progress.inProgressAt",null]},null]},{$ne:[{$ifNull:["$progress.packagedPostedAt",null]},null]}]},{$subtract:["$progress.packagedPostedAt","$progress.inProgressAt"]},null]}},
    }}]),
    InvoiceModel.aggregate([{$match:paidMatch},{$group:{_id:null,count:{$sum:1},sales:{$sum:"$grandTotal"},discount:{$sum:"$discountTotal"},shipping:{$sum:"$shippingTotal"}}}]),
    PaymentTransactionModel.countDocuments({status:"failed",updatedAt:{$gte:start,$lt:end}}),
    InvoiceModel.countDocuments({telegramEvents:{$elemMatch:{kind:"stock_issue",at:{$gte:start,$lt:end}}}}),
    InvoiceModel.aggregate([{$match:paidMatch},{$unwind:"$lines"},{$group:{_id:null,quantity:{$sum:{$cond:[
      {$eq:["$lines.priceModel","fixed"]},{$ifNull:["$lines.qty",1]},1,
    ]}}}}]),
    InvoiceModel.aggregate([{$match:paidMatch},{$unwind:"$lines"},{$group:{
      _id:{variant:"$lines.variantId",title:"$lines.title",sku:"$lines.sku"},qty:{$sum:{$ifNull:["$lines.qty",1]}},
    }},{$sort:{qty:-1}},{$limit:10}]),
    InvoiceModel.aggregate([{$match:paidMatch},{$group:{_id:"$attribution.source",count:{$sum:1},sales:{$sum:"$grandTotal"}}}]),
    InvoiceModel.aggregate([{$match:{'tapinShipment.registeredAt':{$gte:start,$lt:end}}},{$group:{_id:null,
      count:{$sum:1},missing:{$sum:{$cond:[{$eq:[{$ifNull:["$tapinShipment.barcode",""]},""]},1,0]}},
      errors:{$sum:{$cond:[{$gt:[{$ifNull:["$tapinShipment.syncFailureCount",0]},0]},1,0]}},
    }}]),
    InvoiceModel.aggregate([{$match:{refundedAt:{$gte:start,$lt:end}}},{$group:{_id:null,count:{$sum:1}}}]),
    InvoiceModel.aggregate([{$match:{$or:[{'fulfillment.packingAt':{$gte:start,$lt:end}},{'fulfillment.packedAt':{$gte:start,$lt:end}},{'fulfillment.confirmedAt':{$gte:start,$lt:end}}]}},{$project:{events:[
      {actor:"$fulfillment.packingBy",at:"$fulfillment.packingAt"},
      {actor:"$fulfillment.packedBy",at:"$fulfillment.packedAt"},
      {actor:"$fulfillment.confirmedBy",at:"$fulfillment.confirmedAt"},
    ]}},{$unwind:"$events"},{$match:{"events.actor":{$type:"string"},"events.at":{$gte:start,$lt:end}}},{$group:{_id:"$events.actor",count:{$sum:1}}},{$sort:{count:-1}},{$limit:10}]),
    InvoiceModel.aggregate([{$match:{'tapinShipment.registeredAt':{$gte:start,$lt:end},'tapinShipment.sendPrice':{$type:'number'}}},{$group:{_id:null,
      difference:{$sum:{$subtract:[{$divide:['$tapinShipment.sendPrice',10]},{$ifNull:['$shippingTotal',0]}]}},
      delivered:{$sum:{$cond:[{$eq:['$progress.current','order-finished']},1,0]}},
    }}]),
    InvoiceModel.aggregate([{$match:{'progress.orderFinishedAt':{$gte:start,$lt:end}}},{$group:{_id:null,count:{$sum:1},
      averageMs:{$avg:{$cond:[{$and:[{$ne:[{$ifNull:['$progress.packagedPostedAt',null]},null]},
        {$gte:['$progress.orderFinishedAt','$progress.packagedPostedAt']}]},
        {$subtract:['$progress.orderFinishedAt','$progress.packagedPostedAt']},null]}},
    }}]),
    InvoiceModel.countDocuments({telegramEvents:{$elemMatch:{kind:'return_requested',at:{$gte:start,$lt:end}}}}),
    InvoiceModel.countDocuments(tapinStalledQuery() as import('mongoose').QueryFilter<Record<string,unknown>>),
    ProductModel.aggregate([
      {$match:{status:'active'}},{$unwind:'$variants'},
      {$match:{'variants.active':true,'variants.inventory.lowStockThreshold':{$type:'number'},
        $expr:{$lte:['$variants.inventory.quantity','$variants.inventory.lowStockThreshold']}}},
      {$count:'count'},
    ]),
  ]);
  const paid=sales[0];
  const statusesFa:Record<string,string>={draft:"پیش‌نویس",pending:"در انتظار پرداخت",paid:"پرداخت‌شده",canceled:"لغوشده",refunded:"بازپرداخت‌شده"};
  const n=(value:number)=>new Intl.NumberFormat("fa-IR").format(value);
  const lines=["📊 <b>گزارش فروشگاه</b>"];
  if(fields.includes("orders"))lines.push(...statuses.map(s=>escapeHtml(statusesFa[s._id]??"نامشخص")+" · "+n(s.count)),"سفارش‌های پرداخت‌شده: "+(paid?.count??0),"پرداخت ناموفق: "+failed);
  if(fields.includes("financial"))lines.push("فروش پرداخت‌شده: "+n(paid?.sales??0)+" تومان","تخفیف: "+n(paid?.discount??0)+" تومان","ارسال: "+n(paid?.shipping??0)+" تومان",
    "سفارش بازپرداخت‌شده: "+n(refunds[0]?.count??0),"درخواست مرجوعی: "+n(returnRequests),"خرید از تلگرام: "+n(attribution.find(a=>a._id==="telegram")?.count??0));
  if(fields.includes("products"))lines.push("پرفروش‌ها:",...products.map(p=>escapeHtml(p._id)+" × "+n(p.qty)),"واریانت‌های پرفروش:",
    ...variants.map(v=>escapeHtml([v._id.title,v._id.sku].filter(Boolean).join(" · "))+" × "+n(v.qty)),"تعداد اقلام فروخته‌شده: "+n(sold[0]?.quantity??0));
  if(fields.includes("operations"))lines.push(
    "آماده‌نشده: "+(operations[0]?.unprepared??0),"ارسال‌نشده: "+(operations[0]?.unshipped??0),
    "میانگین آماده‌سازی (دقیقه): "+(operations[0]?.averageMs==null?"ثبت نشده":n(Math.round(operations[0].averageMs/60000))),
    "مرسوله ثبت‌شده: "+n(shipments[0]?.count??0)+" · بدون بارکد: "+n(shipments[0]?.missing??0)+" · خطای همگام‌سازی: "+n(shipments[0]?.errors??0),
    "تحویل‌شده در بازه: "+n(deliveryStats[0]?.count??0),
    "مرسوله معطل بیش از سه روز در زمان گزارش: "+n(stalled),
    "میانگین زمان تحویل (ساعت): "+(deliveryStats[0]?.averageMs==null?"ثبت نشده":n(Math.round(deliveryStats[0].averageMs/3600000))),
    "اختلاف هزینه ارسال تاپین و سایت: "+n(Math.round(shippingStats[0]?.difference??0))+" تومان",
    "اقدامات ثبت‌شده اپراتورها:",...operatorStats.map(s=>escapeHtml(s._id)+" · "+n(s.count)));
  if(fields.includes("stock"))lines.push("مشکل موجودی: "+n(stock),"واریانت کم‌موجودی در حال حاضر: "+n(lowStock[0]?.count??0));
  if(fields.includes("campaign"))lines.push("هدایا: "+campaigns.reduce((n,c)=>n+c.gifts,0),
    ...campaigns.filter(c=>c._id).slice(0,20).map(c=>escapeHtml(c._id)+" | "+c.count));
  return lines.join("\n");
}
export async function runReports(db:Db,token:string,settings:Settings) {
  const jobs=db.collection("telegram_reports"), dest=settings.destinations[settings.reportDestination];
  if(!dest)return;
  const control=db.collection("telegram_settings");
  const state=await control.findOne({_id:"main" as never},{projection:{reportScanAt:1,enabledAt:1}});
  const now=new Date();
  const scan=reportCatchup(now,new Date(state?.reportScanAt??state?.enabledAt??now),settings.reportHour,settings.retentionDays);
  for(const w of scan.windows)if(settings.reports.includes(w.period)) {
    await jobs.updateOne({_id:w.key as never},{$setOnInsert:{...w,state:"ready",attempts:0,nextAt:new Date(),createdAt:new Date()}},{upsert:true});
  }
  await control.updateOne({_id:"main" as never},{$set:{reportScanAt:scan.next}});
  const pending=await jobs.find({state:"ready",nextAt:{$lte:new Date()}}).sort({createdAt:1}).limit(3).toArray();
  for(const job of pending) {
    if(!settings.reports.includes(job.period))continue;
    if(!canSendReportToDestination(settings,settings.reportDestination)) {
      await jobs.updateOne({_id:job._id},{$set:{state:'dead',errorCode:403}});
      continue;
    }
    try {
      const text=await buildReport(job.start,job.end,settings.reportFields);
      await sendWithReceipt(db,job._id,"report",token,"sendMessage",{chat_id:dest.chatId,...(dest.topicId?{message_thread_id:dest.topicId}:{}),text,parse_mode:"HTML"},"telegram_reports");
      await jobs.updateOne({_id:job._id},{$set:{state:"sent",sentAt:new Date()}});
    } catch(e) {
      const attempts=Number(job.attempts)+1,code=e instanceof TelegramError?e.code:503;
      const current=await jobs.findOne({_id:job._id},{projection:{deliveryPending:1}});
      const uncertain=Boolean(current?.deliveryPending&&Object.keys(current.deliveryPending).length);
      await jobs.updateOne({_id:job._id},{$set:{attempts,state:uncertain||attempts>=10||(code>=400&&code<500&&code!==429)?"dead":"ready",nextAt:new Date(Date.now()+retryDelay(attempts,e instanceof TelegramError?e.retryAfter:undefined))}});
    }
  }
}

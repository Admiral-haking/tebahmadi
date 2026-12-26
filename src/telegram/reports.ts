import { DateTime } from "luxon";
import type { Db } from "mongodb";
import { InvoiceModel } from "@/orders/models/Invoice";
import { PaymentTransactionModel } from "@/models/Payment";
import { telegram, TelegramError, retryDelay } from "./api";
import { reportSections, type ReportSection, type Settings } from "./config";
import { escapeHtml } from "./order";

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
  const [statuses,products,campaigns,operations,sales,failed,stock,sold]=await Promise.all([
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
  ]);
  const paid=sales[0];
  const statusesFa:Record<string,string>={draft:"پیش‌نویس",pending:"در انتظار پرداخت",paid:"پرداخت‌شده",canceled:"لغوشده",refunded:"بازپرداخت‌شده"};
  const n=(value:number)=>new Intl.NumberFormat("fa-IR").format(value);
  const lines=["📊 <b>گزارش فروشگاه</b>"];
  if(fields.includes("orders"))lines.push(...statuses.map(s=>escapeHtml(statusesFa[s._id]??"نامشخص")+" · "+n(s.count)),"سفارش‌های پرداخت‌شده: "+(paid?.count??0),"پرداخت ناموفق: "+failed);
  if(fields.includes("financial"))lines.push("فروش پرداخت‌شده: "+n(paid?.sales??0)+" تومان","تخفیف: "+n(paid?.discount??0)+" تومان","ارسال: "+n(paid?.shipping??0)+" تومان");
  if(fields.includes("products"))lines.push("پرفروش‌ها:",...products.map(p=>escapeHtml(p._id)+" × "+p.qty),"تعداد اقلام فروخته‌شده: "+(sold[0]?.quantity??0));
  if(fields.includes("operations"))lines.push(
    "آماده‌نشده: "+(operations[0]?.unprepared??0),"ارسال‌نشده: "+(operations[0]?.unshipped??0),
    "میانگین آماده‌سازی (دقیقه): "+(operations[0]?.averageMs==null?"ثبت نشده":Math.round(operations[0].averageMs/60000)));
  if(fields.includes("stock"))lines.push("مشکل موجودی: "+stock);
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
    try {
      const text=await buildReport(job.start,job.end,settings.reportFields);
      await telegram(token,"sendMessage",{chat_id:dest.chatId,...(dest.topicId?{message_thread_id:dest.topicId}:{}),text,parse_mode:"HTML"});
      await jobs.updateOne({_id:job._id},{$set:{state:"sent",sentAt:new Date()}});
    } catch(e) {
      const attempts=Number(job.attempts)+1,code=e instanceof TelegramError?e.code:503;
      await jobs.updateOne({_id:job._id},{$set:{attempts,state:attempts>=10||(code>=400&&code<500&&code!==429)?"dead":"ready",nextAt:new Date(Date.now()+retryDelay(attempts,e instanceof TelegramError?e.retryAfter:undefined))}});
    }
  }
}

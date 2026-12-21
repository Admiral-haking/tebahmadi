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
export type DayReport={_id:string; reserved:number; released:number; paid:number; payable:number; refunded:number; cost:number; restored:number};
export async function dailyReport(db:Db,pools:string[],period:z.infer<typeof reportPeriod>){
  const count=(s:string)=>({$sum:{$cond:[{$eq:["$status",s]},1,0]}});
  const paidSum=(field:string)=>({$sum:{$cond:[{$eq:["$status","redeemed"]},field,0]}});
  return db.collection("campaign_ledger").aggregate<DayReport>([
    {$match:{pool:{$in:pools},created:{$gte:period.from,$lt:period.until}}},
    {$group:{
      _id:{$dateToString:{date:"$created",format:"%Y-%m-%d",timezone:"Asia/Tehran"}},
      reserved:count("reserved"),released:count("released"),paid:count("redeemed"),
      payable:paidSum("$quote.payable"),cost:paidSum("$quote.cost"),
      refunded:paidSum("$refunded"),restored:paidSum("$restored")
    }},
    {$sort:{_id:-1}}
  ],{maxTimeMS:4000}).toArray();
}

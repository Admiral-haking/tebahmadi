import {DateTime} from "luxon";
import {randomInt} from "node:crypto";
import {ObjectId,type Db,type ClientSession} from "mongodb";
import type {Pool} from "./checkout";
import type { CustomerCohort } from "./targeting";

export async function customerFacts(db:Db,pools:Pool[],account:string,session?:ClientSession){
  const rules=pools.flatMap(p=>p.data.groups.flatMap(g=>g.rules));
  const fields=new Set(rules.flatMap(r=>[...r.conditions.map(c=>c.field),...(r.action==="percent"?[r.base]:[])]));
  let orders=0,spent=0;
  let cohort: CustomerCohort | undefined;
  if (pools.some(p => p.data.targeting?.cohorts.length) && ObjectId.isValid(account)) {
    const prior = await db.collection("invoices").findOne(
      { userId: new ObjectId(account), status: { $in: ["paid", "refunded"] } },
      { session, projection: { _id: 1 }, maxTimeMS: 2000 },
    );
    cohort = prior ? "returning" : "new";
  }
  if(fields.has("spent")||fields.has("orders")){
    const [row]=await db.collection("invoices").aggregate([
      {$match:{userId:new ObjectId(account),status:"paid"}},
      {$group:{_id:null,orders:{$sum:1},spent:{$sum:"$grandTotal"}}}
    ],{session}).toArray();
    orders=row?.orders??0;
    spent=row?.spent??0;
  }
  const uses=new Map<string,number>();
  if(fields.has("participations")){
    const rows=await db.collection("campaign_ledger").aggregate([
      {$match:{account,pool:{$in:pools.map(p=>p._id)},status:"redeemed"}},
      {$group:{_id:"$pool",count:{$sum:1}}}
    ],{session}).toArray();
    for(const row of rows)uses.set(row._id,row.count);
  }
  return {orders,spent,uses,cohort};
}

// One ticket per customer and immutable version. Repricing cannot reroll it.
export async function customerDraw(db:Db,pool:Pool,account:string,session?:ClientSession){
  if(!pool.data.groups.some(g=>g.policy==="random"||g.policy==="weighted"))return 0;
  const tickets=db.collection<{_id:string;draw:number;expires:Date}>("campaign_draws");
  const _id=pool._id+":"+account;
  const current=await tickets.findOne({_id},{session});
  if(current)return current.draw;
  if(session)throw Error("CAMPAIGN_CHANGED");
  const ticket=await tickets.findOneAndUpdate({_id},{$setOnInsert:{
    draw:randomInt(1000000),expires:new Date(pool.data.end!)
  }},{upsert:true,returnDocument:"after",includeResultMetadata:false});
  if(!ticket)throw Error("CAMPAIGN_CHANGED");
  return ticket.draw;
}

export async function allocationLimits(db:Db,pools:Pool[],account:string,now:Date,session?:ClientSession){
  const budgets=new Map<string,number>();
  const locks=new Map<string,string[]>();
  const daily=pools.filter(p=>p.checkout?.dailyBudget).map(p=>p._id);
  const locked=pools.filter(p=>p.data.groups.some(g=>g.lock)).map(p=>p._id);
  const ledger=db.collection("campaign_ledger");
  const status={$in:["reserved","redeemed"]};
  if(daily.length){
    const from=DateTime.fromJSDate(now,{zone:"Asia/Tehran"}).startOf("day");
    const rows=await ledger.aggregate([
      {$match:{pool:{$in:daily},status,created:{$gte:from.toJSDate(),$lt:from.plus({days:1}).toJSDate()}}},
      {$group:{_id:"$pool",used:{$sum:{$subtract:["$quote.cost",{$ifNull:["$restored",0]}]}}}}
    ],{session}).toArray();
    for(const row of rows)budgets.set(row._id,row.used);
  }
  if(locked.length){
    const rows=await ledger.aggregate([
      {$match:{pool:{$in:locked},account,status}},
      {$unwind:"$quote.effects"},
      {$group:{_id:"$pool",ids:{$addToSet:"$quote.effects.id"}}}
    ],{session}).toArray();
    for(const row of rows)locks.set(row._id,row.ids);
  }
  return {budgets,locks};
}

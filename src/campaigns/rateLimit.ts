import {createHash} from "node:crypto";
import type {Db} from "mongodb";

export async function allowCampaignRequest(db:Db,scope:string,ip:string,limit:number,now=new Date()) {
  const minute=Math.floor(now.getTime()/60_000);
  const digest=createHash("sha256").update(scope).update("\0").update(ip).digest("hex");
  const _id=digest+":"+minute;
  const collection=db.collection<{_id:string;count:number;expiresAt:Date}>("campaign_rate_limits");
  const apply=(upsert:boolean)=>collection.findOneAndUpdate(
    {_id},
    {$inc:{count:1},$setOnInsert:{expiresAt:new Date((minute+3)*60_000)}},
    {upsert,returnDocument:"after",includeResultMetadata:false}
  );
  try {
    const row=await apply(true);
    return Boolean(row && row.count<=limit);
  } catch(error) {
    if((error as {code?:number}).code!==11000)throw error;
    const row=await apply(false);
    return Boolean(row && row.count<=limit);
  }
}

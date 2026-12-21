import type { Db } from "mongodb";

export async function allowOperatorRequest(db:Db,chat:string,user:string,now=new Date()) {
  const minute=Math.floor(now.getTime()/60000);
  const key=chat+":"+user+":"+minute;
  const row=await db.collection<{_id:string;count:number;expiresAt:Date}>("telegram_limits").findOneAndUpdate(
    {_id:key},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((minute+3)*60000)}},
    {upsert:true,returnDocument:"after"},
  );
  return Boolean(row&&row.count<=30);
}

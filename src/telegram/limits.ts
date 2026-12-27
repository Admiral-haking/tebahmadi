import type { Db } from "mongodb";

export async function allowOperatorRequest(db:Db,chat:string,user:string,now=new Date(),limit=30,scope="operator") {
  const minute=Math.floor(now.getTime()/60000);
  const key=(scope==="operator"?"":scope+":")+chat+":"+user+":"+minute;
  const row=await db.collection<{_id:string;count:number;expiresAt:Date}>("telegram_limits").findOneAndUpdate(
    {_id:key},{$inc:{count:1},$setOnInsert:{expiresAt:new Date((minute+3)*60000)}},
    {upsert:true,returnDocument:"after"},
  );
  return Boolean(row&&row.count<=limit);
}

// Bound aggregate traffic even when many different group members send commands.
export async function allowGroupRequest(db: Db, chat: string, now = new Date(), limit = 300) {
  return allowOperatorRequest(db, chat, 'all', now, limit, 'group');
}

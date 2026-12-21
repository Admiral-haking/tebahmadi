import { timingSafeEqual } from "node:crypto";
import { connectMongoose } from "@/lib/mongoose";
import { handleUpdate } from "@/telegram/webhook";
export const runtime="nodejs";
export async function POST(req:Request) {
  try {
    const db=(await connectMongoose()).connection.db!;
    const doc=await db.collection("telegram_settings").findOne({_id:"main" as never},{projection:{webhookSecret:1}});
    const a=Buffer.from(String(doc?.webhookSecret??"")),b=Buffer.from(req.headers.get("x-telegram-bot-api-secret-token")??"");
    if(!a.length||a.length!==b.length||!timingSafeEqual(a,b))return new Response(null,{status:401});
    const body=await req.text();
    if(body.length>65536)return new Response(null,{status:413});
    const update=JSON.parse(body);
    if(!Number.isSafeInteger(update.update_id))return new Response(null,{status:400});
    const updates=db.collection("telegram_updates"), id=String(update.update_id);
    const now=new Date();
    const claim=await updates.findOneAndUpdate({_id:id as never,state:{$ne:"done"},nextAt:{$lte:now}},
      {$set:{state:"processing",nextAt:new Date(Date.now()+60000),expiresAt:new Date(Date.now()+86400000)}},
      {upsert:true,returnDocument:"after"}).catch((e:unknown)=>{if((e as {code?:number}).code===11000)return null;throw e;});
    if(!claim) {
      const existing=await updates.findOne({_id:id as never});
      return new Response(null,{status:existing?.state==="done"?200:503});
    }
    try {
      await handleUpdate(db,update);
      await updates.updateOne({_id:id as never},{$set:{state:"done"}});
    } catch(error) {
      await updates.updateOne({_id:id as never},{$set:{nextAt:new Date()}});
      throw error;
    }
    return new Response("ok");
  } catch{return new Response(null,{status:503});}
}

import {NextRequest} from "next/server";
import {z} from "zod";
import {requirePermission,HttpError} from "@/lib/auth";
import {connectMongoose} from "@/lib/mongoose";
import poems from "@/campaigns/hafez.json";

import {poemNumber as number,poemSetting as input,poemBatch} from "@/campaigns/poemSettings";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:NextRequest,write:boolean){
  try{
    const user=await requirePermission(req,"promotions:write");
    if(!user.roles.includes("admin"))return reply({},403);
    const connection=(await connectMongoose()).connection;
    const db=connection.db!;
    const collection=db.collection<{_id:number;version:number;reflection:string;enabled:boolean;actor:string;updated:Date}>("campaign_poems");
    if(write){
      if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({},403);
      const body=await req.json();
      if(Array.isArray(body)){
        const rows=poemBatch.parse(body);
        const client=connection.getClient();
        await client.withSession(session=>session.withTransaction(async()=>{
          const result=await collection.bulkWrite(rows.map(row=>({
            updateOne:{
              filter:{_id:row.number,version:row.version},
              update:{$set:{enabled:row.enabled,reflection:row.reflection,actor:String(user._id),updated:new Date()},$inc:{version:1}},
              upsert:row.version===0
            }
          })),{session});
          if(result.matchedCount+result.upsertedCount!==rows.length)throw Error("VERSION_CONFLICT");
          await db.collection("campaign_poem_imports").insertOne({
            actor:String(user._id),created:new Date(),numbers:rows.map(row=>row.number)
          },{session});
        },{writeConcern:{w:"majority"}}));
        return reply({count:rows.length});
      }
      const data=input.parse(body);
      const saved=await collection.findOneAndUpdate({_id:data.number,version:data.version},{
        $set:{reflection:data.reflection,enabled:data.enabled,updated:new Date(),actor:String(user._id)},$inc:{version:1}
      },{upsert:data.version===0,returnDocument:"after",includeResultMetadata:false});
      return saved?reply({version:saved.version}):reply({},409);
    }
    if(req.nextUrl.searchParams.has("export")){
      const config=new Map((await collection.find({}).limit(poems.length).toArray()).map(row=>[row._id,row]));
      return reply(poems.map((_,i)=>{
        const row=config.get(i+1);
        return {number:i+1,version:row?.version??0,enabled:row?.enabled??true,reflection:row?.reflection??""};
      }));
    }
    const id=number.parse(Number(req.nextUrl.searchParams.get("number")));
    const row=await collection.findOne({_id:id});
    return reply({number:id,count:poems.length,lines:poems[id-1],reflection:row?.reflection??"",enabled:row?.enabled??true,version:row?.version??0});
  }catch(e){
    if(e instanceof Error && e.message==="VERSION_CONFLICT")return reply({},409);
    return reply({},e instanceof HttpError?e.status:e instanceof z.ZodError||e instanceof SyntaxError?400:(e as {code?:number}).code===11000?409:500);
  }
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);

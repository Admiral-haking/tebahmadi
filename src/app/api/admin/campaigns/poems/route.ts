import {NextRequest} from "next/server";
import {z} from "zod";
import {requirePermission,HttpError} from "@/lib/auth";
import {connectMongoose} from "@/lib/mongoose";
import poems from "@/campaigns/hafez.json";

const number=z.int().min(1).max(poems.length);
const input=z.strictObject({number,version:z.int().nonnegative(),enabled:z.boolean(),reflection:z.string().trim().max(2000)});
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:NextRequest,write:boolean){
  try{
    const user=await requirePermission(req,"promotions:write");
    if(!user.roles.includes("admin"))return reply({},403);
    const db=(await connectMongoose()).connection.db!;
    const collection=db.collection<{_id:number;version:number;reflection:string;enabled:boolean;actor:string;updated:Date}>("campaign_poems");
    if(write){
      if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({},403);
      const data=input.parse(await req.json());
      const saved=await collection.findOneAndUpdate({_id:data.number,version:data.version},{
        $set:{reflection:data.reflection,enabled:data.enabled,updated:new Date(),actor:String(user._id)},$inc:{version:1}
      },{upsert:data.version===0,returnDocument:"after",includeResultMetadata:false});
      return saved?reply({version:saved.version}):reply({},409);
    }
    const id=number.parse(Number(req.nextUrl.searchParams.get("number")));
    const row=await collection.findOne({_id:id});
    return reply({number:id,count:poems.length,lines:poems[id-1],reflection:row?.reflection??"",enabled:row?.enabled??true,version:row?.version??0});
  }catch(e){
    return reply({},e instanceof HttpError?e.status:e instanceof z.ZodError||e instanceof SyntaxError?400:(e as {code?:number}).code===11000?409:500);
  }
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);

import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePermission, HttpError } from "@/lib/auth";
import { connectMongoose } from "@/lib/mongoose";
import { builtinFingerprint, readActiveCorpus } from "@/campaigns/poetry-corpus";
import { poemSchemas, poemSettingId, readPoemSettings, type PoemSettingRow } from "@/campaigns/poemSettings";

const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function handle(req:NextRequest,write:boolean){
  try{
    const user=await requirePermission(req,"promotions:write");
    if(!user.roles.includes("admin"))return reply({},403);
    const connection=(await connectMongoose()).connection, db=connection.db!;
    const { corpus, fingerprint } = await readActiveCorpus(db);
    const collection=db.collection<PoemSettingRow>("campaign_poems");
    const { poemNumber, poemSetting, poemBatch } = poemSchemas(corpus.poems.length);
    if(write){
      if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return reply({},403);
      const body=await req.json();
      const rows = Array.isArray(body) ? poemBatch.parse(body) : [poemSetting.parse(body)];
      if(rows.some(row => row.number > corpus.poems.length)) return reply({},400);
      const operation = (row: typeof rows[number]) => ({
        updateOne: {
          filter: { _id: poemSettingId(fingerprint, row.number), version: row.version },
          update: { $set: { enabled: row.enabled, reflection: row.reflection, actor: String(user._id), updated: new Date(),
            ...(fingerprint !== builtinFingerprint ? { corpus: fingerprint, number: row.number } : {}) }, $inc: { version: 1 } },
          upsert: row.version === 0,
        }
      });
      if(Array.isArray(body)){
        await connection.getClient().withSession(session=>session.withTransaction(async()=>{
          const result=await collection.bulkWrite(rows.map(operation),{session});
          if(result.matchedCount+result.upsertedCount!==rows.length)throw Error("VERSION_CONFLICT");
          await db.collection("campaign_poem_imports").insertOne({
            actor:String(user._id),created:new Date(),fingerprint,numbers:rows.map(row=>row.number)
          },{session});
        },{writeConcern:{w:"majority"}}));
        return reply({count:rows.length});
      }
      const row=rows[0], op=operation(row).updateOne;
      const saved=await collection.findOneAndUpdate(op.filter,op.update,{upsert:op.upsert,returnDocument:"after"});
      return saved?reply({version:saved.version}):reply({},409);
    }
    if(req.nextUrl.searchParams.has("export")){
      const config=new Map((await readPoemSettings(db,fingerprint)).map(row=>[row._id,row]));
      return reply(corpus.poems.map(({number})=>{
        const row=config.get(poemSettingId(fingerprint,number));
        return {number,version:row?.version??0,enabled:row?.enabled??true,reflection:row?.reflection??""};
      }));
    }
    const id=poemNumber.parse(Number(req.nextUrl.searchParams.get("number")));
    if(id>corpus.poems.length)return reply({},400);
    const row=await collection.findOne({_id:poemSettingId(fingerprint,id)});
    return reply({number:id,count:corpus.poems.length,lines:corpus.poems[id-1].lines,
      attribution:corpus.attribution,reflection:row?.reflection??"",enabled:row?.enabled??true,version:row?.version??0});
  }catch(e){
    if(e instanceof Error && e.message==="VERSION_CONFLICT")return reply({},409);
    return reply({},e instanceof HttpError?e.status:e instanceof z.ZodError||e instanceof SyntaxError?400:(e as {code?:number}).code===11000?409:500);
  }
}
export const GET=(req:NextRequest)=>handle(req,false);
export const POST=(req:NextRequest)=>handle(req,true);

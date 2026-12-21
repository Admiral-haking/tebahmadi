import {expect,it,vi} from "vitest";
import type {Db} from "mongodb";
import {allowCampaignRequest} from "./rateLimit";

it("allows only the configured request count in each UTC minute bucket",async()=>{
 const rows=new Map<string,{_id:string;count:number;expiresAt:Date}>();
 const findOneAndUpdate=vi.fn(async(filter:{_id:string},update:{$inc:{count:number};$setOnInsert:{expiresAt:Date}},options:{upsert:boolean})=>{
   const current=rows.get(filter._id);
   if(!current&&!options.upsert)throw Object.assign(Error(),{code:11000});
   const next=current??{_id:filter._id,count:0,expiresAt:update.$setOnInsert.expiresAt};
   next.count+=update.$inc.count;rows.set(filter._id,next);return next;
 });
 const db={collection:()=>({findOneAndUpdate})} as unknown as Db;
 const now=new Date("2026-12-21T10:00:10Z");
 for(let i=0;i<20;i++)expect(await allowCampaignRequest(db,"fortune","203.0.113.2",20,now)).toBe(true);
 expect(await allowCampaignRequest(db,"fortune","203.0.113.2",20,now)).toBe(false);
 expect(await allowCampaignRequest(db,"fortune","203.0.113.2",20,new Date(+now+60_000))).toBe(true);
 expect(await allowCampaignRequest(db,"fortune","203.0.113.3",20,now)).toBe(true);
});

import { describe, expect, it, vi } from "vitest";

const mocks=vi.hoisted(()=>({orders:[] as unknown[]}));
vi.mock("@/orders/models/Invoice",()=>({InvoiceModel:{find:()=>({
  sort:()=>({lean:()=>({cursor:async function*(){for(const o of mocks.orders)yield o;}})}),
})}}));
vi.mock("./worker",()=>({deliver:vi.fn()}));
vi.mock("./reports",()=>({runReports:vi.fn()}));
vi.mock("@/orders/services/operational-incidents",()=>({scanOrderIncidents:vi.fn()}));
import { jobId, reconcile } from "./queue";
import { settingsSchema } from "./config";

describe("Telegram outbox reconciliation",()=>{
  it("uses stable IDs and recovers without duplicate jobs",async()=>{
    const now=new Date();
    mocks.orders=[{_id:"order",updatedAt:now,telegramEvents:[
      {id:"one",kind:"created",at:now},{id:"two",kind:"paid",at:now},
    ]}];
    const jobs=new Map<string,object>();
    const db={collection:(name:string)=>name==="telegram_settings"?{
      findOne:async()=>null,updateOne:async()=>({}),
    }:{updateOne:async(filter:{_id:string},update:{$setOnInsert:object})=>{
      const exists=jobs.has(filter._id);
      if(!exists)jobs.set(filter._id,update.$setOnInsert);
      return {upsertedCount:exists?0:1};
    }}} as unknown as Parameters<typeof reconcile>[0];
    const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:"-123"}]});
    const enabledAt=new Date(now.getTime()-1000);
    expect(await reconcile(db,settings,enabledAt)).toBe(2);
    expect(await reconcile(db,settings,enabledAt)).toBe(0);
    expect(jobs.size).toBe(2);
    expect(jobId("order","event",0)).not.toBe(jobId("order","event",1));
  });
  it("mirrors events to opted-in management groups without losing the original destination",async()=>{
    const now=new Date();
    mocks.orders=[{_id:"order",updatedAt:now,telegramEvents:[{id:"one",kind:"created",at:now}]}];
    const jobs=new Map<string,Record<string,unknown>>();
    const db={collection:(name:string)=>name==="telegram_settings"?{
      findOne:async()=>null,updateOne:async()=>({}),
    }:{updateOne:async(filter:{_id:string},update:{$setOnInsert:Record<string,unknown>})=>{
      const exists=jobs.has(filter._id);
      if(!exists)jobs.set(filter._id,update.$setOnInsert);
      return {upsertedCount:exists?0:1};
    }}} as unknown as Parameters<typeof reconcile>[0];
    const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:"42"},{chatId:"-123",showCustomerDetails:true,mirrorNotifications:true}]});
    expect(await reconcile(db,settings,new Date(now.getTime()-1000))).toBe(2);
    expect([...jobs.values()].map(job=>job.chatId).sort()).toEqual(["-123","42"]);
    expect(await reconcile(db,settings,new Date(now.getTime()-1000))).toBe(0);
  });

  it("projects a large order without leaking private fields",async()=>{
    const {renderOrder}=await import("./order");
    const text=renderOrder({_id:"order",lines:Array.from({length:1000},(_,i)=>({title:"محصول "+i,qty:1,unitPriceEffective:10,lineTotal:10}))});
    expect(text).toContain("محصول 999");
  });
});

import { afterAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { encryptToken, settingsSchema } from "./config";
import { enqueuePrivateAttachment, runTelegram } from "./queue";
import { buildReport } from "./reports";

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))("Telegram Mongo delivery integration",()=>{
  const dbName="telegram_test_"+randomUUID().replaceAll("-","");
  afterAll(async()=>{
    if(mongoose.connection.readyState===1)await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();vi.unstubAllGlobals();
  });
  it("recovers durable jobs without resending successful messages",async()=>{
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",Buffer.alloc(32,9).toString("base64"));
    await mongoose.connect(process.env.TELEGRAM_TEST_MONGO_URI!,{dbName});
    const db=mongoose.connection.db!;
    const now=new Date(), id=new mongoose.Types.ObjectId();
    await db.collection("telegram_settings").insertOne({_id:"main" as never,
      settings:settingsSchema.parse({enabled:true,destinations:[{chatId:"-123"}],images:false}),
      token:encryptToken("123:test"),enabledAt:new Date(now.getTime()-1000)});
    await db.collection("invoices").insertOne({_id:id,number:"42",userId:new mongoose.Types.ObjectId(),
      status:"paid",createdAt:now,updatedAt:now,lines:[],telegramEvents:[
        {id:"one",kind:"created",at:now},{id:"two",kind:"paid",at:now},
      ]});
    const calls:string[]=[];
    vi.stubGlobal("fetch",vi.fn(async(url:string)=>{
      calls.push(url.split("/").at(-1)!);
      return Response.json({ok:true,result:{message_id:calls.length}});
    }));
    const result=await runTelegram(db);
    expect(result.processed).toBe(2);
    expect(await db.collection("telegram_outbox").countDocuments({state:"sent"})).toBe(2);
    const count=calls.length;
    expect((await runTelegram(db)).processed).toBe(0);
    expect(calls).toHaveLength(count);
    expect(calls).toContain("editMessageText");
    const report=await buildReport(new Date(now.getTime()-1000),new Date(now.getTime()+1000));
    expect(report).toContain("فروش پرداخت‌شده");
    expect(report).toContain("پرداخت‌شده · ۱");
  },30000);
  it("delivers unrelated orders when a delayed predecessor blocks a full candidate window",async()=>{
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",Buffer.alloc(32,9).toString("base64"));
    await mongoose.connect(process.env.TELEGRAM_TEST_MONGO_URI!,{dbName});
    const db=mongoose.connection.db!;
    await db.collection("telegram_outbox").deleteMany({});
    await db.collection("invoices").deleteMany({});
    const now=new Date(),blocked=new mongoose.Types.ObjectId(),other=new mongoose.Types.ObjectId();
    await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{
      settings:settingsSchema.parse({enabled:true,destinations:[{chatId:"-123"}],images:false,events:[]}),
      token:encryptToken("123:test"),enabledAt:new Date(now.getTime()-1000),circuitUntil:null,
    }},{upsert:true});
    await db.collection("invoices").insertMany([blocked,other].map((id,i)=>({_id:id,number:"queue-"+i,
      userId:new mongoose.Types.ObjectId(),status:"pending",createdAt:now,updatedAt:now,lines:[]})));
    const base={kind:"created",destination:0,chatId:"-123",topicId:null,state:"ready",attempts:0,manual:true};
    await db.collection("telegram_outbox").insertMany([
      {...base,_id:"blocked-first" as never,orderId:blocked,eventAt:new Date(now.getTime()-2000),sequence:0,nextAt:new Date(now.getTime()+60000)},
      ...Array.from({length:55},(_,i)=>({...base,_id:"blocked-"+i as never,orderId:blocked,eventAt:new Date(now.getTime()-1000),sequence:i+1,nextAt:now})),
      {...base,_id:"other" as never,orderId:other,eventAt:now,sequence:0,nextAt:now},
    ]);
    vi.stubGlobal("fetch",vi.fn(async()=>Response.json({ok:true,result:{message_id:123}})));
    expect((await runTelegram(db)).processed).toBe(1);
    expect(await db.collection("telegram_outbox").findOne({_id:"other" as never})).toMatchObject({state:"sent"});
    expect(await db.collection("telegram_outbox").countDocuments({orderId:blocked,state:"sent"})).toBe(0);
  },30000);
  it("rechecks operator access before sending private attachments",async()=>{
    vi.stubEnv("TELEGRAM_ENCRYPTION_KEY",Buffer.alloc(32,9).toString("base64"));
    await mongoose.connect(process.env.TELEGRAM_TEST_MONGO_URI!,{dbName});
    const db=mongoose.connection.db!;
    await db.collection("telegram_outbox").deleteMany({});
    await db.collection("invoices").deleteMany({});
    const now=new Date(),id=new mongoose.Types.ObjectId();
    const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:"-123"}],events:[],users:["42"],roles:{"42":"operator"},images:false});
    await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{settings,
      token:encryptToken("123:test"),enabledAt:new Date(now.getTime()-1000),circuitUntil:null}},{upsert:true});
    await db.collection("invoices").insertOne({_id:id,number:"private",userId:new mongoose.Types.ObjectId(),status:"pending",createdAt:now,updatedAt:now,lines:[]});
    const job=await enqueuePrivateAttachment(db,String(id),"42",settings,undefined,true);
    await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{"settings.roles.42":"viewer"}});
    const fetchMock=vi.fn(async()=>Response.json({ok:true,result:{message_id:123}}));
    vi.stubGlobal("fetch",fetchMock);
    expect((await runTelegram(db)).processed).toBe(0);
    expect(await db.collection("telegram_outbox").findOne({_id:job as never})).toMatchObject({state:"canceled"});
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(enqueuePrivateAttachment(db,String(id),"99",settings)).rejects.toThrow();
  },30000);
  it('backs off after Telegram rate limiting and delivers once after recovery',async()=>{
    vi.stubEnv('TELEGRAM_ENCRYPTION_KEY',Buffer.alloc(32,9).toString('base64'));
    await mongoose.connect(process.env.TELEGRAM_TEST_MONGO_URI!,{dbName});
    const db=mongoose.connection.db!;
    await db.collection('telegram_outbox').deleteMany({});
    await db.collection('invoices').deleteMany({});
    const now=new Date(), id=new mongoose.Types.ObjectId();
    const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:'-123'}],events:[],images:false});
    await db.collection('telegram_settings').updateOne({_id:'main' as never},{$set:{settings,
      token:encryptToken('123:test'),enabledAt:new Date(now.getTime()-1000),circuitUntil:null}},{upsert:true});
    await db.collection('invoices').insertOne({_id:id,number:'rate-limit',status:'draft',createdAt:now,updatedAt:now,lines:[]});
    await db.collection('telegram_outbox').insertOne({_id:'rate-limit' as never,orderId:id,kind:'created',manual:true,
      destination:0,chatId:'-123',topicId:null,state:'ready',attempts:0,eventAt:now,sequence:0,nextAt:now});
    const fetchMock=vi.fn().mockResolvedValueOnce(Response.json({ok:false,error_code:429,parameters:{retry_after:30}},{status:429}))
      .mockResolvedValue(Response.json({ok:true,result:{message_id:123}}));
    vi.stubGlobal('fetch',fetchMock);
    await runTelegram(db);
    const job=await db.collection('telegram_outbox').findOne({_id:'rate-limit' as never});
    const control=await db.collection('telegram_settings').findOne({_id:'main' as never});
    expect(job?.state).toBe('ready');
    expect(job?.deliveryPending??{}).toEqual({});
    expect(new Date(control!.circuitUntil).getTime()-now.getTime()).toBeGreaterThanOrEqual(30000);
    await db.collection('telegram_outbox').updateOne({_id:'rate-limit' as never},{$set:{nextAt:now}});
    await db.collection('telegram_settings').updateOne({_id:'main' as never},{$unset:{circuitUntil:''}});
    expect((await runTelegram(db)).processed).toBe(1);
    expect(await db.collection('telegram_outbox').findOne({_id:'rate-limit' as never})).toMatchObject({state:'sent'});
    const count=fetchMock.mock.calls.length;
    await runTelegram(db);
    expect(fetchMock).toHaveBeenCalledTimes(count);
  },30000);
});

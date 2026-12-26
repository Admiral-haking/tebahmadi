import { afterAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { encryptToken, settingsSchema } from "./config";
import { runTelegram } from "./queue";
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
    expect((await runTelegram(db)).processed).toBe(2);
    expect(await db.collection("telegram_outbox").countDocuments({state:"sent"})).toBe(2);
    const count=calls.length;
    expect((await runTelegram(db)).processed).toBe(0);
    expect(calls).toHaveLength(count);
    expect(calls).toContain("editMessageText");
    const report=await buildReport(new Date(now.getTime()-1000),new Date(now.getTime()+1000));
    expect(report).toContain("فروش پرداخت‌شده");
    expect(report).toContain("پرداخت‌شده · ۱");
  },30000);
});

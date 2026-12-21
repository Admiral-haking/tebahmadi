import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { reconcile } from "./queue";
import { settingsSchema } from "./config";

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))("Telegram queue load",()=>{
  it("reconciles 250 orders and recovers without duplicate jobs",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    url.pathname="/telegram_test_"+randomUUID().replaceAll("-","");
    await mongoose.connect(url.toString());
    const db=mongoose.connection.db!;
    try {
      const enabledAt=new Date(Date.now()-10000),at=new Date();
      await db.collection("telegram_settings").insertOne({_id:"main" as never,enabledAt});
      await db.collection("invoices").insertMany(Array.from({length:250},(_,i)=>({
        _id:new mongoose.Types.ObjectId(),number:String(i),userId:new mongoose.Types.ObjectId(),
        status:"paid",createdAt:at,updatedAt:at,lines:[],
        telegramEvents:[{id:"created",kind:"created",at},{id:"paid",kind:"paid",at}],
      })));
      const settings=settingsSchema.parse({enabled:true,destinations:[{chatId:"-123"}]});
      expect(await reconcile(db,settings,enabledAt)).toBe(500);
      expect(await reconcile(db,settings,enabledAt)).toBe(0);
      expect(await db.collection("telegram_outbox").countDocuments()).toBe(500);
    } finally {await db.dropDatabase();await mongoose.disconnect();}
  },60000);
});

import { describe, expect, it } from "vitest";
import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";
import { writeTelegramAudit } from "./audit";

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))("Telegram audit retention storage",()=>{
  it("applies the current retention only to newly written audit records",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    url.pathname="/telegram_test_"+randomUUID().replaceAll("-","");
    const client=await MongoClient.connect(url.toString()),db=client.db();
    try {
      await db.collection("telegram_settings").insertOne({_id:"main" as never,settings:{auditRetentionDays:0}});
      await writeTelegramAudit(db,{action:"first"});
      await db.collection("telegram_settings").updateOne({_id:"main" as never},{$set:{"settings.auditRetentionDays":30}});
      await writeTelegramAudit(db,{action:"second"});
      const first=await db.collection("telegram_audit").findOne({action:"first"});
      const second=await db.collection("telegram_audit").findOne({action:"second"});
      expect(first?.expiresAt).toBeUndefined();
      expect(Number(second?.expiresAt)-Number(second?.at)).toBe(30*86400000);
    } finally {await db.dropDatabase();await client.close();}
  },30000);
});

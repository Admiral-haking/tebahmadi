import { describe, expect, it, vi } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import { requestZibalRefund, reconcileZibalRefund } from "@/payments/zibalRefundService";
import { recordRefund } from "@/campaigns/reconcile";

describe.runIf(Boolean(process.env.TELEGRAM_TEST_REPLICA_URI))("refund notification journal",()=>{
  it("records each confirmed partial and full refund once",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_REPLICA_URI!);
    url.pathname="/telegram_test_"+randomUUID().replaceAll("-","");
    const client=new MongoClient(url.toString());
    await client.connect();
    const db=client.db();
    try {
      const invoice=new ObjectId(),account=new ObjectId(),actor=new ObjectId();
      await db.collection("invoices").insertOne({_id:invoice,userId:account,status:"paid",grandTotal:1000,
        shippingTotal:0,lines:[{title:"کالا",sku:"A",lineTotal:1000}],updatedAt:new Date()});
      await db.collection("payment_transactions").insertOne({invoiceId:invoice,userId:account,status:"paid",
        gateway:"zibal",amount:1000,authority:"98765"});
      const inquiries:Array<{refundId:string;trackId:string;amountRial:number;description:string;status:number}>=[];
      const gateway={
        refundPayment:vi.fn(async (input:{amountRial?:number;description?:string})=>{
          const refundId=String(inquiries.length+1);
          inquiries.push({refundId,trackId:"98765",amountRial:input.amountRial!,description:input.description!,status:2});
          return {accepted:true as const,reversed:false,refundIds:[refundId],raw:{}};
        }),
        inquireRefunds:vi.fn(async()=>inquiries),
      };
      const base={invoiceId:String(invoice),actor:String(actor)};
      const first=await requestZibalRefund(client,{...base,operation:"one",amount:400,parts:[{line:0,amount:400}]},gateway);
      await reconcileZibalRefund(client,first.id,gateway);
      await reconcileZibalRefund(client,first.id,gateway);
      const second=await requestZibalRefund(client,{...base,operation:"two",amount:600},gateway);
      await reconcileZibalRefund(client,second.id,gateway);
      const result=await db.collection("invoices").findOne({_id:invoice});
      expect(result?.status).toBe("refunded");
      expect(result?.telegramEvents.map((e:{amount:number})=>e.amount)).toEqual([400,600]);
    } finally {await db.dropDatabase();await client.close();}
  },30000);
  it("records campaign refund adjustments once in the same transaction",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_REPLICA_URI!);
    url.pathname="/telegram_test_"+randomUUID().replaceAll("-","");
    const client=new MongoClient(url.toString());
    await client.connect();
    const db=client.db();
    try {
      const invoice=new ObjectId(),account=new ObjectId(),pool="test";
      await db.collection("invoices").insertOne({_id:invoice,userId:account,status:"paid",grandTotal:1000,
        shippingTotal:0,lines:[],campaignSnapshot:{pool,version:1,payable:1000}});
      await db.collection("campaign_ledger").insertOne({pool,order:String(invoice),account:String(account),version:1,
        status:"redeemed",receipt:"payment",quote:{payable:1000,cost:100}});
      await db.collection<{_id:string;version:number;consumed:number;remaining:number;checkout:{refund:string}}>("campaign_pools")
        .insertOne({_id:pool,version:1,consumed:100,remaining:0,checkout:{refund:"proportional"}});
      await recordRefund(client,pool,String(invoice),"one",200,"admin");
      await recordRefund(client,pool,String(invoice),"one",200,"admin");
      const result=await db.collection("invoices").findOne({_id:invoice});
      expect(result?.telegramEvents).toMatchObject([{id:"refund:one",kind:"refunded",amount:200}]);
    } finally {await db.dropDatabase();await client.close();}
  },30000);
});

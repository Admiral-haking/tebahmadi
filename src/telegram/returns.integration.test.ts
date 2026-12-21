import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { receiveRegularLine } from "@/campaigns/returns";

vi.mock("@/orders/services/invoiceService",()=>({
  adjustInventoryForInvoice:vi.fn(async()=>{}),
}));

describe.runIf(Boolean(process.env.TELEGRAM_TEST_REPLICA_URI))("warehouse return notifications",()=>{
  it("journals a received quantity once in the same transaction",async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_REPLICA_URI!);
    url.pathname="/telegram_test_"+randomUUID().replaceAll("-","");
    await mongoose.connect(url.toString());
    const db=mongoose.connection.db!;
    const id=new mongoose.Types.ObjectId(),userId=new mongoose.Types.ObjectId();
    try {
      await db.collection("invoices").insertOne({
        _id:id,number:"return-test",userId,status:"paid",transportId:new mongoose.Types.ObjectId(),
        transportName:"test",shippingPrice:0,shippingTotal:0,subtotal:100,discountTotal:0,grandTotal:100,
        addressSnapshot:{fname:"test",lname:"test",phone:"000"},
        lines:[{productId:new mongoose.Types.ObjectId(),variantId:new mongoose.Types.ObjectId(),
          productSlug:"test",sku:"test",title:"test",priceModel:"fixed",qty:2,
          unitPriceBase:50,unitPriceEffective:50,lineTotal:100}],
      });
      await db.collection("payment_transactions").insertOne({invoiceId:id,userId,status:"paid",amount:100});
      const client=mongoose.connection.getClient();
      await receiveRegularLine(client,String(id),0,1,"tester");
      await receiveRegularLine(client,String(id),0,1,"tester");
      const invoice=await db.collection("invoices").findOne({_id:id});
      expect(invoice?.telegramEvents).toMatchObject([{kind:"return_received"}]);
      expect(await db.collection("invoice_returns").countDocuments({order:String(id)})).toBe(1);
    } finally {await db.dropDatabase();await mongoose.disconnect();}
  },30000);
});

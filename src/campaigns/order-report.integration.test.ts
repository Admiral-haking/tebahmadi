import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { reportPeriod } from "./report";
import { campaignOrderReport } from "./order-report";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("filters paid orders by product, customer, reward and status without counting duplicate ledger rows", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/orderreport_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), customer = new ObjectId(), first = new ObjectId(), second = new ObjectId();
    const created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertMany([
      { _id: first, userId: customer, status: "paid", subtotal: 100, grandTotal: 80, lines: [{ sku: "tea" }], campaignSnapshot: { pool: "pool", version: 1, productSavings: 10, savings: 10, shippingSavings: 0, coupon: 0 } },
      { _id: second, userId: new ObjectId(), status: "refunded", subtotal: 200, grandTotal: 150, lines: [{ sku: "honey" }], campaignSnapshot: { pool: "pool", version: 1, productSavings: 0, savings: 50, shippingSavings: 0, coupon: 0 } },
    ]);
    await db.collection("campaign_ledger").insertMany([
      { pool: "pool", version: 1, order: String(first), account: String(customer), status: "redeemed", created, refunded: 0, quote: { effects: [{ id: "gift" }] } },
      { pool: "pool", version: 1, order: String(first), account: String(customer), status: "redeemed", created, refunded: 0, quote: { effects: [{ id: "gift" }] } },
      { pool: "pool", version: 1, order: String(second), account: "other", status: "redeemed", created, refunded: 150, quote: { effects: [{ id: "other" }] } },
    ]);
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    expect(await campaignOrderReport(db, ["pool"], period, { product: "tea", customer: String(customer), reward: "gift", status: "paid" }))
      .toMatchObject({ totals: { orders: 1, customers: 1, gross: 100, payable: 80, refunded: 0, productDiscount: 10, campaignDiscount: 0 }, days: [{ orders: 1, payable: 80 }] });
    expect((await campaignOrderReport(db, ["pool"], period, { product: "honey", status: "paid" })).totals.orders).toBe(0);
  } finally { await client.close(); }
});

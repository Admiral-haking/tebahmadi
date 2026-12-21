import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { dailyReport, productReport, reportPeriod, rewardReport } from "./report";
import { summarizeCampaignDays } from "./comparison";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("reports real invoice, gift and visitor snapshots", async () => {
  const client = await MongoClient.connect("mongodb://127.0.0.1:27862/report_" + new ObjectId() + "?replicaSet=campaignDev");
  try {
    const db = client.db(), order = new ObjectId(), created = new Date("2026-12-21T12:00:00Z");
    await db.collection("invoices").insertOne({
      _id: order, status: "paid", subtotal: 100, discountTotal: 10, grandTotal: 110,
      campaignSnapshot: { productSavings: 6, savings: 10, shippingSavings: 2, gifts: [{ retail: 20 }] },
      lines: [
        { productSlug: "item", sku: "item", title: "کالا", qty: 1, lineTotal: 100 },
        { productSlug: "gift", sku: "gift", title: "هدیه", qty: 2, lineTotal: 0, giftRule: "gift", unitCostSnapshot: 7 },
      ],
    });
    await db.collection("campaign_ledger").insertOne({ pool: "pool", order: String(order), account: "account",
      status: "redeemed", created, quote: { payable: 110, cost: 5, effects: [{ id: "gift", title: "هدیه", action: "gift", amount: 0 }] } });
    await db.collection("campaign_events").insertOne({ pool: "pool", visitor: "visitor", event: "landing_view", created });
    const period = reportPeriod.parse({ start: "2026-12-21", end: "2026-12-21" });
    const [days, products, rewards] = await Promise.all([
      dailyReport(db, ["pool"], period), productReport(db, ["pool"], period), rewardReport(db, ["pool"], period),
    ]);
    expect(days[0]).toMatchObject({ paid: 1, uniqueVisitors: 1, grossMerchandise: 100, netMerchandise: 90, giftCost: 14, campaignDiscount: 10 });
    expect(products).toHaveLength(2); expect(rewards).toHaveLength(1);
    expect(summarizeCampaignDays(days)).toMatchObject({ orders: 1, payable: 110, giftCost: 14 });
  } finally { await client.close(); }
});

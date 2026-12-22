import { MongoClient, ObjectId } from "mongodb";
import { expect, it } from "vitest";
import { recordRefund } from "./reconcile";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "limits recorded allocations to the amount actually paid for each line",
  async () => {
    const client = await MongoClient.connect(
      "mongodb://127.0.0.1:27862/refund_caps_" + new ObjectId() + "?replicaSet=campaignDev",
    );
    try {
      const db = client.db(), order = new ObjectId(), account = new ObjectId(), pool = "discount";
      await db.collection("invoices").insertOne({
        _id: order, userId: account, status: "paid", grandTotal: 150, shippingTotal: 0,
        lines: [{ lineTotal: 100, sku: "a" }, { lineTotal: 100, sku: "b" }],
        campaignSnapshot: { pool, version: 1, items: [
          { original: 100, saving: 50, sku: "a" }, { original: 100, saving: 0, sku: "b" },
        ] },
      });
      await db.collection("campaign_ledger").insertOne({
        _id: "entry", pool, order: String(order), account: String(account), version: 1,
        status: "redeemed", receipt: "payment", quote: { payable: 150, cost: 0 },
      } as never);
      await db.collection("campaign_pools").insertOne({
        _id: pool, version: 1, consumed: 0, remaining: 0, checkout: { refund: "retain" },
      } as never);
      await expect(recordRefund(client, pool, String(order), "too_much", 60, "admin", false,
        [{ line: 0, amount: 60 }])).rejects.toThrow("INVALID_ALLOCATION");
      expect(await db.collection("campaign_adjustments").countDocuments()).toBe(0);
      const race = await Promise.allSettled(["race_a", "race_b"].map(reference =>
        recordRefund(client, pool, String(order), reference, 40, "admin", false,
          [{ line: 0, amount: 40 }]),
      ));
      expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
      await recordRefund(client, pool, String(order), "valid", 10, "admin", false,
        [{ line: 0, amount: 10 }]);
      await expect(recordRefund(client, pool, String(order), "again", 1, "admin", false,
        [{ line: 0, amount: 1 }])).rejects.toThrow("INVALID_ALLOCATION");
      await recordRefund(client, pool, String(order), "unallocated", 10, "admin");
      await expect(recordRefund(client, pool, String(order), "unknown_history", 1, "admin", false,
        [{ line: 1, amount: 1 }])).rejects.toThrow("REFUND_REVIEW");
    } finally {
      await client.close();
    }
  },
);

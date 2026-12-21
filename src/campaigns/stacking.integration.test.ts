import { ObjectId, MongoClient } from "mongodb";
import { describe, expect, it, vi } from "vitest";
import { checkoutQuote, type CartFacts } from "./checkout";
import { poolSchema, provisionIndexes } from "./ledger";
import { reconcileOrder, recordRefund, assertPayableReservation } from "./reconcile";
import { blank, newRule } from "./templates";
import { dailyReport, productReport, reportPeriod } from "./report";
import { DateTime } from "luxon";
import { campaignOrderReport } from "./order-report";

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("stacked campaign transactions", () => {
  it("quotes, reserves, settles and refunds each opted-in pool once", async () => {
    vi.stubEnv("CAMPAIGN_CHECKOUT", "1");
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/stack_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), account = new ObjectId(), order = new ObjectId(), receipt = new ObjectId();
      await provisionIndexes(db);
      const pool = (slug: string, priority: number, action: "fixed" | "percent") => poolSchema.parse({
        _id: slug + "_1", version: 1, enabled: true, remaining: 1000, held: 0, consumed: 0,
        stock: {}, timeoutMs: 60000,
        checkout: { refund: "proportional", stacking: "stack", priority, coupons: "after",
          limit: null, actor: "test", updated: new Date() },
        data: { ...blank, slug, title: slug, headline: slug, start: "2000-01-01T00:00:00Z",
          end: "2099-01-01T00:00:00Z", freight: action === "percent" ? 60 : null,
          prices: action === "fixed" ? [{ id: "p", name: "test", sku: "a", price: 900 }] : [],
          groups: [{ id: "g", title: "test", policy: "cumulative", limit: 1, lock: false,
            rules: [{ ...newRule("discount"), title: "test", action, amount: action === "fixed" ? 100 : 10,
              cap: 1000, base: "subtotal" }] }],
        },
      });
      const first = pool("first", 2, "fixed"), second = pool("second", 1, "percent");
      const pools = db.collection<ReturnType<typeof poolSchema.parse>>("campaign_pools");
      await pools.insertMany([first, second]);
      const cart: CartFacts = { account: String(account), subtotal: 1000, coupon: 0, shipping: 100,
        weight: 1, hasCoupon: false, selected: [], lines: [{ sku: "a", qty: 1, priceModel: "fixed",
          lineTotal: 1000, unitPriceEffective: 1000, variantId: "v" }] };
      const preview = await checkoutQuote(db, cart);
      expect(preview?.summary).toMatchObject({ payable: 780, savings: 280, shipping: 60 });
      expect(preview?.summary.components?.map(c => c.pool)).toEqual(["first_1", "second_1"]);
      const result = await client.withSession(s => s.withTransaction(() => checkoutQuote(db, cart, s, String(order))));
      expect(result?.summary.token).toBe(preview?.summary.token);
      expect(await db.collection("campaign_ledger").countDocuments({ order: String(order), status: "reserved" })).toBe(2);
      await db.collection("invoices").insertOne({ _id: order, userId: account, status: "paid",
        grandTotal: 780, subtotal: 1000, discountTotal: 280, shippingTotal: 60, lines: [{ lineTotal: 1000 }], campaignSnapshot: result!.summary });
      await db.collection("payment_transactions").insertOne({ _id: receipt, invoiceId: order,
        userId: account, amount: 780, status: "paid", gateway: "zibal" });
      const ledger = db.collection("campaign_ledger");
      await ledger.updateOne({ pool: "second_1", order: String(order) }, { $unset: { primaryPool: "" } });
      await expect(assertPayableReservation(client, "first_1", String(order), String(account), 780, 1)).rejects.toThrow("CAMPAIGN_CHANGED");
      expect(await reconcileOrder(client, "first_1", String(order))).toBe("review");
      await ledger.updateOne({ pool: "second_1", order: String(order) }, { $set: { primaryPool: "first_1" } });
      await assertPayableReservation(client, "first_1", String(order), String(account), 780, 1);
      expect(await reconcileOrder(client, "second_1", String(order))).toBe("redeemed");
      expect(await reconcileOrder(client, "first_1", String(order))).toBe("redeemed");
      expect(await pools.findOne({ _id: "first_1" } )).toMatchObject({ held: 0, consumed: 200, remaining: 800 });
      expect(await pools.findOne({ _id: "second_1" } )).toMatchObject({ held: 0, consumed: 120, remaining: 880 });
      const day = DateTime.now().setZone("Asia/Tehran").toISODate()!;
      const period = reportPeriod.parse({ start: day, end: day });
      expect(await dailyReport(db, ["second_1"], period)).toMatchObject([{ paid: 1, cost: 120, campaignDiscount: 80, shippingSubsidy: 40 }]);
      expect(await dailyReport(db, ["first_1", "second_1"], period)).toMatchObject([{ paid: 1, cost: 320, campaignDiscount: 280, shippingSubsidy: 40 }]);
      expect((await campaignOrderReport(db, ["second_1"], period, {})).totals).toMatchObject({
        orders: 1, payable: 780, productDiscount: 0, campaignDiscount: 80, shippingSubsidy: 40,
      });
      expect((await campaignOrderReport(db, ["first_1", "second_1"], period, {})).totals).toMatchObject({
        orders: 1, payable: 780, productDiscount: 100, campaignDiscount: 180, shippingSubsidy: 40,
      });
      expect(await productReport(db, ["first_1", "second_1"], period)).toMatchObject([{ units: 1, lineCount: 1 }]);
      await recordRefund(client, "first_1", String(order), "refund_1", 390, "test");
      await recordRefund(client, "first_1", String(order), "refund_1", 390, "test");
      expect(await pools.findOne({ _id: "first_1" } )).toMatchObject({ consumed: 100, remaining: 900 });
      expect(await pools.findOne({ _id: "second_1" } )).toMatchObject({ consumed: 60, remaining: 940 });
      expect(await dailyReport(db, ["first_1", "second_1"], period)).toMatchObject([{
        paid: 1, refunded: 390, restored: 160, cost: 320,
      }]);
    } finally { await client.close(); vi.unstubAllEnvs(); }
  });
});

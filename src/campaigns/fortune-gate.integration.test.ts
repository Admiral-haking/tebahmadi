import { MongoClient, ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { claimFortune, issueFortuneReading, fortuneClaims, provisionFortuneGateIndexes } from "./fortune-gate";
import { checkoutQuote, type CartFacts } from "./checkout";
import { poolSchema } from "./ledger";
import { blank } from "./templates";
import { yalda } from "./__fixtures__/yalda";

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("fortune reward access", () => {
  it("unlocks only the claiming account and revalidates the active campaign at checkout", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/fortune_gate_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), now = new Date(), account = String(new ObjectId()), other = String(new ObjectId());
      await provisionFortuneGateIndexes(db);
      const end = new Date(+now + 3600000);
      const pool = poolSchema.parse({
        _id: "yalda_1", version: 1, enabled: true, remaining: 100, held: 0, consumed: 0, stock: {}, timeoutMs: 60000,
        checkout: { catalog: true, limit: 1, priority: 1, coupons: "after", actor: "test", updated: now },
        data: { ...blank, copy: yalda.copy, slug: "yalda", title: "test", headline: "test", requireFortune: true,
          start: new Date(+now - 3600000).toISOString(), end: end.toISOString(),
          prices: [{ id: "p", name: "test", sku: "a", price: 40 }] },
      });
      await db.collection<typeof pool>("campaign_pools").insertOne(pool);
      const cart: CartFacts = { account, subtotal: 50, coupon: 0, shipping: 0, weight: 1,
        hasCoupon: false, selected: [], lines: [{ sku: "a", variantId: "v", priceModel: "fixed",
          qty: 1, unitPriceEffective: 50, lineTotal: 50 }] };
      expect(await checkoutQuote(db, cart)).toBeNull();
      const token = await issueFortuneReading(db, pool._id, 1, end, now);
      expect(await claimFortune(db, token, account, now)).toBe(true);
      expect(await claimFortune(db, token, account, now)).toBe(true);
      expect(await claimFortune(db, token, other, now)).toBe(false);
      expect(await fortuneClaims(db, [pool._id], other, now)).toEqual(new Set());
      expect((await checkoutQuote(db, cart))?.summary.payable).toBe(40);
      expect(await checkoutQuote(db, { ...cart, account: other })).toBeNull();
      expect(await checkoutQuote(db, { ...cart, guest: true })).toBeNull();
      await db.collection("campaign_pools").updateOne({ _id: pool._id as never }, { $set: { enabled: false } });
      expect(await checkoutQuote(db, cart)).toBeNull();
      expect(await claimFortune(db, token, account, new Date(+end + 1))).toBe(false);
    } finally { await client.close(); }
  });

  it("handles concurrent claims and multiple readings for the same account", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/fortune_race_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), now = new Date(), end = new Date(+now + 60000);
      await provisionFortuneGateIndexes(db);
      await db.collection("campaign_pools").insertOne({ _id: "yalda_1" as never, enabled: true,
        "data": { slug: "yalda", requireFortune: true, start: new Date(+now - 60000).toISOString(), end: end.toISOString() },
        checkout: { priority: 1 } });
      const account = String(new ObjectId()), other = String(new ObjectId());
      const a = await issueFortuneReading(db, "yalda_1", 1, end, now);
      const b = await issueFortuneReading(db, "yalda_1", 2, end, now);
      const results = await Promise.all([claimFortune(db, a, account, now), claimFortune(db, a, other, now),
        claimFortune(db, b, account, now)]);
      expect(results[0] || results[2]).toBe(true);
      expect(results[0] && results[1]).toBe(false);
      expect(results[0] && results[2]).toBe(false);
      expect(await db.collection("campaign_fortune_readings").countDocuments({ pool: "yalda_1", claimedBy: account })).toBe(1);
    } finally { await client.close(); }
  });
});

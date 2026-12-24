import { MongoClient, ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { checkoutQuote, type CartFacts } from "./checkout";
import { poolSchema } from "./ledger";
import { blank } from "./templates";
import { validateTargetReferences } from "./target-references";
import { guestPriceEligible } from "./guest-pricing";
import { displayPrices } from "./catalog";

describe.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")("targeted campaign integration", () => {
  it("checks customer history and actual cart categories before quoting and reserving", async () => {
    const client = await MongoClient.connect("mongodb://127.0.0.1:27862/target_" + new ObjectId() + "?replicaSet=campaignDev");
    try {
      const db = client.db(), account = new ObjectId(), category = new ObjectId();
      const target = { accounts: [], cohorts: ["returning" as const], skus: ["a"], categories: [String(category)] };
      await db.collection("users").insertOne({ _id: account, roles: ["customer"] });
      await db.collection("categories").insertOne({ _id: category, isActive: true });
      await db.collection("products").insertOne({ status: "active", variants: [{ sku: "a", active: true }] });
      expect(await validateTargetReferences(db, { ...target, accounts: [String(account)] })).toBe(true);
      expect(await validateTargetReferences(db, { ...target, categories: [String(new ObjectId())] })).toBe(false);
      const pool = poolSchema.parse({
        _id: "target_1", version: 1, enabled: true, remaining: 1000, held: 0, consumed: 0, stock: {}, timeoutMs: 60000,
        checkout: { catalog: false, guestPricing: false, limit: null, priority: 1, coupons: "after", actor: "test", updated: new Date() },
        data: { ...blank, slug: "target", title: "test", headline: "test", targeting: target,
          start: "2000-01-01T00:00:00Z", end: "2099-01-01T00:00:00Z",
          prices: [{ id: "p", name: "test", sku: "b", price: 900 }] },
      });
      await db.collection<typeof pool>("campaign_pools").insertOne(pool);
      expect(guestPriceEligible(pool)).toBe(false);
      expect(displayPrices([{ ...pool, checkout: { ...pool.checkout!, catalog: true } }], new Date()).size).toBe(0);
      const cart: CartFacts = { account: String(account), subtotal: 1000, coupon: 0, shipping: 0, weight: 0,
        hasCoupon: false, selected: [], lines: [{ sku: "b", categoryIds: [String(category)],
          variantId: "v", priceModel: "fixed", unitPriceEffective: 1000, lineTotal: 1000 }] };
      expect(await checkoutQuote(db, cart)).toBeNull();
      await db.collection("invoices").insertOne({ userId: account, status: "paid" });
      expect((await checkoutQuote(db, cart))?.summary.payable).toBe(900);
      expect(await checkoutQuote(db, { ...cart, lines: [{ ...cart.lines[0], categoryIds: [] }] })).toBeNull();
      const order = String(new ObjectId());
      const result = await client.withSession(s => s.withTransaction(() => checkoutQuote(db, cart, s, order)));
      expect(result?.summary.payable).toBe(900);
      expect(await db.collection("campaign_ledger").countDocuments({ order, status: "reserved" })).toBe(1);
    } finally { await client.close(); }
  });
});

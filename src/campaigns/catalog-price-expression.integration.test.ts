import { MongoClient } from "mongodb";
import { expect, it } from "vitest";
import { catalogPriceExpression } from "./catalog-price-expression";
import { reducedPrice, type CatalogPrices } from "./catalog";

it.runIf(process.env.CAMPAIGN_TEST_REPLICA === "1")(
  "matches storefront unit prices in MongoDB, including budget and offer boundaries",
  async () => {
    const client = new MongoClient("mongodb://127.0.0.1:27862/?replicaSet=campaignDev");
    const now = new Date("2026-01-01T00:00:00Z");
    const prices: CatalogPrices = new Map([
      ["a", [{ price: 30, remaining: 10 }, { price: 40, remaining: 15 }]],
      ["b", [
        { price: 20, remaining: 50, stacking: "stack", slug: "first" },
        { price: 5, remaining: 50, stacking: "stack", slug: "first" },
        { price: 0, remaining: 20, stacking: "stack", slug: "second" },
      ]],
    ]);
    const variants = [
      { sku: "a", price: { model: "fixed", amount: 50 }, inventory: { quantity: 1 } },
      { sku: "b", price: { model: "per_unit", amount: 50 }, inventory: { quantity: 1 } },
      { sku: "b", price: { model: "fixed", amount: 50 }, inventory: { quantity: 0 } },
      { sku: "b", price: { model: "quote", amount: 50 }, inventory: { quantity: 1 } },
      { sku: "c", price: { model: "fixed", amount: 50 }, inventory: { quantity: 1 }, offer: { amount: 10 } },
      { sku: "c", price: { model: "fixed", amount: 50 }, inventory: { quantity: 1 }, offer: { amount: 10, endsAt: now } },
      { sku: "c", price: { model: "fixed", amount: 50 }, inventory: { quantity: 1 }, offer: { amount: 10, endsAt: new Date(+now - 1) } },
    ];
    try {
      const results = await client.db("catalog_expression_test").aggregate([
        { $documents: variants },
        { $project: { _id: 0, value: { $let: {
          vars: { variant: "$$ROOT" }, in: catalogPriceExpression(prices, now),
        } }, ordinary: { $let: {
          vars: { variant: "$$ROOT" }, in: catalogPriceExpression(new Map(), now),
        } } } },
      ]).toArray();
      expect(results.map(r => r.value)).toEqual([40, 0, 50, 50, 40, 40, 50]);
      expect(results.map(r => r.ordinary)).toEqual([50, 50, 50, 50, 40, 40, 50]);
      expect(reducedPrice(50, prices.get("a"))).toBe(results[0].value);
      expect(reducedPrice(50, prices.get("b"))).toBe(results[1].value);
    } finally {
      await client.close();
    }
  },
);

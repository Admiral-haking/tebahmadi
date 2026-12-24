import { expect, it } from "vitest";
import { summarizeFeedPrices } from "./catalog-feed";

it("pairs the advertised price with its own in-stock variant's original price", () => {
  const variants = [
    { sku: "unavailable", active: true, price: { model: "fixed", amount: 10 }, inventory: { quantity: 0 } },
    { sku: "ordinary", active: true, price: { model: "fixed", amount: 100 }, inventory: { quantity: 2 } },
    { sku: "campaign", active: true, price: { model: "fixed", amount: 200 }, inventory: { quantity: 3 } },
    { sku: "inactive", active: false, price: { model: "fixed", amount: 1 }, inventory: { quantity: 8 } },
  ];
  const offers = new Map([["campaign", [{ price: 150, remaining: 100 }]]]);
  expect(summarizeFeedPrices(variants, offers, v => v.price.amount)).toEqual({
    price: 100, original: 100, inventory: 5,
  });
  expect(summarizeFeedPrices(variants, new Map([["campaign", [{ price: 50, remaining: 200 }]]]),
    v => v.price.amount)).toEqual({ price: 50, original: 200, inventory: 5 });
  expect(summarizeFeedPrices([variants[0]], offers, v => v.price.amount))
    .toEqual({ price: 10, original: 10, inventory: 0 });
  expect(summarizeFeedPrices([], offers, () => 0)).toEqual({ price: null, original: null, inventory: 0 });
});

import { it, expect } from "vitest";
import { displayPrices, publicDisplayPrices, publicVariantPrice, reducedPrice, reducedPriceSources } from "./catalog";
const now = new Date("2026-01-01T00:00:00Z");
const row = {
  remaining: 100,
  checkout: {
    catalog: true,
    coupons: "exclude" as const,
    priority: 1,
    actor: "test",
    limit: null,
    updated: now,
  },
  data: {
    start: now.toISOString(),
    end: "2026-01-02T00:00:00Z",
    prices: [{ id: "p", name: "نمونه", sku: "a", price: 30 }],
  },
};
it("offers only a reduction and preserves an explicitly free price", () => {
  expect(reducedPrice(25, [{ price: 30, remaining: 100 }])).toBeUndefined();
  expect(reducedPrice(50, [{ price: 0, remaining: 100 }])).toBe(0);
  expect(reducedPrice(50, displayPrices([row], now).get("a"))).toBe(30);
});
it("does not advertise a price whose saving exceeds the remaining campaign budget", () => {
  const prices = displayPrices([{ ...row, remaining: 10 }], now);
  expect(reducedPrice(50, prices.get("a"))).toBeUndefined();
  expect(reducedPrice(40, prices.get("a"))).toBe(30);
});
it("checks each stacked saving against its own remaining budget", () => {
  const first = { ...row, remaining: 10, checkout: { ...row.checkout, stacking: "stack" as const },
    data: { ...row.data, slug: "first" } };
  const second = { ...first, remaining: 15, data: { ...first.data, slug: "second",
    prices: [{ id: "q", name: "test", sku: "a", price: 40 }] } };
  expect(reducedPrice(50, displayPrices([first, second], now).get("a"))).toBe(40);
  expect(reducedPrice(60, displayPrices([first, second], now).get("a"))).toBeUndefined();
});
it("tries the next campaign when an exclusive offer cannot apply to the unit", () => {
  const first = { ...row, remaining: 10, data: { ...row.data, slug: "first" } };
  const second = { ...row, remaining: 20, data: { ...row.data, slug: "second",
    prices: [{ id: "q", name: "test", sku: "a", price: 40 }] } };
  expect(reducedPrice(50, displayPrices([first, second], now).get("a"))).toBe(40);
  expect(reducedPrice(35, displayPrices([first, second], now).get("a"))).toBe(30);
});
it("tracks only the campaign whose price is actually displayed and hides source ids from public feeds", () => {
  const first = { ...row, _id: "first", remaining: 10, data: { ...row.data, slug: "first" } };
  const second = { ...row, _id: "second", remaining: 20, data: { ...row.data, slug: "second",
    prices: [{ id: "q", name: "test", sku: "a", price: 40 }] } };
  const offers = displayPrices([first, second], now).get("a");
  expect(reducedPrice(50, offers)).toBe(40);
  expect(reducedPriceSources(50, offers)).toEqual(["second"]);
  expect(publicDisplayPrices([{ ...first, checkout: { ...first.checkout, guestPricing: true },
    data: { ...first.data, groups: [], freight: null } },
  { ...second, checkout: { ...second.checkout, guestPricing: true },
    data: { ...second.data, groups: [], freight: null } }], now).get("a"))
    .toEqual([
      { price: 30, remaining: 10, slug: "first" },
      { price: 40, remaining: 20, slug: "second" },
    ]);
});
it("publishes a campaign feed price only for an available priced variant", () => {
  const variant = { sku: "a", price: { model: "fixed" }, inventory: { quantity: 1 } };
  const prices = new Map([["a", [{ price: 30, remaining: 100 }]]]);
  expect(publicVariantPrice(variant, 50, prices)).toBe(30);
  expect(publicVariantPrice({ ...variant, price: { model: "per_unit" } }, 50, prices)).toBe(30);
  expect(publicVariantPrice({ ...variant, inventory: { quantity: 0 } }, 50, prices)).toBe(50);
  expect(publicVariantPrice({ ...variant, price: { model: "quote" } }, 50, prices)).toBe(50);
  expect(publicVariantPrice(variant, 20, prices)).toBe(20);
});
it("hides suppressed, exhausted and expired promotions", () => {
  expect(
    displayPrices([{ ...row, checkout: { ...row.checkout, catalog: false } }], now).size,
  ).toBe(0);
  expect(displayPrices([{ ...row, remaining: 0 }], now).size).toBe(0);
  expect(displayPrices([row], new Date(row.data.end)).size).toBe(0);
});

it("does not advertise a lower-priority price when a hidden campaign may win",()=>{
  const hidden={...row,checkout:{...row.checkout,catalog:false,priority:2}};
  expect(displayPrices([hidden,row],now).has("a")).toBe(false);
  expect(reducedPrice(50, displayPrices([{...hidden,data:{...hidden.data,end:now.toISOString()}},row],now).get("a"))).toBe(30);
});

it("combines only explicitly stackable public prices in priority order", () => {
  const first = { ...row, checkout: { ...row.checkout, stacking: "stack" as const },
    data: { ...row.data, slug: "first" } };
  const second = { ...first, data: { ...first.data, slug: "second",
    prices: [{ id: "p", name: "test", sku: "a", price: 20 }] } };
  expect(reducedPrice(50, displayPrices([first, second], now).get("a"))).toBe(20);
  expect(reducedPrice(50, displayPrices([first, { ...second, checkout: { ...second.checkout, stacking: "exclusive" } }], now).get("a"))).toBe(30);
  const third = { ...second, data: { ...second.data, slug: "third", prices: [{ id: "p", name: "test", sku: "a", price: 10 }] } };
  expect(reducedPrice(50, displayPrices([first, { ...second, checkout: { ...second.checkout, stacking: "exclusive" } }, third], now).get("a"))).toBe(10);
  expect(reducedPrice(50, displayPrices([first, { ...second, data: { ...second.data, slug: "first" } }], now).get("a"))).toBe(30);
});

it("publishes only guest-eligible, non-personalized prices to public feeds and schema", () => {
  const publicRow = { ...row, checkout: { ...row.checkout, guestPricing: true },
    data: { ...row.data, groups: [], freight: null } };
  expect(reducedPrice(50, publicDisplayPrices([publicRow], now).get('a'))).toBe(30);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, guestPricing: false } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, limit: 1 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, dailyBudget: 100 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, groups: [{}] } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, freight: 0 } }], now).size).toBe(0);
});

it("uses the daily ledger balance for each public campaign without hiding other offers", () => {
  const publicRow = { ...row, _id: "daily", checkout: { ...row.checkout, guestPricing: true, dailyBudget: 25 },
    data: { ...row.data, groups: [], freight: null } };
  const other = { ...publicRow, _id: "other", checkout: { ...row.checkout, guestPricing: true },
    data: { ...publicRow.data, slug: "other", prices: [{ id: "q", name: "test", sku: "b", price: 30 }] } };
  const prices = publicDisplayPrices([publicRow, other], now, new Map([["daily", 10]]));
  expect(reducedPrice(50, prices.get("a"))).toBeUndefined();
  expect(reducedPrice(45, prices.get("a"))).toBe(30);
  expect(reducedPrice(50, prices.get("b"))).toBe(30);
  expect(reducedPrice(50, publicDisplayPrices([publicRow], now, new Map([["daily", 25]])).get("a"))).toBeUndefined();
});

it("publishes only guest-eligible, non-personalized prices to public feeds and schema", () => {
  const publicRow = { ...row, checkout: { ...row.checkout, guestPricing: true },
    data: { ...row.data, groups: [], freight: null } };
  expect(publicDisplayPrices([publicRow], now).get('a')).toEqual([{ price: 30, remaining: 100 }]);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, guestPricing: false } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, limit: 1 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, dailyBudget: 100 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, groups: [{}] } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, freight: 0 } }], now).size).toBe(0);
});

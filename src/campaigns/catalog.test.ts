import { it, expect } from "vitest";
import { displayPrices, publicDisplayPrices, publicVariantPrice, reducedPrice } from "./catalog";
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
  expect(reducedPrice(25, 30)).toBeUndefined();
  expect(reducedPrice(50, 0)).toBe(0);
  expect(reducedPrice(50, displayPrices([row], now).get("a"))).toBe(30);
});
it("publishes a campaign feed price only for an available priced variant", () => {
  const variant = { sku: "a", price: { model: "fixed" }, inventory: { quantity: 1 } };
  const prices = new Map([["a", 30]]);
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
  expect(displayPrices([{...hidden,data:{...hidden.data,end:now.toISOString()}},row],now).get("a")).toBe(30);
});

it("combines only explicitly stackable public prices in priority order", () => {
  const first = { ...row, checkout: { ...row.checkout, stacking: "stack" as const },
    data: { ...row.data, slug: "first" } };
  const second = { ...first, data: { ...first.data, slug: "second",
    prices: [{ id: "p", name: "test", sku: "a", price: 20 }] } };
  expect(displayPrices([first, second], now).get("a")).toBe(20);
  expect(displayPrices([first, { ...second, checkout: { ...second.checkout, stacking: "exclusive" } }], now).get("a")).toBe(30);
  const third = { ...second, data: { ...second.data, slug: "third", prices: [{ id: "p", name: "test", sku: "a", price: 10 }] } };
  expect(displayPrices([first, { ...second, checkout: { ...second.checkout, stacking: "exclusive" } }, third], now).get("a")).toBe(10);
  expect(displayPrices([first, { ...second, data: { ...second.data, slug: "first" } }], now).get("a")).toBe(30);
});

it("publishes only guest-eligible, non-personalized prices to public feeds and schema", () => {
  const publicRow = { ...row, checkout: { ...row.checkout, guestPricing: true },
    data: { ...row.data, groups: [], freight: null } };
  expect(publicDisplayPrices([publicRow], now).get('a')).toBe(30);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, guestPricing: false } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, limit: 1 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, checkout: { ...publicRow.checkout, dailyBudget: 100 } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, groups: [{}] } }], now).size).toBe(0);
  expect(publicDisplayPrices([{ ...publicRow, data: { ...publicRow.data, freight: 0 } }], now).size).toBe(0);
});

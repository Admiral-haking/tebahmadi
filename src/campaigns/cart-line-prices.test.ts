import { expect, it } from "vitest";
import { buildCartLinePrices } from "./cart-line-prices";

it("returns server-priced measured lines and excludes gifts", () => {
  const lines = [
    { variantId: "a", sku: "a", priceModel: "per_unit", unitPriceBase: 1200,
      requestedQty: 125, requestedUnit: "g", unitOfMeasure: "kg", lineTotal: 125 },
    { variantId: "gift", sku: "gift", priceModel: "fixed", qty: 1,
      unitPriceBase: 0, lineTotal: 0, giftRule: "gift" },
  ];
  expect(buildCartLinePrices(lines, [{ variant: "a", sku: "a", original: 125, saving: 25 }]))
    .toEqual([{ variantId: "a", base: 150, total: 100 }]);
  expect(() => buildCartLinePrices(lines, [{ variant: "other", sku: "a", original: 125, saving: 25 }]))
    .toThrow("CART_PRICE_REVIEW");
});

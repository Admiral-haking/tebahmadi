import { expect, it } from "vitest";
import { inStockPriceRange } from "./price-range";
import { Types } from "mongoose";
import { formatFinalProduct } from "./product-loader";

it("calculates listing price bounds from stocked variants only", () => {
  for (const key of ["min", "max"] as const) {
    const expression = inStockPriceRange("$$variant.campaignEffectivePrice", key);
    expect(expression["$" + key].$map.input).toMatchObject({
      $filter: {
        input: "$activeVariants",
        as: "variant",
        cond: { $gt: [{ $ifNull: ["$$variant.inventory.quantity", 0] }, 0] },
      },
    });
    expect(expression["$" + key].$map.in).toBe("$$variant.campaignEffectivePrice");
  }
});

it("does not show an out-of-stock variant as the card starting price", async () => {
  const product = await formatFinalProduct(
    {
      _id: new Types.ObjectId(),
      slug: "stocked-price",
      title: "کالای آزمایشی",
      attrs: {},
      activeVariants: [
        { sku: "EMPTY", price: { model: "fixed", amount: 10 }, inventory: { quantity: 0 } },
        { sku: "AVAILABLE", price: { model: "fixed", amount: 150 }, inventory: { quantity: 2 } },
      ],
    } as unknown as Parameters<typeof formatFinalProduct>[0],
    new Map(),
    new Map(),
  );
  expect(product.finalPrice).toBe(150);
  expect(product.inStock).toBe(true);
});


it("displays the lowest available campaign price and its matching original", async () => {
  const product = {
    _id: { toString: () => "product" }, slug: "herb", title: "گیاه", minPrice: 150,
    activeVariants: [
      { sku: "a", price: { model: "fixed", amount: 100 }, inventory: { quantity: 0 } },
      { sku: "b", price: { model: "fixed", amount: 180 }, inventory: { quantity: 1 } },
      { sku: "c", price: { model: "fixed", amount: 200 }, inventory: { quantity: 2 } },
    ],
  } as unknown as Parameters<typeof formatFinalProduct>[0];
  const card = await formatFinalProduct(product, new Map(),
    new Map([["c", [{ price: 150, remaining: 100 }]]]));
  expect(card).toMatchObject({ finalPrice: 150, originalPrice: 200, discountPercent: 25 });
});

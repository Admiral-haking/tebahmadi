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


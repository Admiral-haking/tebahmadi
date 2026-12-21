import { describe, expect, it } from "vitest";
import { advanceCart, localSelection, scopedRule, stackPolicy } from "./stacking";

describe("campaign stacking", () => {
  it("keeps overlapping rule identifiers separate", () => {
    expect(scopedRule("summer_2", "gift")).toBe("summer_2~gift");
    expect(localSelection(["summer_2~gift", "winter_1~gift", "gift"], "summer_2")).toEqual(["gift"]);
  });
  it("preserves exclusive behavior unless every participating campaign opts in", () => {
    expect(stackPolicy(undefined)).toBe("exclusive");
    expect(stackPolicy("stack")).toBe("stack");
  });
  it("passes the remaining merchandise and shipping to the next campaign without applying the coupon twice", () => {
    const cart = { subtotal: 1000, coupon: 100, shipping: 100, weight: 20, account: "user",
      hasCoupon: true, selected: [], lines: [{ sku: "a", qty: 2, priceModel: "fixed",
        lineTotal: 1000, unitPriceEffective: 500, variantId: "v" }] };
    const next = advanceCart(cart, { savings: 250, shipping: 40,
      items: [{ variant: "v", sku: "a", original: 1000, saving: 150, quantity: 2 }] });
    expect(next).toMatchObject({ subtotal: 750, coupon: 100, shipping: 40,
      lines: [{ lineTotal: 850, unitPriceEffective: 425 }] });
    expect(cart.lines[0].lineTotal).toBe(1000);
  });
});

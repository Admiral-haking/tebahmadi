import { expect, it } from "vitest";
import { estimateCartLine } from "./cart-estimate";

it("converts measured quantities to the catalog price unit before rounding", () => {
  expect(estimateCartLine({ priceModel: "per_unit", unitPriceBase: 1200,
    variantOfferAmount: 200, requestedQty: 125, requestedUnit: "g", unitOfMeasure: "kg" }))
    .toEqual({ base: 150, total: 125, discount: 25 });
  expect(estimateCartLine({ priceModel: "per_unit", unitPriceBase: 1200,
    requestedQty: 1, requestedUnit: "l", unitOfMeasure: "kg" })).toBeNull();
});

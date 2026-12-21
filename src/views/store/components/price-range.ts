type PriceBound = "min" | "max";

export function inStockPriceRange(price: string, bound: PriceBound) {
  return {
    ["$" + bound]: {
      $map: {
        input: {
          $filter: {
            input: "$activeVariants",
            as: "variant",
            cond: { $gt: [{ $ifNull: ["$$variant.inventory.quantity", 0] }, 0] },
          },
        },
        as: "variant",
        in: price,
      },
    },
  };
}

import type { ClientSession, Db } from "mongodb";
import type { Definition } from "./definition";
export function giftRules(data: Definition) {
  return data.groups.flatMap((g) => g.rules.filter((r) => r.action === "gift"));
}
export type Gift = {
  productId: string;
  variantId: string;
  sku: string;
  title: string;
  retail: number;
  available: number;
};
export async function giftInventory(
  db: Db,
  skus: string[],
  session?: ClientSession,
) {
  const stock = new Map<string, Gift>();
  if (!skus.length) return stock;
  const rows = await db
    .collection("products")
    .aggregate<Gift>(
      [
        { $match: { status: "active", "variants.sku": { $in: skus } } },
        { $unwind: "$variants" },
        {
          $match: {
            "variants.active": true,
            "variants.price.model": "fixed",
            "variants.sku": { $in: skus },
          },
        },
        {
          $project: {
            _id: 0,
            productId: { $toString: "$_id" },
            variantId: { $toString: "$variants._id" },
            sku: "$variants.sku",
            title: 1,
            retail: "$variants.price.amount",
            available: "$variants.inventory.quantity",
          },
        },
      ],
      { session },
    )
    .toArray();
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.sku)) {
      stock.delete(row.sku);
      continue;
    }
    seen.add(row.sku);
    if (
      Number.isSafeInteger(row.available) &&
      row.available > 0 &&
      Number.isSafeInteger(row.retail) &&
      row.retail >= 0
    )
      stock.set(row.sku, row);
  }
  return stock;
}

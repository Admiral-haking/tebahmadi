import { cache } from "react";
import { connectMongoose } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import type { Pool } from "./checkout";

export function activeFilter(now: Date) {
  return {
    enabled: true,
    "checkout.priority": { $exists: true },
    "data.start": { $lte: now.toISOString().slice(0, 19) + "Z" },
    "data.end": { $gte: now.toISOString().slice(0, 19) },
  };
}
type DisplayPool = Pick<Pool, "remaining" | "checkout"> & {
  data: Pick<Pool["data"], "prices" | "start" | "end">;
};
export function displayPrices(rows: DisplayPool[], now: Date) {
  const prices = new Map<string, number>();
  // Rows are in checkout priority order. A hidden campaign can still win
  // checkout, so publishing a lower-priority price could understate the charge.
  const first = rows.find(
    (p) =>
      p.data.start &&
      p.data.end &&
      p.checkout &&
      Date.parse(p.data.start) <= +now &&
      +now < Date.parse(p.data.end),
  );
  if (first?.checkout?.catalog && first.remaining > 0)
    for (const l of first.data.prices)
      if (l.price !== null) prices.set(l.sku, l.price);
  return prices;
}
export function reducedPrice(base: number, configured?: number) {
  return configured !== undefined &&
    Number.isSafeInteger(configured) &&
    configured >= 0 &&
    configured < base
    ? configured
    : undefined;
}
// Request-scoped only. No account, coupon or eligibility data in public output.
export const catalogPrices = cache(async () => {
  const empty = new Map<string, number>();
  if (process.env.CAMPAIGN_CHECKOUT !== "1") return empty;
  try {
    const mongo = await connectMongoose();
    if (!supportsMongoTransactions()) return empty;
    const now = new Date();
    const rows = await mongo.connection
      .db!.collection("campaign_pools")
      .find<DisplayPool>(activeFilter(now), {
        projection: {
          "data.prices": 1,
          "data.start": 1,
          "data.end": 1,
          "checkout.catalog": 1,
          remaining: 1,
        },
      })
      .sort({ "checkout.priority": -1, _id: 1 })
      .limit(32)
      .toArray();
    return displayPrices(rows, now);
  } catch {
    console.warn("Campaign catalog unavailable");
    return empty;
  }
});

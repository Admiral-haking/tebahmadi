import { cache } from "react";
import { connectMongoose } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import type { Pool } from "./checkout";
import { guestPriceEligible } from "./guest-pricing";
import { hasTargeting } from "./targeting";

export function activeFilter(now: Date) {
  return {
    enabled: true,
    "checkout.priority": { $exists: true },
    "data.start": { $lte: now.toISOString().slice(0, 19) + "Z" },
    "data.end": { $gte: now.toISOString().slice(0, 19) },
  };
}
type DisplayPool = Pick<Pool, "remaining" | "checkout"> & {
  data: Pick<Pool["data"], "prices" | "start" | "end" | "targeting"> & { slug?: string };
};
type PublicDisplayPool = Omit<DisplayPool, 'data'> & {
  data: DisplayPool['data'] & { groups: unknown[]; freight: number | null };
};
export function displayPrices(rows: DisplayPool[], now: Date) {
  const prices = new Map<string, number>();
  // Rows are in checkout priority order. A hidden campaign can still win
  // checkout, so publishing a lower-priority price could understate the charge.
  const live = rows.filter(p => p.checkout && p.data.start && p.data.end &&
    Date.parse(p.data.start) <= +now && +now < Date.parse(p.data.end));
  const first = live[0];
  if (!first?.checkout?.catalog || first.remaining <= 0 || hasTargeting(first.data.targeting)) return prices;
  const seen = new Set<string>();
  for (const [index, pool] of live.entries()) {
    if (index && first.checkout.stacking !== "stack") break;
    if (index && pool.checkout?.stacking !== "stack") continue;
    if (pool.data.slug && seen.has(pool.data.slug)) continue;
    if (pool.data.slug) seen.add(pool.data.slug);
    if (!pool.checkout?.catalog || pool.remaining <= 0 || hasTargeting(pool.data.targeting)) break;
    for (const line of pool.data.prices) {
      if (line.price !== null && (!prices.has(line.sku) || line.price < prices.get(line.sku)!))
        prices.set(line.sku, line.price);
    }
    if (first.checkout.stacking !== "stack") break;
  }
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
// Public feeds can advertise only available variants with a supported price.
export function publicVariantPrice(
  variant: { sku: string; active?: boolean; price: { model: string }; inventory?: { quantity?: number } },
  ordinary: number,
  prices: ReadonlyMap<string, number>,
) {
  if (variant.active === false || (variant.inventory?.quantity ?? 0) <= 0 ||
      !["fixed", "per_unit"].includes(variant.price.model)) return ordinary;
  return reducedPrice(ordinary, prices.get(variant.sku)) ?? ordinary;
}
// Public feeds and structured data cannot express a customer's eligibility.
// A daily cap also needs ledger state, so omit these offers from public claims.
export function publicDisplayPrices(rows: PublicDisplayPool[], now: Date) {
  const eligible = rows.filter(guestPriceEligible);
  if (eligible.some(row => row.checkout?.dailyBudget !== undefined)) return new Map<string, number>();
  return displayPrices(eligible, now);
}

// Request-scoped only. No account or coupon data is queried here.
const catalogPools = cache(async (): Promise<PublicDisplayPool[]> => {
  if (process.env.CAMPAIGN_CHECKOUT !== "1") return [];
  try {
    const mongo = await connectMongoose();
    if (!supportsMongoTransactions()) return [];
    const now = new Date();
    const rows = await mongo.connection
      .db!.collection("campaign_pools")
      .find<PublicDisplayPool>(activeFilter(now), {
        projection: {
          "data.prices": 1,
          "data.start": 1,
          "data.end": 1,
          "data.groups": { $slice: 1 },
          "data.freight": 1,
          "data.targeting": 1,
          "checkout.catalog": 1,
          "checkout.guestPricing": 1,
          "checkout.limit": 1,
          "checkout.dailyBudget": 1,
          "checkout.stacking": 1,
          "data.slug": 1,
          remaining: 1,
        },
      })
      .sort({ "checkout.priority": -1, _id: 1 })
      .limit(32)
      .toArray();
    return rows;
  } catch {
    console.warn("Campaign catalog unavailable");
    return [];
  }
});

export const catalogPrices = cache(async () => displayPrices(await catalogPools(), new Date()));
export const publicCatalogPrices = cache(async () => publicDisplayPrices(await catalogPools(), new Date()));

import { cache } from "react";
import { connectMongoose } from "@/lib/mongoose";
import { supportsMongoTransactions } from "@/lib/mongo";
import type { Pool } from "./checkout";
import { guestPriceEligible } from "./guest-pricing";
import { hasTargeting } from "./targeting";
import { dailyBudgetUsage } from "./daily-budget";

export function activeFilter(now: Date) {
  return {
    enabled: true,
    "checkout.priority": { $exists: true },
    "data.start": { $lte: now.toISOString().slice(0, 19) + "Z" },
    "data.end": { $gte: now.toISOString().slice(0, 19) },
  };
}
type DisplayPool = Pick<Pool, "remaining" | "checkout"> & {
  _id?: string;
  data: Pick<Pool["data"], "prices" | "start" | "end" | "targeting" | "requireFortune"> & { slug?: string };
};
type PublicDisplayPool = Omit<DisplayPool, 'data'> & {
  data: DisplayPool['data'] & { groups: unknown[]; freight: number | null };
};
export type CatalogOffer = {
  price: number;
  remaining: number;
  stacking?: "exclusive" | "stack";
  slug?: string;
  sourcePool?: string;
};
export type CatalogPrices = ReadonlyMap<string, readonly CatalogOffer[]>;

export function displayPrices(rows: DisplayPool[], now: Date) {
  const prices = new Map<string, CatalogOffer[]>();
  // Rows are in checkout priority order. A hidden campaign can still win
  // checkout, so publishing a lower-priority price could understate the charge.
  const live = rows.filter(p => p.checkout && p.data.start && p.data.end &&
    Date.parse(p.data.start) <= +now && +now < Date.parse(p.data.end));
  for (const pool of live) {
    if (!pool.checkout?.catalog || hasTargeting(pool.data.targeting)) break;
    if (!Number.isSafeInteger(pool.remaining) || pool.remaining <= 0) continue;
    // Checkout uses the last configured price for each SKU in a pool.
    const bySku = new Map(pool.data.prices.map(line => [line.sku, line.price]));
    for (const [sku, price] of bySku) {
      if (price === null || !Number.isSafeInteger(price) || price < 0) continue;
      const offers = prices.get(sku) ?? [];
      offers.push({
        price, remaining: pool.remaining,
        ...(pool.checkout.stacking ? { stacking: pool.checkout.stacking } : {}),
        ...(pool.data.slug ? { slug: pool.data.slug } : {}),
        ...(pool._id ? { sourcePool: pool._id } : {}),
      });
      prices.set(sku, offers);
    }
  }
  return prices;
}
function appliedOffers(base: number, offers?: readonly CatalogOffer[]) {
  if (!Number.isSafeInteger(base) || base < 0 || !offers) return undefined;
  let current = base;
  let applied = false;
  let stacking = false;
  const slugs = new Set<string>();
  const selected: CatalogOffer[] = [];
  for (const offer of offers) {
    const { price, remaining, stacking: policy, slug } = offer;
    if (applied && (!stacking || policy !== "stack" || (slug && slugs.has(slug)))) continue;
    // The same single-unit saving must fit the pool before it can be advertised.
    if (Number.isSafeInteger(price) && price >= 0 && price < current &&
        Number.isSafeInteger(remaining) && current - price <= remaining) {
      current = price;
      if (!applied) stacking = policy === "stack";
      applied = true;
      selected.push(offer);
      if (slug) slugs.add(slug);
    }
  }
  return current < base ? selected : undefined;
}
export function reducedPrice(base: number, offers?: readonly CatalogOffer[]) {
  const selected = appliedOffers(base, offers);
  return selected?.at(-1)?.price;
}
export function reducedPriceSources(base: number, offers?: readonly CatalogOffer[]) {
  return appliedOffers(base, offers)?.flatMap(offer => offer.sourcePool ? [offer.sourcePool] : []) ?? [];
}
// Public feeds can advertise only available variants with a supported price.
export function publicVariantPrice(
  variant: { sku: string; active?: boolean; price: { model: string }; inventory?: { quantity?: number } },
  ordinary: number,
  prices: CatalogPrices,
) {
  if (variant.active === false || (variant.inventory?.quantity ?? 0) <= 0 ||
      !["fixed", "per_unit"].includes(variant.price.model)) return ordinary;
  return reducedPrice(ordinary, prices.get(variant.sku)) ?? ordinary;
}
// Public feeds cannot express customer eligibility. Daily limits use the same
// ledger calculation as checkout and remain subject to revalidation there.
export function publicDisplayPrices(
  rows: PublicDisplayPool[], now: Date, dailyUsage?: ReadonlyMap<string, number>,
) {
  const eligible = rows.filter(guestPriceEligible);
  if (eligible.some(row => row.checkout?.dailyBudget !== undefined && (!row._id || !dailyUsage)))
    return new Map<string, CatalogOffer[]>();
  const prices = displayPrices(eligible.map(row => {
    const daily = row.checkout?.dailyBudget;
    if (daily === undefined || !row._id || !dailyUsage) return row;
    const used = dailyUsage.get(row._id) ?? 0;
    const available = Number.isSafeInteger(used) && used >= 0 ? Math.max(0, daily - used) : 0;
    return { ...row, remaining: Math.min(row.remaining, available) };
  }), now);
  return new Map([...prices].map(([sku, offers]) => [sku, offers.map(offer => {
    const publicOffer = { ...offer };
    delete publicOffer.sourcePool;
    return publicOffer;
  })]));
}

// Request-scoped only. No account or coupon data is queried here.
const catalogPools = cache(async () => {
  const empty = { rows: [] as PublicDisplayPool[], dailyUsage: new Map<string, number>(), now: new Date() };
  if (process.env.CAMPAIGN_CHECKOUT !== "1") return empty;
  try {
    const mongo = await connectMongoose();
    if (!supportsMongoTransactions()) return empty;
    const now = new Date();
    const rows = await mongo.connection
      .db!.collection("campaign_pools")
      .find<PublicDisplayPool>(activeFilter(now), {
        projection: {
          "data.prices": 1,
          "data.start": 1,
          "data.end": 1,
          "data.groups": 1,
          "data.freight": 1,
          "data.targeting": 1,
          "data.requireFortune": 1,
          "checkout.catalog": 1,
          "checkout.guestPricing": 1,
          "checkout.guestRewards": 1,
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
    const daily = rows.filter(guestPriceEligible)
      .filter(row => row.checkout?.dailyBudget !== undefined && row._id)
      .map(row => row._id!);
    const dailyUsage = await dailyBudgetUsage(mongo.connection.db!, daily, now);
    return { rows, dailyUsage, now };
  } catch {
    console.warn("Campaign catalog unavailable");
    return empty;
  }
});

export const publicCatalogPrices = cache(async () => {
  const { rows, dailyUsage, now } = await catalogPools();
  return publicDisplayPrices(rows, now, dailyUsage);
});
// Catalog callers have no customer context. Personalized offers belong to checkout.
export const catalogPrices = publicCatalogPrices;

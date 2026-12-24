import { hasTargeting, type Targeting } from "./targeting";
type GuestPool = {
  checkout?: { catalog?: boolean; guestPricing?: boolean; limit: number | null };
  data: { groups: unknown[]; freight: number | null; prices: unknown[]; targeting?: Targeting };
};

// Guest checkout can use explicitly public catalog prices only. Customer
// limits, reward rules and shipping benefits require an authenticated account.
export function guestPriceEligible(pool: GuestPool) {
  return Boolean(pool.checkout?.catalog && pool.checkout.guestPricing &&
    pool.checkout.limit === null && pool.data.groups.length === 0 &&
    pool.data.freight === null && pool.data.prices.length > 0 && !hasTargeting(pool.data.targeting));
}

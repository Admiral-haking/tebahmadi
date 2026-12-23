import { hasTargeting, type Targeting } from "./targeting";
type GuestPool = {
  checkout?: { catalog?: boolean; guestPricing?: boolean; guestRewards?: boolean; limit: number | null };
  data: { groups: unknown[]; freight: number | null; prices: unknown[]; targeting?: Targeting; requireFortune?: boolean };
};
const guestConditionFields = new Set(["subtotal", "eligible", "quantity", "shipping", "weight"]);

function safeGuestRule(rawRule: unknown) {
  if (!rawRule || typeof rawRule !== "object") return false;
  const rule = rawRule as { action?: unknown; sku?: unknown; cost?: unknown; conditions?: unknown };
  const conditions = rule.conditions;
  if (conditions !== undefined && (!Array.isArray(conditions) || conditions.some((condition) =>
    !condition || typeof condition !== "object" ||
    !guestConditionFields.has((condition as { field?: unknown }).field as string)))) return false;
  if (rule.action === "shipping") return Number.isSafeInteger(rule.cost) && (rule.cost as number) >= 0;
  return rule.action === "gift" && typeof rule.sku === "string" && !!rule.sku.trim() &&
    Number.isSafeInteger(rule.cost) && (rule.cost as number) > 0;
}

function safeGuestRewards(pool: GuestPool) {
  if (pool.checkout?.guestRewards !== true || pool.checkout.limit !== null ||
      pool.data.freight !== null || pool.data.requireFortune || hasTargeting(pool.data.targeting) ||
      pool.data.groups.length === 0 ||
      (pool.data.prices.length > 0 && !(pool.checkout.catalog && pool.checkout.guestPricing))) return false;
  return pool.data.groups.every((raw) => {
    if (!raw || typeof raw !== "object") return false;
    const group = raw as { policy?: unknown; limit?: unknown; minSelections?: unknown; rules?: unknown };
    if (!Array.isArray(group.rules) || group.rules.length === 0 ||
        (group.policy !== "cumulative" && group.policy !== "choice")) return false;
    if (group.policy === "choice" &&
        (!Number.isSafeInteger(group.limit) || (group.limit as number) < 1 ||
         !Number.isSafeInteger(group.minSelections) || (group.minSelections as number) < 1 ||
         (group.minSelections as number) > (group.limit as number) ||
         (group.minSelections as number) > group.rules.length)) return false;
    return group.rules.every(safeGuestRule);
  });
}

export function guestRewardsEligible(pool: GuestPool) {
  return safeGuestRewards(pool);
}

// Guests may only receive explicitly public prices and/or non-personalized
// gift/shipping rules. No per-customer caps, targeted rules, fortune gates,
// monetary discounts, or campaign-defined freight are allowed on this path.
export function guestPriceEligible(pool: GuestPool) {
  return Boolean(pool.checkout?.catalog && pool.checkout.guestPricing &&
    pool.checkout.limit === null && pool.data.freight === null && pool.data.prices.length > 0 &&
    !pool.data.requireFortune && !hasTargeting(pool.data.targeting) &&
    (pool.data.groups.length === 0 || safeGuestRewards(pool)));
}

export function guestCampaignEligible(pool: GuestPool) {
  return guestPriceEligible(pool) || safeGuestRewards(pool);
}

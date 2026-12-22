import type { CampaignSummary, CartFacts } from "./checkout";

export function stackPolicy(value: "exclusive" | "stack" | undefined) {
  return value ?? "exclusive";
}

export function scopedRule(pool: string, rule: string) {
  return pool + "~" + rule;
}

// Bare IDs are accepted only for an exclusive campaign. Stacked selections
// must identify their pool so equal rule IDs cannot affect another campaign.
export function localSelection(selected: string[], pool: string, exclusive = false) {
  return selected.flatMap(id => {
    const prefix = pool + "~";
    if (id.startsWith(prefix)) return [id.slice(prefix.length)];
    return exclusive && !id.includes("~") ? [id] : [];
  });
}

export function advanceCart(cart: CartFacts, summary: Pick<CampaignSummary, "savings" | "shipping" | "items">): CartFacts {
  const lines = cart.lines.map((line, index) => {
    const item = summary.items[index];
    if (!item || item.variant !== line.variantId.toString() || item.original !== line.lineTotal)
      throw Error("CAMPAIGN_CHANGED");
    const lineTotal = line.lineTotal - item.saving;
    const quantity = line.qty ?? 1;
    const unitPriceEffective = item.saving
      ? item.unitPrice ?? lineTotal / quantity : line.unitPriceEffective;
    return { ...line, lineTotal, unitPriceEffective };
  });
  const subtotal = cart.subtotal - summary.savings;
  if (!Number.isSafeInteger(subtotal) || subtotal < cart.coupon ||
      lines.some(line => !Number.isSafeInteger(line.unitPriceEffective))) throw Error("INVALID_CART");
  return { ...cart, subtotal, shipping: summary.shipping, lines };
}

export type ReservationPart = { pool: string; version: number };
export type ReservationSnapshot = ReservationPart & {
  payable: number;
  components?: (ReservationPart & { requiresReservation: boolean })[];
};

// The first committed component is the invoice's primary reservation.
export function reservationParts(snapshot: ReservationSnapshot): ReservationPart[] {
  const parts = snapshot.components
    ? snapshot.components.filter(part => part.requiresReservation).map(({ pool, version }) => ({ pool, version }))
    : [{ pool: snapshot.pool, version: snapshot.version }];
  if (!parts.length || parts.length > 32 || new Set(parts.map(p => p.pool)).size !== parts.length ||
      parts[0].pool !== snapshot.pool || parts[0].version !== snapshot.version ||
      parts.some(p => !/^[a-zA-Z0-9_-]{1,80}$/.test(p.pool) || !Number.isSafeInteger(p.version) || p.version < 1))
    throw Error("RECONCILIATION_REQUIRED");
  return parts;
}

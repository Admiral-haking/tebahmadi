import { convertQuantity } from "@/lib/commerce-quantity";

type Line = {
  variantId: { toString(): string }; sku: string; priceModel: string; unitPriceBase: number;
  qty?: number; requestedQty?: number; requestedUnit?: string; unitOfMeasure?: string;
  lineTotal: number; giftRule?: string;
};
type Item = { variant: string; sku: string; original: number; saving: number };
export type CartLinePrice = { variantId: string; base: number; total: number };

// Product-level savings are included here. Order and coupon discounts remain
// in the order summary, so they cannot be counted twice.
export function buildCartLinePrices(lines: readonly Line[], items?: readonly Item[]): CartLinePrice[] {
  const paid = lines.filter(line => !line.giftRule);
  const review = (): never => { throw Error("CART_PRICE_REVIEW"); };
  if (items && items.length !== paid.length) return review();
  return paid.map((line, index) => {
    const variantId = line.variantId.toString();
    const item = items?.[index];
    if (item && (item.variant !== variantId || item.sku !== line.sku || item.original !== line.lineTotal ||
        !Number.isSafeInteger(item.saving) || item.saving < 0 || item.saving > line.lineTotal)) return review();
    let quantity = line.qty ?? 0;
    if (line.priceModel === "per_unit") {
      try {
        quantity = convertQuantity(line.requestedQty ?? 0, line.requestedUnit, line.unitOfMeasure);
      } catch { return review(); }
    } else if (line.priceModel !== "fixed") return review();
    const base = Math.round(line.unitPriceBase * quantity);
    const total = line.lineTotal - (item?.saving ?? 0);
    if (!Number.isSafeInteger(base) || !Number.isSafeInteger(total) || quantity <= 0 ||
        total < 0 || base < total) return review();
    return { variantId, base, total };
  });
}

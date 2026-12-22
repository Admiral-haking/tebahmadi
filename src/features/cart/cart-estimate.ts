import { convertQuantity } from "@/lib/commerce-quantity";
type EstimateLine = {
  priceModel: "fixed" | "per_unit"; unitPriceBase: number; variantOfferAmount?: number;
  qty?: number; requestedQty?: number; requestedUnit?: string; unitOfMeasure?: string;
};

// Browser estimates are replaced by the server quote before checkout.
export function estimateCartLine(line: EstimateLine) {
  let quantity = line.qty ?? 1;
  if (line.priceModel === "per_unit") {
    try { quantity = convertQuantity(line.requestedQty ?? 0, line.requestedUnit, line.unitOfMeasure); }
    catch { return null; }
  }
  const unit = line.unitPriceBase;
  const offer = line.variantOfferAmount ?? 0;
  if (![quantity, unit, offer].every(Number.isFinite) || quantity < 0 || unit < 0 || offer < 0 || offer > unit) return null;
  const base = Math.round(unit * quantity);
  const total = Math.round((unit - offer) * quantity);
  if (!Number.isSafeInteger(base) || !Number.isSafeInteger(total)) return null;
  return { base, total, discount: base - total };
}

export function estimateCart(lines: Parameters<typeof estimateCartLine>[0][]) {
  return lines.reduce((sum, line) => {
    const price = estimateCartLine(line);
    if (price) { sum.subtotal += price.total; sum.discount += price.discount; }
    return sum;
  }, { subtotal: 0, discount: 0 });
}

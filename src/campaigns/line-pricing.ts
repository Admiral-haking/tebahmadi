import { convertQuantity } from '@/lib/commerce-quantity';

type Line = {
  priceModel: string;
  qty?: number;
  requestedQty?: number;
  requestedUnit?: string;
  unitOfMeasure?: string;
  unitPriceEffective: number;
  lineTotal: number;
};

// Configured prices use the catalog's price unit, even when the customer
// requested a different compatible unit. Round the resulting line once.
export function campaignLinePrice(line: Line, configured?: number): { saving: number; unitPrice?: number } {
  if (configured === undefined || !Number.isSafeInteger(configured) || configured < 0 ||
      configured >= line.unitPriceEffective || !Number.isSafeInteger(line.lineTotal)) return { saving: 0 };
  let units: number;
  if (line.priceModel === 'fixed') units = line.qty ?? 1;
  else if (line.priceModel === 'per_unit' && line.requestedQty && line.unitOfMeasure)
    units = convertQuantity(line.requestedQty, line.requestedUnit ?? line.unitOfMeasure, line.unitOfMeasure);
  else return { saving: 0 };
  if (!Number.isFinite(units) || units <= 0) return { saving: 0 };
  const total = Math.round(configured * units);
  const saving = line.lineTotal - total;
  return Number.isSafeInteger(total) && saving > 0 ? { saving, unitPrice: configured } : { saving: 0 };
}

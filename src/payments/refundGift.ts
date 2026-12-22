import { z } from 'zod';
import { INVENTORY_QUANTITY_SCALE } from '@/lib/inventory-state';

export const giftReturnMode = z.enum(['manual', 'require_received', 'require_received_before_any_refund']);
export type GiftReturnMode = z.infer<typeof giftReturnMode>;

type ReturnLine = {
  priceModel?: string; qty?: number; requestedQty?: number; receivedQty?: number; giftRule?: string;
};
function units(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value) || value < 0) return null;
  const scaled = Math.round(value * INVENTORY_QUANTITY_SCALE);
  return Number.isSafeInteger(scaled) && Math.abs(scaled / INVENTORY_QUANTITY_SCALE - value) < 1e-8 ? scaled : null;
}
export function assertGiftReturn(mode: GiftReturnMode | undefined, payment: {
  grandTotal: number; already: number; amount: number;
}, lines: ReturnLine[]) {
  const isFullRefund = payment.already + payment.amount === payment.grandTotal;
  const enforce = mode === 'require_received_before_any_refund'
    ? payment.amount > 0
    : mode === 'require_received' && isFullRefund;
  if (!enforce) return;
  for (const line of lines) {
    if (!line.giftRule) continue;
    const ordered = units(line.priceModel === 'fixed' ? line.qty : line.priceModel === 'per_unit' ? line.requestedQty : undefined);
    const received = units(line.receivedQty ?? 0);
    if (ordered === null || received === null || received !== ordered) throw Error('GIFT_RETURN_REQUIRED');
  }
}

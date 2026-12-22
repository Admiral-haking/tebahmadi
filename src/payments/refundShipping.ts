import { z } from 'zod';
import type { RefundPart } from '@/campaigns/refundAllocation';

export const shippingRefundMode = z.enum(['manual', 'full_order_only', 'never']);
export type ShippingRefundMode = z.infer<typeof shippingRefundMode>;

// An omitted allocation means the full remaining payment, as required by the
// refund service. Never infer a shipping allocation for a partial payment.
export function assertShippingRefund(mode: ShippingRefundMode | undefined, order: {
  grandTotal: number; shippingTotal: number; already: number; amount: number; shippingAllocated?: number;
}, parts?: RefundPart[]) {
  if (!mode || mode === 'manual') return;
  const previous = order.shippingAllocated ?? 0;
  const shipping = parts
    ? parts.filter(part => part.line === 'shipping').reduce((sum, part) => sum + part.amount, 0)
    : Math.max(0, order.shippingTotal - previous);
  const total = order.already + order.amount;
  if (previous + shipping > order.shippingTotal ||
      total - previous - shipping > order.grandTotal - order.shippingTotal ||
      (shipping > 0 && (mode === 'never' || total !== order.grandTotal)))
    throw Error('SHIPPING_REFUND_POLICY');
}

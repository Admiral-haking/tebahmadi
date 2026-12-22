import { describe, expect, it } from 'vitest';
import { assertGiftReturn } from './refundGift';

describe('gift return policy', () => {
  const lines = [
    { priceModel: 'fixed', qty: 2, receivedQty: 1, giftRule: 'sample' },
    { priceModel: 'per_unit', requestedQty: 0.5, receivedQty: 0.5, giftRule: 'weight' },
  ];
  const payment = { grandTotal: 100, already: 0, amount: 100 };
  it('keeps manual handling and partial refunds available', () => {
    expect(() => assertGiftReturn(undefined, payment, lines)).not.toThrow();
    expect(() => assertGiftReturn('require_received', { ...payment, amount: 50 }, lines)).not.toThrow();
  });
  it('requires actual receipt of all gifts before the final refund when configured', () => {
    expect(() => assertGiftReturn('require_received', payment, lines)).toThrow('GIFT_RETURN_REQUIRED');
    expect(() => assertGiftReturn('require_received', { ...payment, already: 50, amount: 50 },
      [{ ...lines[0], receivedQty: 2 }, lines[1]])).not.toThrow();
    expect(() => assertGiftReturn('require_received', payment, [{ priceModel: 'fixed', qty: 1 }])).not.toThrow();
  });
});

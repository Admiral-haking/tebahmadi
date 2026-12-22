import { describe, expect, it } from 'vitest';
import { assertShippingRefund } from './refundShipping';

const order = { grandTotal: 120, shippingTotal: 20, already: 0, amount: 30 };
describe('shipping refund policy', () => {
  it('keeps manual and historical policies compatible', () => {
    expect(() => assertShippingRefund(undefined, order, [{ line: 'shipping', amount: 10 }])).not.toThrow();
  });
  it('only refunds shipping on a full monetary refund when configured', () => {
    expect(() => assertShippingRefund('full_order_only', order, [{ line: 'shipping', amount: 10 }])).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('full_order_only', { ...order, already: 90 }, [{ line: 'shipping', amount: 20 }])).not.toThrow();
    expect(() => assertShippingRefund('full_order_only', { ...order, amount: 120 }, undefined)).not.toThrow();
  });
  it('prevents shipping refunds, including implicit full refunds', () => {
    expect(() => assertShippingRefund('never', order, [{ line: 0, amount: 30 }])).not.toThrow();
    expect(() => assertShippingRefund('never', order, [{ line: 'shipping', amount: 1 }])).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('never', { ...order, amount: 120 }, undefined)).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('never', { ...order, amount: 100 }, undefined)).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('never', { ...order, grandTotal: 100, shippingTotal: 0, amount: 100 }, undefined)).not.toThrow();
  });
  it('does not disguise shipping as merchandise in a discounted order', () => {
    expect(() => assertShippingRefund('never', { ...order, amount: 110 }, [{ line: 0, amount: 110 }])).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('full_order_only', { ...order, amount: 120 }, [{ line: 0, amount: 120 }])).toThrow('SHIPPING_REFUND_POLICY');
    expect(() => assertShippingRefund('full_order_only', { ...order, already: 100, amount: 20 },
      [{ line: 'shipping', amount: 20 }])).not.toThrow();
  });
});

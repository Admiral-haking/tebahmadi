import { describe, expect, it } from 'vitest';
import { campaignLinePrice } from './line-pricing';
import { advanceCart } from './stacking';

describe('campaign unit pricing', () => {
  it('uses the catalog unit for measured quantities and rounds the line once', () => {
    const line = { priceModel: 'per_unit', requestedQty: 250, requestedUnit: 'g',
      unitOfMeasure: 'kg', unitPriceEffective: 1000, lineTotal: 250 };
    expect(campaignLinePrice(line, 800)).toEqual({ saving: 50, unitPrice: 800 });
    expect(campaignLinePrice({ ...line, requestedQty: 333, lineTotal: 333 }, 777))
      .toEqual({ saving: 74, unitPrice: 777 });
    expect(campaignLinePrice(line, 1200)).toEqual({ saving: 0 });
  });
  it('carries the actual unit price through stacked campaigns', () => {
    const cart = { subtotal: 250, coupon: 0, shipping: 0, weight: 250, account: 'u',
      hasCoupon: false, selected: [], lines: [{ sku: 'a', variantId: 'v', priceModel: 'per_unit',
        requestedQty: 250, requestedUnit: 'g', unitOfMeasure: 'kg', unitPriceEffective: 1000, lineTotal: 250 }] };
    const next = advanceCart(cart, { savings: 50, shipping: 0,
      items: [{ variant: 'v', sku: 'a', original: 250, saving: 50, quantity: 1, unitPrice: 800 }] });
    expect(next.lines[0]).toMatchObject({ unitPriceEffective: 800, lineTotal: 200 });
    expect(campaignLinePrice(next.lines[0], 600)).toEqual({ saving: 50, unitPrice: 600 });
  });
});

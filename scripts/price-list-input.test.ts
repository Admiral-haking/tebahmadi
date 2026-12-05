import { describe, expect, it } from 'vitest';

import {
  buildPriceListUpdates,
  priceListInput,
  toTomanAmount,
} from './price-list-input.mjs';

describe('طب احمدی price list input', () => {
  it('converts the supplied thousand-toman values to site Toman amounts', () => {
    expect(toTomanAmount(497)).toBe(497_000);
    expect(toTomanAmount(1_600)).toBe(1_600_000);
    expect(toTomanAmount(179)).toBe(179_000);
  });

  it('keeps the two capsule package prices independent', () => {
    const updates = buildPriceListUpdates(priceListInput);

    expect(updates.bySku['TA-MEN-DELAY-HERBAL-CAPSULES']).toMatchObject({ amountToman: 390_000 });
    expect(updates.bySku['TA-MEN-DELAY-HERBAL-CAPSULES-10']).toMatchObject({ amountToman: 897_000 });
  });

  it('maps the existing natural catalog records explicitly', () => {
    const updates = buildPriceListUpdates(priceListInput);

    expect(updates.bySlug['slimming-oil']).toMatchObject({ amountToman: 535_000, tapinProductId: 27274 });
    expect(updates.bySlug['tab-ahmadi-deodorant-powder']).toMatchObject({ amountToman: 397_000, weightGrams: 20 });
    expect(updates.bySlug['queen-of-spain-argan-oil']).toMatchObject({ amountToman: 595_000, tapinProductId: 27290 });
  });

  it('includes the nationwide shipping amount separately from products', () => {
    const updates = buildPriceListUpdates(priceListInput);

    expect(updates.shippingAmountToman).toBe(179_000);
    expect(updates.products).toHaveLength(23);
  });
});

import { describe, expect, it } from 'vitest';
import { guestPriceEligible } from './guest-pricing';

describe('guest catalog pricing eligibility', () => {
  const pool = { checkout: { catalog: true, guestPricing: true, limit: null },
    data: { groups: [], freight: null, prices: [{ sku: 'a', price: 800 }] } };
  it('requires explicit public pricing and excludes personalized rules and shipping', () => {
    expect(guestPriceEligible(pool)).toBe(true);
    expect(guestPriceEligible({ ...pool, checkout: { ...pool.checkout, guestPricing: false } })).toBe(false);
    expect(guestPriceEligible({ ...pool, checkout: { ...pool.checkout, limit: 1 } })).toBe(false);
    expect(guestPriceEligible({ ...pool, data: { ...pool.data, groups: [{}] } })).toBe(false);
    expect(guestPriceEligible({ ...pool, data: { ...pool.data, freight: 0 } })).toBe(false);
    expect(guestPriceEligible({ ...pool, data: { ...pool.data, requireFortune: true } })).toBe(false);
  });
});

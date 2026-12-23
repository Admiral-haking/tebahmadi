import { describe, expect, it } from 'vitest';
import { guestCampaignEligible, guestPriceEligible } from './guest-pricing';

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

  it('allows only explicitly enabled, non-personalized reward rules for guests', () => {
    const rewards = {
      checkout: { catalog: false, guestPricing: false, guestRewards: true, limit: null },
      data: {
        groups: [
          { policy: 'cumulative', rules: [
            { action: 'gift', sku: 'GIFT-BASE', cost: 50 },
            { action: 'shipping', sku: '', cost: 0 },
          ] },
          { policy: 'choice', limit: 1, minSelections: 1, rules: [
            { action: 'gift', sku: 'GIFT-CHOICE', cost: 150 },
          ] },
        ],
        freight: null,
        prices: [],
      },
    };

    expect(guestCampaignEligible(rewards)).toBe(true);
    expect(guestCampaignEligible({
      checkout: { catalog: true, guestPricing: true, guestRewards: true, limit: null },
      data: { ...rewards.data, prices: [{ sku: 'a', price: 600 }] },
    })).toBe(true);
    expect(guestPriceEligible({
      checkout: { catalog: true, guestPricing: true, guestRewards: true, limit: null },
      data: { ...rewards.data, prices: [{ sku: 'a', price: 600 }] },
    })).toBe(true);
    expect(guestCampaignEligible({ ...rewards,
      checkout: { ...rewards.checkout, catalog: true, guestPricing: true, guestRewards: false },
      data: { ...rewards.data, prices: [{ sku: 'a', price: 600 }] },
    })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      checkout: { ...rewards.checkout, guestRewards: false } })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      checkout: { ...rewards.checkout, limit: 1 } })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      data: { ...rewards.data, prices: [{ sku: 'a', price: 500 }] } })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      data: { ...rewards.data, targeting: { accounts: ['a'], cohorts: [], skus: [], categories: [] } } })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      data: { ...rewards.data, groups: [{ policy: 'cumulative', rules: [
        { action: 'gift', sku: 'GIFT-BASE', cost: 0 },
      ] }] } })).toBe(false);
    expect(guestCampaignEligible({ ...rewards,
      data: { ...rewards.data, groups: rewards.data.groups.map((group, index) => index === 0
        ? { ...group, rules: group.rules.map((rule, ruleIndex) => ruleIndex === 0
          ? { ...rule, conditions: [{ field: 'orders', math: 'identity', operand: 0, op: 'gte', value: 1 }] }
          : rule) }
        : group) } })).toBe(false);
  });
});

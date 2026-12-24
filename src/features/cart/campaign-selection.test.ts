import { describe, expect, it } from 'vitest';
import { campaignSelectionContext, matchesCheckoutSelection } from './campaign-selection';

describe('campaign selection binding', () => {
  const summary = { pool: 'a_1', version: 2, components: [{ pool: 'a_1', version: 2 }, { pool: 'b_1', version: 1 }] };
  it('binds selections to the ordered campaign versions', () => {
    expect(campaignSelectionContext(summary)).toBe('a_1:2,b_1:1');
    const cart = { campaignSelection: { context: 'a_1:2,b_1:1', ids: ['a_1~gift'] } };
    expect(matchesCheckoutSelection(cart, ['a_1~gift'], summary)).toBe(true);
    expect(matchesCheckoutSelection(cart, ['a_1~gift'], { ...summary, components: [{ pool: 'a_1', version: 3 }] })).toBe(false);
    expect(matchesCheckoutSelection(cart, ['a_1~other'], summary)).toBe(false);
    expect(matchesCheckoutSelection(cart, [], summary)).toBe(false);
    expect(matchesCheckoutSelection({}, [], null)).toBe(true);
  });
});

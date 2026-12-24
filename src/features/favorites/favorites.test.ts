import { describe, expect, it } from 'vitest';
import { mergeFavoriteIds } from './favorites';
import { favoriteIdsSchema, favoriteMutationSchema } from './validation';

const a = '65a000000000000000000001', b = '65a000000000000000000002';
describe('favorites', () => {
  it('merges without duplicates while preserving order and enforcing the limit', () => {
    expect(mergeFavoriteIds([a], [b, a])).toEqual([a, b]);
    expect(() => mergeFavoriteIds([], Array.from({ length: 101 }, (_, i) => i.toString(16).padStart(24, '0')))).toThrow();
  });
  it('accepts only bounded product IDs and explicit mutations', () => {
    expect(favoriteIdsSchema.safeParse([a, b]).success).toBe(true);
    expect(favoriteMutationSchema.safeParse({ type: 'set', id: a, enabled: true }).success).toBe(true);
    expect(favoriteMutationSchema.safeParse({ type: 'set', id: '../private', enabled: true }).success).toBe(false);
    expect(favoriteMutationSchema.safeParse({ type: 'merge', ids: [a, a] }).success).toBe(false);
  });
});

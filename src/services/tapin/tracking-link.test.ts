import { describe, expect, it } from 'vitest';
import { postalTrackingUrl } from './tracking-link';
describe('postal tracking link', () => {
  it('only links valid postal codes to the fixed official portal', () => {
    expect(postalTrackingUrl('۰۴۵۱۵۰۵۲۷۹۱۰۲۷۰۹۱۰۰۸۳۱۴۷')).toBe('https://tracking.post.ir/');
    expect(postalTrackingUrl('javascript:alert(1)')).toBeNull();
    expect(postalTrackingUrl('1234')).toBeNull();
  });
});

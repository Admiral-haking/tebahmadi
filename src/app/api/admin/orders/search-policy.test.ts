import { describe, expect, it } from 'vitest';
import { orderSearchPattern } from './search-policy';

describe('admin order search', () => {
  it('treats punctuation as text and normalizes Persian digits and Arabic letters', () => {
    const pattern=orderSearchPattern('  روغن [عربي] ۱۲۳  ');
    expect(pattern?.test('روغن [عربی] 123')).toBe(true);
    expect(pattern?.test('روغن ع 123')).toBe(false);
  });
  it('rejects empty or excessively long searches', () => {
    expect(orderSearchPattern('  ')).toBeNull();
    expect(orderSearchPattern('x'.repeat(201))).toBeNull();
    expect(orderSearchPattern('[')?.test('[')).toBe(true);
  });
});

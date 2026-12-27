import { describe, expect, it } from 'vitest';
import { normalizeTrackingCode } from './tracking-code';
describe('tracking code input', () => {
  it('normalizes Persian digits and rejects invalid or unbounded values', () => {
    expect(normalizeTrackingCode(' ۰۴۵۱۲۳۴۵۶۷ ')).toBe('0451234567');
    expect(normalizeTrackingCode('AB-1234')).toBe('AB-1234');
    for (const value of ['abc', '045 123', '<script>', 'x'.repeat(81)]) expect(normalizeTrackingCode(value)).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { brandSlug, normalizeBrandName } from './brands';

describe('brand URLs', () => {
  it('uses the same slug for Persian and Arabic letter forms', () => {
    expect(brandSlug('طب احمدي')).toBe(brandSlug('طب احمدی'));
    expect(brandSlug('كريم نور')).toBe(brandSlug('کریم نور'));
  });

  it('normalizes whitespace and punctuation without losing Persian letters', () => {
    expect(normalizeBrandName('  طب   احمدی  ')).toBe('طب احمدی');
    expect(brandSlug('  NOOR / طب احمدی  ')).toBe('noor-طب-احمدی');
  });
});

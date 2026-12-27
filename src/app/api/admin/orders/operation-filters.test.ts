import { describe, expect, it } from 'vitest';
import { extraOrderFilter, operationFilter, operationQuery, tehranDateBoundary } from './operation-filters';

describe('operational order filters', () => {
  it('uses Tehran day boundaries for Persian dates and rejects invalid dates', () => {
    expect(tehranDateBoundary('۱۴۰۴/۰۱/۰۱')?.toISOString()).toBe('2025-03-20T20:30:00.000Z');
    expect(tehranDateBoundary('۱۴۰۴/۰۱/۰۱', true)?.toISOString()).toBe('2025-03-21T20:30:00.000Z');
    expect(tehranDateBoundary('۱۴۰۴/۰۷/۳۱')).toBeNull();
  });
  it('only accepts known operations and safe payment identifiers', () => {
    expect(operationFilter('$where')).toBeNull();
    expect(operationQuery('tracking-missing')).toHaveProperty('status', 'paid');
    expect(extraOrderFilter(new URLSearchParams({ payment: '$where', operation: 'unknown' }))).toEqual({});
  });
});

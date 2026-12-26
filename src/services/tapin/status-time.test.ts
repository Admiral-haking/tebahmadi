import { describe, expect, it } from 'vitest';
import { parseTapinStatusTime } from './status-time';

describe('Tapin status timestamps', () => {
  it('interprets unzoned provider timestamps in Tehran', () => {
    expect(parseTapinStatusTime('2026-12-26T12:12:08.226431')?.toISOString()).toBe('2026-12-26T08:42:08.226Z');
  });
  it('preserves explicit offsets and rejects invalid timestamps', () => {
    expect(parseTapinStatusTime('2026-12-26T12:12:08Z')?.toISOString()).toBe('2026-12-26T12:12:08.000Z');
    expect(parseTapinStatusTime('invalid')).toBeNull();
  });
});

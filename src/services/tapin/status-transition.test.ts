import { describe, expect, it } from 'vitest';
import { acceptTapinTransition } from './status-transition';

describe('Tapin status transitions', () => {
  const history = [{status: 5, changedAt: '2026-12-20T08:00:00Z'}, {status: 7, changedAt: '2026-12-21T08:00:00Z'}, {status: 70, changedAt: '2026-12-22T08:00:00Z'}];
  it('does not replace postal delivery with an old preparation or transit response', () => {
    expect(acceptTapinTransition(70, history, 2)).toBe(false);
    expect(acceptTapinTransition(70, history, 13, new Date('2026-12-20T09:00:00Z'))).toBe(false);
  });
  it('accepts a later financial event without treating it as delivery', () => {
    expect(acceptTapinTransition(70, history, 71, new Date('2026-12-23T08:00:00Z'))).toBe(true);
    expect(acceptTapinTransition(70, history, 72, new Date('2026-12-19T08:00:00Z'))).toBe(false);
  });
  it('allows a return after delivery and a later postal event after financial approval', () => {
    expect(acceptTapinTransition(70, history, 102, new Date('2026-12-24T08:00:00Z'))).toBe(true);
    expect(acceptTapinTransition(70, [{status:2},{status:70}], 5)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { tapinOperationalStatus, tapinNextAdminStatus, canChangeTapinAdminStatus } from './operational-status';

describe('Tapin operational status', () => {
  it('keeps confirmed postal evidence when the provider reports an unknown code', () => {
    expect(tapinOperationalStatus(999, [{ status: 5 }, { status: 7 }, { status: 999 }])).toBe(7);
    expect(tapinOperationalStatus(74, [{ status: 74 }])).toBeNull();
  });
  it('keeps delivery visible when finance approves later', () => {
    const history = [0, 1, 2, 5, 13, 14, 7, 70].map(status => ({ status }));
    expect(tapinOperationalStatus(70, history)).toBe(7);
    expect(tapinNextAdminStatus(70, history)).toBeNull();
  });
  it('never offers label printing based on a financial status alone', () => {
    expect(tapinNextAdminStatus(70, [])).toBeNull();
    expect(tapinNextAdminStatus(71, [])).toBeNull();
  });
  it('uses recorded preparation for the next action after financial approval', () => {
    const history=[{status:0},{status:1},{status:70}];
    expect(tapinOperationalStatus(70,history)).toBe(1);
    expect(tapinNextAdminStatus(70,history)?.status).toBe(2);
    expect(canChangeTapinAdminStatus(70,history,2)).toBe(true);
    expect(canChangeTapinAdminStatus(70,history,80)).toBe(false);
    expect(tapinNextAdminStatus(70,[...history,{status:5}])).toBeNull();
  });
  it('allows the next step for a known preparation state', () => {
    expect(tapinNextAdminStatus(1, [{ status: 1 }])?.status).toBe(2);
    expect(tapinNextAdminStatus(70, [{ status: 1 }, { status: 70 }])?.status).toBe(2);
  });
  it('rejects attempts to reset a delivered or financially approved shipment', () => {
    expect(canChangeTapinAdminStatus(70, [{ status: 7 }, { status: 70 }], 1)).toBe(false);
    expect(canChangeTapinAdminStatus(0, [{ status: 7 }], 80)).toBe(false);
    expect(canChangeTapinAdminStatus(1, [{ status: 1 }], 2)).toBe(true);
  });
  it('retains confirmed postal events when a later report is pending', () => {
    expect(tapinOperationalStatus(2, [{ status: 5 }, { status: 2 }])).toBe(5);
    expect(tapinOperationalStatus(70, [{ status: 7 }, { status: 101 }, { status: 70 }])).toBe(7);
    expect(tapinOperationalStatus(2, [{ status: 0 }, { status: 2 }])).toBe(2);
  });
  it('preserves return events after delivery', () => {
    expect(tapinOperationalStatus(71, [{ status: 7 }, { status: 10 }, { status: 71 }])).toBe(10);
    expect(tapinNextAdminStatus(0, [{ status: 7 }, { status: 0 }])).toBeNull();
  });
});

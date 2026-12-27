import { describe, expect, it } from 'vitest';
import { parseTelegramCommand } from './commands';
import { groupAllowsOperations, isGroupMutation } from './group-policy';

describe('Telegram command and group policy', () => {
  it('normalizes Persian commands and preserves arguments and bot mention', () => {
    expect(parseTelegramCommand('/سفارش@TebAhmadi_bot  INV-123')).toEqual({
      command: '/order', mention: 'tebahmadi_bot', args: ['INV-123'],
    });
    expect(parseTelegramCommand('/order@bad!')).toBeNull();
  });
  it('separates customer visibility from permission to change orders', () => {
    expect(groupAllowsOperations({ showCustomerDetails: true, allowOperations: false })).toBe(false);
    expect(groupAllowsOperations({ showCustomerDetails: false, allowOperations: true })).toBe(true);
    expect(groupAllowsOperations({})).toBe(false);
    expect(isGroupMutation('/track')).toBe(true);
    expect(isGroupMutation('shipment_refresh')).toBe(true);
    expect(isGroupMutation('shipment_next')).toBe(true);
    expect(isGroupMutation('shipment_view')).toBe(false);
  });
});

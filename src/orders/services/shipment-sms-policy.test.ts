import { describe, expect, it } from 'vitest';
import { shipmentSmsFailure, shipmentSmsId } from './shipment-sms-policy';
describe('shipment SMS delivery', () => {
  it('uses a stable key for each order and tracking code', () => {
    expect(shipmentSmsId('a','1')).toBe(shipmentSmsId('a','1'));
    expect(shipmentSmsId('a','1')).not.toBe(shipmentSmsId('a','2'));
    expect(shipmentSmsId('a','1')).not.toBe(shipmentSmsId('b','1'));
  });
  it('keeps network and provider uncertainty out of automatic retries', () => {
    expect(shipmentSmsFailure(new Error('sms_not_configured'))).toBe('failed');
    expect(shipmentSmsFailure(new Error('fetch failed'))).toBe('unknown');
    expect(shipmentSmsFailure(new Error('sms_provider_failed_500'))).toBe('unknown');
  });
});

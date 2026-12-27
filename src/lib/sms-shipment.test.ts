import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ config: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/cache', () => ({ loadSiteConfig: mocks.config }));
vi.mock('@/integrations/smsir', () => ({ sendSmsIrTemplate: mocks.send }));
import { sendShipmentTrackingSms } from './sms';

describe('shipment SMS template variables', () => {
  beforeEach(() => {
    vi.stubEnv('SMS_PROVIDER', 'sms_ir');
    vi.stubEnv('SMS_IR_API_KEY', 'test-key');
    mocks.config.mockReset();
    mocks.send.mockReset().mockResolvedValue(undefined);
  });
  it('maps provider placeholders to the shipment data', async () => {
    mocks.config.mockResolvedValue({ smsTemplates: { shipmentTracking: {
      template: '123', variables: ['ORDER', 'CARRIER', 'TRACK'],
    } } });
    await sendShipmentTrackingSms('09123456789', {
      orderNumber: 'INV-1', transportName: 'پست', trackingCode: '0451234567',
    });
    expect(mocks.send).toHaveBeenCalledWith(
      { apiKey: 'test-key', templateId: 123 }, '09123456789',
      [{ name: 'ORDER', value: 'INV-1' }, { name: 'CARRIER', value: 'پست' }, { name: 'TRACK', value: '0451234567' }],
    );
  });
});

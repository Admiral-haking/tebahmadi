import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
const sms = vi.hoisted(() => ({ send: vi.fn(), ready: vi.fn() }));
vi.mock('@/lib/sms', () => ({ sendShipmentTrackingSms: sms.send, shipmentSmsTemplateReady: sms.ready }));
import { processShipmentSms } from './shipment-sms-worker';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('shipment SMS outbox', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it('claims once across workers and never retries an uncertain delivery', async () => {
    const uri = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname = '/sms_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', uri.toString());
    await mongoose.connect(uri.toString());
    const invoices = mongoose.connection.db!.collection('invoices');
    await invoices.insertOne({ number: 'INV-SMS', addressSnapshot: { phone: '09123456789' },
      shipmentSms: [{ id: 'one', trackingCode: '0451234567', state: 'pending', createdAt: new Date() },
        { id: 'two', trackingCode: '0451234568', state: 'sending', owner: 'dead', leaseUntil: new Date(0) }] });
    sms.send.mockResolvedValue(undefined);
    sms.ready.mockResolvedValue(true);
    await Promise.all([processShipmentSms(), processShipmentSms()]);
    const result = await invoices.findOne({ number: 'INV-SMS' });
    expect(sms.send).toHaveBeenCalledTimes(1);
    expect(result?.shipmentSms.map((entry: {state:string}) => entry.state)).toEqual(['sent', 'unknown']);
    await processShipmentSms();
    expect(sms.send).toHaveBeenCalledTimes(1);
  });
  it('keeps messages pending while the template awaits approval', async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    const uri = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname = '/sms_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', uri.toString());
    await mongoose.connect(uri.toString());
    const invoices = mongoose.connection.db!.collection('invoices');
    await invoices.insertOne({ number: 'INV-PENDING', shipmentSms: [
      { id: 'one', trackingCode: '0451234567', state: 'pending', createdAt: new Date() },
    ] });
    sms.ready.mockResolvedValue(false);
    sms.send.mockClear();
    expect(await processShipmentSms()).toEqual({ sent: 0, failed: 0, unknown: 0 });
    expect(sms.send).not.toHaveBeenCalled();
    expect((await invoices.findOne({ number: 'INV-PENDING' }))?.shipmentSms[0].state).toBe('pending');
    await mongoose.connection.dropDatabase();
  });
});

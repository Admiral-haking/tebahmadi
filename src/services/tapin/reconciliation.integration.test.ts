import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { persistTapinStatus } from './persist-status';
import { acquireTapinSyncLease, finishTapinSyncLease, readTapinSyncHealth, renewTapinSyncLease } from './sync-health';
import { updateInvoiceProgress, attachDeliveredTapinTracking } from '@/orders/services/invoiceService';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('Tapin persistence and service lease', () => {
  const name = 'tapin_test_' + randomUUID().replaceAll('-', '');
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    vi.unstubAllEnvs();
  });
  it('preserves postal evidence across financial events and rejects old preparation responses', async () => {
    const uri = process.env.TELEGRAM_TEST_MONGO_URI!;
    const parsed = new URL(uri);
    parsed.pathname = '/' + name;
    vi.stubEnv('MONGO_URI', parsed.toString());
    await mongoose.connect(parsed.toString());
    const db = mongoose.connection.db!;
    const id = new mongoose.Types.ObjectId();
    const at = (day: number) => new Date(Date.UTC(2026, 11, day));
    await db.collection('invoices').insertOne({
      _id: id, number: 'INV-TEST-TAPIN', status: 'paid',
      tapinShipment: { orderId: 123, status: 2, registeredAt: at(1), statusHistory: [] },
    });
    for (const [status, day] of [[5, 2], [7, 3], [70, 4], [2, 1]] as const) {
      await persistTapinStatus({ invoiceId: String(id), status, barcode: '0451234567', changedAt: at(day), source: 'sync' });
    }
    const invoice = await db.collection('invoices').findOne({ _id: id });
    expect(invoice?.tapinShipment.status).toBe(70);
    expect(invoice?.tapinShipment.statusHistory.map((x: {status:number}) => x.status)).toEqual([2, 5, 7, 70]);
    expect(invoice?.tapinShipment.syncHistory.map((x: {outcome:string}) => x.outcome))
      .toEqual(['changed', 'changed', 'changed', 'ignored']);
  });
  it('allows only one service owner and records the last successful run', async () => {
    const owners = await Promise.all([acquireTapinSyncLease(), acquireTapinSyncLease()]);
    expect(owners.filter(Boolean)).toHaveLength(1);
    const owner = owners.find(Boolean)!;
    expect(await renewTapinSyncLease(owner)).toBe(true);
    await finishTapinSyncLease(owner, { checked: 1, updated: 1, failed: 0 });
    const health = await readTapinSyncHealth();
    expect(health.running).toBe(false);
    expect(health.lastSuccessAt).toBeTruthy();
    expect(health.lastResult?.checked).toBe(1);
  });
  it('records verified postal delivery without inventing a tracking code', async () => {
    const id=new mongoose.Types.ObjectId();
    const db=mongoose.connection.db!;
    await db.collection('invoices').insertOne({_id:id,number:'INV-NO-BARCODE',status:'paid',
      updatedAt:new Date(),createdAt:new Date(),lines:[],progress:{current:'in-progress'},
      tapinShipment:{orderId:1234,status:7,statusHistory:[{status:7,changedAt:new Date()}]}});
    expect(await updateInvoiceProgress(String(id),'packaged-posted')).toMatchObject({ok:false,reason:'tracking_code_required'});
    expect(await updateInvoiceProgress(String(id),'packaged-posted',{source:'tapin'})).toMatchObject({ok:true});
    expect(await updateInvoiceProgress(String(id),'order-finished',{source:'tapin'})).toMatchObject({ok:true});
    const invoice=await db.collection('invoices').findOne({_id:id});
    expect(invoice?.progress.current).toBe('order-finished');
    expect(invoice?.progress.packagedPostedTrackingNumber).toBeUndefined();
    await db.collection('invoices').updateOne({_id:id},{$set:{'tapinShipment.barcode':'0451234567'}});
    expect(await attachDeliveredTapinTracking(String(id),'0451234567')).toBe(true);
    expect(await attachDeliveredTapinTracking(String(id),'0451234567')).toBe(false);
    const updated=await db.collection('invoices').findOne({_id:id});
    expect(updated?.progress.packagedPostedTrackingNumber).toBe('0451234567');
  });
});

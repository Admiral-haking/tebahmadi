import { afterAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { updateOrderRecipient, recipientUpdateSchema } from './recipient-update';

const recipient = {
  fname:'علی', lname:'احمدی', phone:'۰۹۱۲۳۴۵۶۷۸۹', state:'تهران', city:'تهران',
  address:'خیابان بهار، پلاک ۱', postalCode:'۱۲۳۴۵۶۷۸۹۰',
};
describe('recipient validation', () => {
  it('normalizes Persian digits and rejects invalid contact details', () => {
    expect(recipientUpdateSchema.parse(recipient)).toMatchObject({phone:'09123456789',postalCode:'1234567890'});
    expect(recipientUpdateSchema.safeParse({...recipient,postalCode:'123'}).success).toBe(false);
    expect(recipientUpdateSchema.safeParse({...recipient,phone:'123'}).success).toBe(false);
    expect(recipientUpdateSchema.safeParse({...recipient,city:'کرج'}).success).toBe(false);
  });
});
describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('recipient changes', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    await mongoose.disconnect(); vi.unstubAllEnvs();
  });
  it('audits changes, rejects stale versions and refuses changes during Tapin registration', async () => {
    const uri = new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname = '/recipient_test_' + randomUUID().replaceAll('-', '');
    vi.stubEnv('MONGO_URI', uri.toString());
    await mongoose.connect(uri.toString());
    const invoices = mongoose.connection.db!.collection('invoices');
    const id = new mongoose.Types.ObjectId();
    const updatedAt = new Date();
    await invoices.insertOne({_id:id, number:'INV-TEST',status:'paid',updatedAt,addressSnapshot:recipient});
    expect(await updateOrderRecipient(String(id), {...recipient,state:'البرز',city:'کرج'}, 'admin', updatedAt.toISOString())).toEqual({ok:true});
    expect(await updateOrderRecipient(String(id), recipient, 'admin', updatedAt.toISOString())).toEqual({ok:false,reason:'conflict'});
    const updated = await invoices.findOne({_id:id});
    expect(updated?.recipientHistory).toHaveLength(1);
    expect(updated?.addressSnapshot.city).toBe('کرج');
    await invoices.updateOne({_id:id},{$set:{statusTransitionLock:{owner:'cancel',startedAt:new Date(),target:'canceled'}}});
    expect(await updateOrderRecipient(String(id),recipient,'admin')).toEqual({ok:false,reason:'conflict'});
    await invoices.updateOne({_id:id},{$unset:{statusTransitionLock:''}});
    await invoices.updateOne({_id:id},{$set:{'tapinRegistrationAttempt.manualId':'INV-TEST'}});
    expect(await updateOrderRecipient(String(id), recipient, 'admin')).toEqual({ok:false,reason:'edit_via_tapin'});
  });
});

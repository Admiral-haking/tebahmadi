import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { describe, expect, it } from 'vitest';
import { tapinStalledQuery, tapinStalledSince } from './stalled';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('stalled shipment query',()=>{
  it('uses postal history for financial events and excludes delivered parcels',async()=>{
    const client=new MongoClient(process.env.TELEGRAM_TEST_MONGO_URI!);
    await client.connect();
    const db=client.db('telegram_test_'+randomUUID().replaceAll('-',''));
    const now=new Date('2026-12-27T12:00:00Z'),old=new Date('2026-12-20T12:00:00Z');
    const shipments=[
      {orderId:1,status:70,registeredAt:old,statusChangedAt:now,statusHistory:[{status:5,changedAt:old},{status:70,changedAt:now}]},
      {orderId:2,status:70,registeredAt:old,statusChangedAt:now,statusHistory:[{status:7,changedAt:old},{status:70,changedAt:now}]},
      {orderId:3,status:2,registeredAt:old,statusChangedAt:now},
      {orderId:4,status:2,registeredAt:old,statusChangedAt:old},
      {orderId:5,status:7,registeredAt:old,statusChangedAt:old},
    ];
    try {
      const orders=db.collection('orders');
      await orders.insertMany(shipments.map(tapinShipment=>({tapinShipment})));
      const rows=await orders.find(tapinStalledQuery(now)).toArray();
      expect(rows.map(row=>row.tapinShipment.orderId).sort()).toEqual([1,4]);
      expect(shipments.filter(s=>{const since=tapinStalledSince(s);return since&&now.getTime()-since.getTime()>3*86400000;}).map(s=>s.orderId)).toEqual([1,4]);
    } finally {await db.dropDatabase();await client.close();}
  });
});

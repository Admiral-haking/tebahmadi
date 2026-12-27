import { describe, expect, it, vi } from 'vitest';
import { MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';
import type { Order, OrderEvent } from './order';

const mocks=vi.hoisted(()=>({send:vi.fn()}));
vi.mock('./api',()=>({telegram:mocks.send,TelegramError:class extends Error {code=503;},retryDelay:()=>1000}));
import { enqueueCustomerNotices, deliverCustomerNotices } from './customer-notifications';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('customer notification outbox',()=>{
  it('only sends opted-in linked accounts and never repeats an uncertain delivery',async()=>{
    const url=new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    url.pathname='/customer_notice_test_'+randomUUID().replaceAll('-','');
    const client=await MongoClient.connect(url.toString()), db=client.db();
    try {
      const order={_id:'order1',number:'INV-TEST'} as unknown as Order;
      const events=[{id:'paid1',kind:'paid',at:new Date().toISOString()}] as OrderEvent[];
      await db.collection('telegram_customer_links').insertOne({_id:'42' as never,userId:'user1'});
      await enqueueCustomerNotices(db,order,'user1',events);
      expect(await db.collection('telegram_customer_outbox').countDocuments()).toBe(0);
      await db.collection('telegram_customer_links').updateOne({_id:'42' as never},{$set:{notificationsEnabled:true}});
      await enqueueCustomerNotices(db,order,'user1',events);
      await enqueueCustomerNotices(db,order,'user1',events);
      expect(await db.collection('telegram_customer_outbox').countDocuments()).toBe(1);
      mocks.send.mockRejectedValueOnce(new Error('timeout'));
      await deliverCustomerNotices(db,'1:test');
      expect(await db.collection('telegram_customer_outbox').countDocuments({state:'dead'})).toBe(1);
      await deliverCustomerNotices(db,'1:test');
      expect(mocks.send).toHaveBeenCalledTimes(1);
    } finally {await db.dropDatabase();await client.close();mocks.send.mockReset();}
  });
});

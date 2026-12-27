import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { runTapinStatusSync } from './sync';
import { readTapinSyncHealth } from './sync-health';

describe.runIf(Boolean(process.env.TELEGRAM_TEST_MONGO_URI))('Tapin synchronization flow',()=>{
  it('updates postal progress, preserves financial evidence and records missing responses',async()=>{
    const uri=new URL(process.env.TELEGRAM_TEST_MONGO_URI!);
    uri.pathname='/tapin_flow_'+randomUUID().replaceAll('-','');
    vi.stubEnv('MONGO_URI',uri.toString());vi.stubEnv('TAPIN_WEBSERVICE_TOKEN','local-test');
    vi.stubEnv('TAPIN_SHOP_ID','local-shop');vi.stubEnv('TAPIN_AUTO_SYNC','1');
    const fetchMock=vi.fn(async(_url:RequestInfo|URL,init?:RequestInit)=>{
      const body=JSON.parse(String(init?.body)) as {orders_id:number[]};
      expect(body.orders_id).toEqual(expect.arrayContaining([111,222]));
      return Response.json({returns:{status:200},entries:{list:[
        {id:'one',order_id:111,status:70,barcode:'0451234567',last_change_status:'2026-12-26T12:00:00Z'},
      ]}});
    });
    vi.stubGlobal('fetch',fetchMock);
    try {
      await mongoose.connect(uri.toString());
      const db=mongoose.connection.db!,now=new Date(),old=new Date('2026-12-25T12:00:00Z');
      const ids=[new mongoose.Types.ObjectId(),new mongoose.Types.ObjectId()];
      await db.collection('invoices').insertMany(ids.map((id,i)=>({_id:id,number:'TEST-'+i,userId:new mongoose.Types.ObjectId(),
        status:'paid',createdAt:old,updatedAt:now,lines:[],progress:{current:'in-progress',history:[]},
        tapinShipment:{id:String(i),orderId:i?222:111,status:i?2:70,registeredAt:old,shopId:'local-shop',
          statusHistory:i?[]:[{status:7,changedAt:old,source:'sync'},{status:70,changedAt:old,source:'sync'}]}})));
      const result=await runTapinStatusSync();
      expect(result).toMatchObject({checked:2,failed:1});
      const delivered=await db.collection('invoices').findOne({_id:ids[0]});
      expect(delivered?.progress.current).toBe('order-finished');
      expect(delivered?.progress.packagedPostedTrackingNumber).toBe('0451234567');
      expect(delivered?.tapinShipment.status).toBe(70);
      const missing=await db.collection('invoices').findOne({_id:ids[1]});
      expect(missing?.tapinShipment.syncFailureCount).toBe(1);
      expect((await readTapinSyncHealth()).lastResult?.failed).toBe(1);
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally {
      if(mongoose.connection.readyState===1)await mongoose.connection.dropDatabase();
      await mongoose.disconnect();vi.unstubAllEnvs();vi.unstubAllGlobals();
    }
  },30000);
});

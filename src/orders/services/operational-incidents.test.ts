import { describe,expect,it } from 'vitest';
import { detectOrderIncidents } from './operational-incidents';
const now=new Date('2026-12-27T12:00:00Z');
describe('operational incident detection',()=>{
  it('distinguishes delayed preparation from unpaid orders',()=>{
    expect(detectOrderIncidents({status:'paid',paidAt:'2026-12-25T12:00:00Z'},now)).toContain('paid_unprepared');
    expect(detectOrderIncidents({status:'pending',createdAt:'2026-12-25T12:00:00Z'},now)).toEqual([]);
  });
  it('detects missing tracking and delivered postal evidence without relying on financial status',()=>{
    expect(detectOrderIncidents({status:'paid',progress:{current:'packaged-posted'}},now)).toContain('missing_tracking');
    const kinds=detectOrderIncidents({status:'paid',progress:{current:'in-progress'},tapinShipment:{
      status:70,barcode:'0451234567',statusHistory:[{status:7}],
    }},now);
    expect(kinds).toContain('status_mismatch');
    expect(detectOrderIncidents({status:'paid',progress:{current:'order-finished'},tapinShipment:{status:70,statusHistory:[{status:7}]}},now)).not.toContain('status_mismatch');
  });
  it('reports unknown provider statuses and synchronization failures',()=>{
    expect(detectOrderIncidents({status:'paid',tapinShipment:{status:74,syncFailureCount:2}},now))
      .toEqual(expect.arrayContaining(['unknown_tapin_status','tapin_failure']));
  });
  it('flags packing that has been open for a day and clears it after packing',()=>{
    const fulfillment={packingAt:'2026-12-25T12:00:00Z'};
    expect(detectOrderIncidents({status:'paid',progress:{current:'in-progress'},fulfillment},now)).toContain('packing_stalled');
    expect(detectOrderIncidents({status:'paid',fulfillment:{...fulfillment,packedAt:now}},now)).not.toContain('packing_stalled');
  });
});

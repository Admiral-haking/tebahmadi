import { describe, expect, it } from 'vitest';
import { customerTrackingPage } from './customer-tracking';

describe('customer shipment history',()=>{
  it('shows postal events without exposing financial events or internal notes',()=>{
    const view=customerTrackingPage({_id:'1',number:'INV-1',tapinShipment:{orderId:12,status:70,
      statusHistory:[{status:5,changedAt:'2026-12-20T08:00:00Z'},{status:7,changedAt:'2026-12-21T08:00:00Z'},
        {status:70,changedAt:'2026-12-22T08:00:00Z'}]}});
    expect(view.text).toContain('تحویل پست شد');
    expect(view.text).toContain('تحویل گیرنده شد');
    expect(view.text).not.toContain('مدیر مالی');
  });
  it('paginates and falls back to public website progress',()=>{
    const order={_id:'1',number:'INV-1',progress:{history:Array.from({length:6},(_,i)=>({
      state:'in-progress',changedAt:new Date(2026,11,i+1),
    }))}};
    expect(customerTrackingPage(order).hasNext).toBe(true);
    expect(customerTrackingPage(order,1)).toMatchObject({page:1,hasNext:false});
    expect(customerTrackingPage(order,1).text).toContain('در حال آماده‌سازی');
  });
});

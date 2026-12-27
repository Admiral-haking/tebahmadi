import { describe,expect,it } from 'vitest';
import { canCoalesceNotification,notificationSchedule,uniqueDestinations } from './delivery-policy';
describe('notification scheduling',()=>{
  it('delays quiet and digest messages while sending urgent errors immediately',()=>{
    const at=new Date('2026-12-27T21:00:00Z');
    const policy={quietHours:{enabled:true,start:23,end:8},digestEvents:['paid' as const],digestMinutes:60};
    expect(notificationSchedule('payment_failed',at,policy)).toEqual({nextAt:at,digest:false});
    expect(notificationSchedule('paid',at,policy).nextAt.getTime()).toBeGreaterThan(at.getTime());
  });
  it('coalesces nearby routine events only and deduplicates destinations',()=>{
    const at=new Date();
    expect(canCoalesceNotification({kind:'paid',eventAt:at},{kind:'confirmed',eventAt:at})).toBe(true);
    expect(canCoalesceNotification({kind:'paid',eventAt:at},{kind:'payment_failed',eventAt:at})).toBe(false);
    expect(uniqueDestinations([{chatId:'1'},{chatId:'1'},{chatId:'1',topicId:2}],[0,1,2])).toEqual([0,2]);
  });
});

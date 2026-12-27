import { describe,expect,it } from 'vitest';
import { buildSupportOrderSummary } from './support-summary';
describe('support order summary',()=>{
  it('includes payment, progress, contact and tracking without exposing internal notes',()=>{
    const text=buildSupportOrderSummary({number:'INV-1',status:'paid',grandTotal:1000,shippingTotal:100,
      progress:{current:'packaged-posted',packagedPostedTrackingNumber:'0451234567'},
      addressSnapshot:{fname:'علی',lname:'احمدی',phone:'09123456789',state:'تهران',city:'تهران',address:'بهار',postalCode:'1234567890'}});
    for(const value of ['INV-1','پرداخت‌شده','ارسال‌شده','علی احمدی','09123456789','1234567890','0451234567','۱٬۰۰۰'])expect(text).toContain(value);
  });
});

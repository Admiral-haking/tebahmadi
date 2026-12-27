import { describe,expect,it } from 'vitest';
import { matchOrderScan,normalizeScan } from './packing-scan';
describe('packing scan',()=>{
  const order={_id:'1',lines:[{variantId:'a',sku:'A-1'},{variantId:'b',sku:'B-2'}]};
  const codes=new Map([['a','12345'],['b','67890']]);
  it('matches Persian digits and the selected variant only',()=>{
    expect(normalizeScan(' ۱۲۳۴۵ ')).toBe('12345');
    expect(matchOrderScan(order,'۱۲۳۴۵',codes)).toBe(0);
    expect(matchOrderScan(order,'b-2',codes)).toBe(1);
    expect(matchOrderScan(order,'unknown',codes)).toBeNull();
  });
  it('rejects ambiguous barcodes',()=>{
    expect(matchOrderScan(order,'12345',new Map([['a','12345'],['b','12345']]))).toBeNull();
  });
});

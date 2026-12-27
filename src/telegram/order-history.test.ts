import { describe, expect, it } from 'vitest';
import { renderTelegramOrderHistory } from './order-history';

describe('Telegram order history', () => {
  it('combines order, recipient, postal and operator history in chronological order', () => {
    const {text}=renderTelegramOrderHistory('INV-<1>',{
      operationHistory:[{at:'2026-12-20T08:00:00Z',kind:'status',actor:'admin',reason:'<review>'}],
      recipientHistory:[{at:'2026-12-21T08:00:00Z',actor:'manager'}],
      progress:{history:[{state:'in-progress',changedAt:'2026-12-22T08:00:00Z'}]},
      tapinShipment:{statusHistory:[{status:5,changedAt:'2026-12-23T08:00:00Z'}]},
    },[{at:'2026-12-24T08:00:00Z',action:'note',actorName:'operator',note:'check'}],'42');
    expect(text).toContain('INV-&lt;1&gt;');
    expect(text).toContain('&lt;review&gt;');
    expect(text).toContain('اصلاح گیرنده');
    expect(text).toContain('تحویل پست شد');
    expect(text.indexOf('operator')).toBeLessThan(text.indexOf('manager'));
    expect(text).toContain('مسئول · 42');
  });
  it('bounds large histories and points to the full record', () => {
    const order={operationHistory:Array.from({length:50},(_,i)=>({
      at:new Date(1700000000000+i*1000),kind:'note',reason:'x'.repeat(500),
    }))};
    const {text,hasNext}=renderTelegramOrderHistory('INV-1',order,[]);
    expect(text.length).toBeLessThanOrEqual(3800);
    expect(hasNext).toBe(true);
    expect(renderTelegramOrderHistory('INV-1',order,[],undefined,8).hasNext).toBe(false);
  });
});

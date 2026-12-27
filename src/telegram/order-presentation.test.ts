import { describe, expect, it } from 'vitest';
import { boundedTelegramLines, orderItemsPage } from './order-presentation';

describe('Telegram order items', () => {
  it('shows the selected variant, quantity, unit price and line total', () => {
    const view = orderItemsPage({ _id: '1', number: 'INV-1', lines: [{
      title: 'روغن <مو>', variantSummary: 'weightGrams: 73 / volumeMl: 60',
      qty: 2, weightGrams: 146, unitPriceEffective: 500000, lineTotal: 1000000,
    }] }, 0);
    expect(view.text).toContain('&lt;مو&gt;');
    expect(view.text).toContain('۷۳ گرم');
    expect(view.text).toContain('قیمت واحد');
    expect(view.text).toContain('مجموع');
    expect(view.hasNext).toBe(false);
  });
  it('paginates long orders and respects financial visibility', () => {
    const order = { _id: '1', number: 'INV-1', lines: Array.from({ length: 6 }, () => ({ title: 'کالا', unitPriceEffective: 900 })) };
    const options = { messageTitle: 'سفارش', fields: { customer: true, location: true, financial: false, campaign: true } };
    expect(orderItemsPage(order, 0, options).hasNext).toBe(true);
    expect(orderItemsPage(order, 1, options).text).not.toContain('قیمت واحد');
    expect(boundedTelegramLines(['a', 'b'.repeat(500)], 200)).toContain('ادامه');
  });
  it('shows measured quantities and preserves every item when text is long', () => {
    const order={_id:'1',number:'INV-1',lines:Array.from({length:12},(_,i)=>({
      title:'کالا '+i+' <'.repeat(70),priceModel:'per_unit',requestedQty:250,requestedUnit:'g',
      unitOfMeasure:'kg',unitPriceEffective:100000,lineTotal:25000,
    }))};
    const pages=[];
    for(let i=0;i<20;i++){const view=orderItemsPage(order,i);pages.push(view.text);if(!view.hasNext)break;}
    expect(pages.join('\n')).toContain('مقدار · ۲۵۰ گرم');
    expect(pages.join('\n')).toContain('قیمت هر کیلوگرم');
    expect(pages.join('\n').match(/• <b>/g)).toHaveLength(12);
    expect(pages.every(p=>p.length<=3800)).toBe(true);
  });
});

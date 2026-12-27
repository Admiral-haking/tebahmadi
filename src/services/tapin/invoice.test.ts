import { describe, expect, it } from 'vitest';

import { invoiceTapinWeight, invoiceToTapin } from './invoice';
import { resolveTapinInsurance, resolveTapinPayType, resolveTapinPrePaidPrice } from './payment';

describe('Tapin shipment helpers', () => {
  it('calculates item weight using quantities and explicit overrides', () => {
    const invoice = {
      lines: [
        { variantId: 'v-1', qty: 2, weightGrams: 240 },
        { variantId: 'v-2', requestedQty: 3, weightGrams: 240 },
      ],
    };

    expect(invoiceTapinWeight(invoice, { itemWeights: [{ variantId: 'v-2', weightGrams: 100 }] })).toBe(540);
  });

  it('derives payment behavior from invoice shipping and requested values', () => {
    expect(resolveTapinPayType({ shippingPaymentMethod: 'on_delivery' }, 1)).toBe(2);
    expect(resolveTapinPayType({ shippingPaymentMethod: 'online' }, 3)).toBe(3);
    expect(resolveTapinPrePaidPrice(0, 1234)).toBe(1234);
    expect(resolveTapinInsurance(2, true)).toBe(false);
    expect(resolveTapinInsurance(1, true)).toBe(true);
  });
  it('sends unit weights for both catalog lines and multi-quantity custom gifts', () => {
    const invoice={number:'INV-1',addressSnapshot:{fname:'علی',lname:'احمدی',phone:'09123456789',
      address:'تهران خیابان بهار',postalCode:'1234567890'},lines:[
      {variantId:'a',title:'کالا',qty:2,weightGrams:240},
      {variantId:'b',title:'هدیه',qty:3,weightGrams:50,customGift:true},
    ]};
    const options={provinceCode:1,cityCode:1,boxId:1,packageWeight:100,orderType:0 as const,
      registerType:0 as const,contentType:1 as const,hasInsurance:false};
    expect(invoiceTapinWeight(invoice,{itemWeights:[]})).toBe(390);
    expect(invoiceToTapin(invoice,options).products.map(p=>p.weight)).toEqual([120,50]);
  });
  it('sends the full requested amount for measured products as one item', () => {
    const invoice={number:'INV-2',addressSnapshot:{fname:'علی',lname:'احمدی',phone:'09123456789',
      address:'تهران خیابان بهار',postalCode:'1234567890'},lines:[
      {variantId:'a',title:'کالا',priceModel:'per_unit',requestedQty:250,requestedUnit:'g',unitOfMeasure:'kg',
        unitPriceBase:100000,unitPriceEffective:80000,weightGrams:250},
    ]};
    const options={provinceCode:1,cityCode:1,boxId:1,packageWeight:100,orderType:0 as const,
      registerType:0 as const,contentType:1 as const,hasInsurance:false};
    expect(invoiceToTapin(invoice,options).products[0]).toMatchObject({count:1,price:250000,discount:50000,weight:250});
  });
});

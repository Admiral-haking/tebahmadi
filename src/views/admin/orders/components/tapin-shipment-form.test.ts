import { describe, expect, it } from 'vitest';

import {
  buildManualTapinPayload,
  calculateTapinProductWeight,
  manualTapinPayloadFingerprint,
  storedTapinUnitWeight,
} from './tapin-shipment-form';

describe('manual Tapin shipment form payload', () => {
  it('does not build a request while packaging choices are incomplete', () => {
    expect(
      buildManualTapinPayload({
        invoiceId: 'invoice-1',
        shopId: '',
        provinceCode: 1,
        cityCode: 2,
        boxId: 0,
        packageWeight: '',
        orderType: '',
        registerType: '',
        contentType: '',
        hasInsurance: null,
      }),
    ).toBeNull();
  });

  it('only sends the packaging values explicitly entered by the admin', () => {
    expect(
      buildManualTapinPayload({
        invoiceId: 'invoice-1',
        shopId: 'b3f8a6e5-4a0b-4e34-9a1b-1b5ef682b7dd',
        provinceCode: 1,
        cityCode: 2,
        boxId: 10,
        packageWeight: 180,
        orderType: 1,
        registerType: 0,
        contentType: 3,
        hasInsurance: false,
        payType: 1,
        itemWeights: [{ variantId: 'variant-1', weightGrams: 250 }],
      }),
    ).toEqual({
      invoiceId: 'invoice-1',
      shopId: 'b3f8a6e5-4a0b-4e34-9a1b-1b5ef682b7dd',
      provinceCode: 1,
      cityCode: 2,
      boxId: 10,
      packageWeight: 180,
      orderType: 1,
      registerType: 0,
      contentType: 3,
      hasInsurance: false,
      payType: 1,
      itemWeights: [{ variantId: 'variant-1', weightGrams: 250 }],
    });
  });

  it('uses the stored line weight when a legacy line has no variant id', () => {
    expect(
      calculateTapinProductWeight(
        [{ sku: 'SKU-1', quantity: 2, weightGrams: 280 }],
        {},
      ),
    ).toBe(280);
  });
  it('handles custom gifts and fractional measured products', () => {
    const gift={sku:'GIFT',quantity:3,weightGrams:50,customGift:true};
    const measured={sku:'WEIGHT',requestedQty:0.25,weightGrams:250,priceModel:'per_unit'};
    expect(storedTapinUnitWeight(gift)).toBe(50);
    expect(storedTapinUnitWeight(measured)).toBe(250);
    expect(calculateTapinProductWeight([gift,measured],{})).toBe(400);
    expect(calculateTapinProductWeight([gift],{GIFT:60})).toBe(180);
  });

  it('changes the quote fingerprint when any packaging choice changes', () => {
    const base = {
      invoiceId: 'invoice-1',
      shopId: 'b3f8a6e5-4a0b-4e34-9a1b-1b5ef682b7dd',
      provinceCode: 1,
      cityCode: 2,
      boxId: 10,
      packageWeight: 180,
      orderType: 1 as const,
      registerType: 0 as const,
      contentType: 1 as const,
      hasInsurance: true,
    };

    expect(manualTapinPayloadFingerprint(base)).not.toBe(
      manualTapinPayloadFingerprint({ ...base, packageWeight: 220 }),
    );
  });
});

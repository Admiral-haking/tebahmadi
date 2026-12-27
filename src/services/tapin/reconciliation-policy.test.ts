import { describe, expect, it } from 'vitest';
import { shipmentNeedsReconciliation, tapinExceptionEvent, tapinSyncSelection } from './reconciliation-policy';

describe('Tapin reconciliation policy', () => {
  it('rechecks delivered shipments when the paid site order is behind', () => {
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'in-progress'},tapinShipment:{status:7,barcode:'0451234567'}})).toBe(true);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'order-finished'},tapinShipment:{status:7,barcode:'0451234567'}})).toBe(false);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'order-finished'},tapinShipment:{status:7}})).toBe(true);
  });
  it('does not infer handover from a barcode or financial approval', () => {
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'in-progress'},tapinShipment:{status:2,barcode:'0451234567'}})).toBe(true);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'in-progress'},tapinShipment:{status:70,barcode:'0451234567',statusHistory:[{status:2}]}})).toBe(true); // Poll for a postal event without advancing progress.
    expect(shipmentNeedsReconciliation({status:'canceled',tapinShipment:{status:7,barcode:'0451234567'}})).toBe(false);
  });
  it('finishes an already shipped order on delivery evidence even without a new barcode', () => {
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'packaged-posted'},tapinShipment:{status:7}})).toBe(true);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'in-progress'},tapinShipment:{status:7}})).toBe(true);
  });
  it('keeps active and exceptional shipments eligible for polling', () => {
    expect(shipmentNeedsReconciliation({status:'paid',tapinShipment:{status:2}})).toBe(true);
    expect(shipmentNeedsReconciliation({status:'paid',tapinShipment:{orderId:123,status:102}})).toBe(true);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'packaged-posted',packagedPostedTrackingNumber:'0451234567'},tapinShipment:{orderId:123,status:102,barcode:'0451234567',exceptionEventStatus:102},telegramEvents:[{id:tapinExceptionEvent(123,102)!.id}]})).toBe(false);
    expect(shipmentNeedsReconciliation({status:'paid',progress:{current:'packaged-posted'},tapinShipment:{orderId:123,status:102,barcode:'0451234567'},telegramEvents:[{id:tapinExceptionEvent(123,102)!.id}]})).toBe(true);
    expect(tapinSyncSelection()).toHaveProperty('tapinShipment.orderId');
  });
  it('creates stable, distinct exception events only for actionable postal problems', () => {
    expect(tapinExceptionEvent('abc',102)?.id).toBe(tapinExceptionEvent('abc',102)?.id);
    expect(tapinExceptionEvent('abc',102)?.kind).toBe('shipment_exception');
    expect(tapinExceptionEvent('abc',12)?.id).not.toBe(tapinExceptionEvent('abc',102)?.id);
    expect(tapinExceptionEvent('abc',70)).toBeNull();
    expect(tapinExceptionEvent('abc',2)).toBeNull();
  });
});

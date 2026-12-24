import { describe, expect, it } from 'vitest';
import { applyAccountCartOperation, emptyAccountCart, matchesCheckoutCart, mergeGuestCart } from './account-cart';
import type { CartLine } from './cart-domain';

const line: CartLine = {
  productId: '65a000000000000000000004', variantId: '65a000000000000000000005',
  productSlug: 'herb', title: 'گیاه', sku: 'HERB', priceModel: 'fixed', qty: 2, unitPriceBase: 100,
};

describe('account cart merging', () => {
  it('combines matching quantities and preserves account lines', () => {
    const account = { ...emptyAccountCart(), lines: [line] };
    const merged = mergeGuestCart(account, { ...emptyAccountCart(), lines: [{ ...line, qty: 3 }] });
    expect(merged.lines).toHaveLength(1);
    expect(merged.lines[0].qty).toBe(5);
  });

  it('keeps measured units distinct and never imports a guest address', () => {
    const measured: CartLine = { ...line, priceModel: 'per_unit', requestedQty: 0.5, requestedUnit: 'kg' };
    const account = { ...emptyAccountCart(), lines: [measured] };
    const merged = mergeGuestCart(account, {
      ...emptyAccountCart(), lines: [{ ...measured, requestedUnit: 'g', requestedQty: 100 }],
      address: { fname: 'نام', lname: 'خانوادگی', phone: '09120000000' },
    });
    expect(merged.lines).toHaveLength(2);
    expect(merged).not.toHaveProperty('address');
  });
});

describe('account cart operations', () => {
  it('persists confirmed reward choices for the account without importing guest choices', () => {
    const initial = { cart: emptyAccountCart(), revision: 0, receipts: [], guestImports: [] };
    const selection = { context: 'pool_1:1', ids: ['gift'] };
    const result = applyAccountCartOperation(initial, { id: 'choose', revision: 0,
      action: { type: 'SET_CAMPAIGN_SELECTION', selection } });
    expect(result.document.cart.campaignSelection).toEqual(selection);
    const merged = mergeGuestCart(result.document.cart, { ...emptyAccountCart(),
      campaignSelection: { context: 'other:1', ids: ['other'] } });
    expect(merged.campaignSelection).toEqual(selection);
  });
  it('binds checkout only to the same purchased quantities and units', () => {
    const cart = { ...emptyAccountCart(), lines: [line] };
    expect(matchesCheckoutCart(cart, [{ productId: line.productId, variantId: line.variantId, qty: 2 }])).toBe(true);
    expect(matchesCheckoutCart(cart, [{ productId: line.productId, variantId: line.variantId, qty: 1 }])).toBe(false);
    const measured = { ...line, priceModel: 'per_unit' as const, requestedQty: 0.5, requestedUnit: 'kg' as const };
    expect(matchesCheckoutCart({ ...cart, lines: [measured] }, [{ productId: line.productId,
      variantId: line.variantId, requestedQty: 0.5, requestedUnit: 'g' }])).toBe(false);
  });
  it('does not apply a retried operation or guest import twice', () => {
    const initial = { cart: emptyAccountCart(), revision: 0, receipts: [], guestImports: [] };
    const operation = { id: 'op-1', revision: 0, action: { type: 'MERGE_GUEST' as const,
      guestId: 'guest-1', cart: { ...emptyAccountCart(), lines: [line] } } };
    const first = applyAccountCartOperation(initial, operation);
    expect(first.status).toBe('applied');
    const retry = applyAccountCartOperation(first.document, operation);
    expect(retry.status).toBe('duplicate');
    const secondImport = applyAccountCartOperation(first.document, { ...operation, id: 'op-2', revision: 1 });
    expect(secondImport.document.cart.lines[0].qty).toBe(2);
    expect(secondImport.status).toBe('duplicate');
  });

  it('rejects stale writes without overwriting newer changes', () => {
    const initial = { cart: emptyAccountCart(), revision: 0, receipts: [], guestImports: [] };
    const first = applyAccountCartOperation(initial, { id: 'one', revision: 0,
      action: { type: 'ADD_LINE', payload: line } });
    const stale = applyAccountCartOperation(first.document, { id: 'two', revision: 0,
      action: { type: 'REMOVE_LINE', variantId: line.variantId } });
    expect(stale.status).toBe('conflict');
    expect(stale.document.cart.lines).toHaveLength(1);
  });
});

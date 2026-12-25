import { describe, expect, it } from 'vitest';
import { recoverPersistentCart } from './cart-recovery';
import { cartAttributionSchema } from './cart-attribution-schema';
import { emptyAccountCart } from './account-cart';

const valid = { productId: '65a000000000000000000004', variantId: '65a000000000000000000005',
  productSlug: 'oil', title: 'روغن', sku: 'OIL', priceModel: 'fixed' as const, qty: 1, unitPriceBase: 100 };

describe('persistent cart recovery', () => {
  it('removes preview identifiers while retaining valid items and the rest of the cart', () => {
    const cart = { ...emptyAccountCart(), lines: [valid, { ...valid, productId: 'prod-rosemary-oil' }],
      savedLines: [{ ...valid, variantId: 'preview-variant' }], offerCode: 'TEST' };
    const recovered = recoverPersistentCart(cart);
    expect(recovered.removedLegacyLines).toBe(2);
    expect(recovered.cart).toMatchObject({ lines: [valid], savedLines: [], offerCode: 'TEST' });
    expect(cart.lines).toHaveLength(2);
  });
  it('accepts a legacy null attribution without losing valid attribution', () => {
    expect(cartAttributionSchema.parse(null)).toBeUndefined();
    expect(cartAttributionSchema.parse(undefined)).toBeUndefined();
    expect(cartAttributionSchema.parse({ source: 'campaign' })).toEqual({ source: 'campaign' });
    expect(cartAttributionSchema.safeParse('bad').success).toBe(false);
  });
});

import { isMongoObjectId, type CartLine } from './cart-domain';
import type { AccountCart } from './account-cart';

export function hasPersistentCheckoutIds(lines: readonly Pick<CartLine, 'productId' | 'variantId'>[], transportId?: string | null) {
  return lines.every(line => isMongoObjectId(line.productId) && isMongoObjectId(line.variantId)) &&
    (!transportId || isMongoObjectId(transportId));
}

// Server-backed carts must never send preview or retired IDs to MongoDB.
export function recoverPersistentCart(cart: AccountCart): { cart: AccountCart; removedLegacyLines: number } {
  const valid = (line: CartLine) => hasPersistentCheckoutIds([line]);
  const lines = cart.lines.filter(valid);
  const savedLines = cart.savedLines.filter(valid);
  return {
    cart: { ...cart, lines, savedLines,
      transportId: cart.transportId && !isMongoObjectId(cart.transportId) ? null : cart.transportId },
    removedLegacyLines: cart.lines.length + cart.savedLines.length - lines.length - savedLines.length,
  };
}

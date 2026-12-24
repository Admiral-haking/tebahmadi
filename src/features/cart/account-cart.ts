import { cartReducer, defaultCartState, type CartAction } from './cart-reducer';
import type { CartState } from './cart-domain';

// Addresses belong to the checkout session and are never stored in a shared cart.
export type AccountCart = Omit<CartState, 'address'>;

export function withoutCartAddress(state: CartState): AccountCart {
  const { address: _address, ...cart } = state;
  void _address;
  return cart;
}

export function emptyAccountCart(): AccountCart {
  return withoutCartAddress(defaultCartState);
}

type CheckoutLine = { productId: string; variantId: string; qty?: number; requestedQty?: number; requestedUnit?: string };

export function matchesCheckoutCart(cart: AccountCart, lines: CheckoutLine[]): boolean {
  const signature = (line: CheckoutLine) => JSON.stringify([
    line.productId, line.variantId, line.requestedQty !== undefined ? 'measured' : 'fixed',
    line.requestedQty ?? line.qty, line.requestedQty !== undefined ? line.requestedUnit ?? '' : '',
  ]);
  const stored = cart.lines.map(line => signature(line.priceModel === 'per_unit'
    ? { ...line, requestedQty: line.requestedQty ?? 0, requestedUnit: line.requestedUnit ?? line.unitOfMeasure }
    : { productId: line.productId, variantId: line.variantId, qty: line.qty ?? 1 })).sort();
  const requested = lines.map(signature).sort();
  return stored.length > 0 && stored.length === requested.length && stored.every((value, index) => value === requested[index]);
}

export function mergeGuestCart(account: AccountCart, guest: CartState): AccountCart {
  let merged: CartState = { ...account };
  for (const line of guest.lines) merged = cartReducer(merged, { type: 'ADD_LINE', payload: line });
  // Saved items stay saved. An existing saved item takes precedence.
  const savedKey = (line: CartState['lines'][number]) =>
    [line.productId, line.variantId, line.priceModel, line.requestedUnit ?? ''].join(':');
  const saved = new Map(merged.savedLines.map(line => [savedKey(line), line]));
  for (const line of guest.savedLines) if (!saved.has(savedKey(line))) saved.set(savedKey(line), line);
  merged = { ...merged, savedLines: [...saved.values()],
    offerCode: guest.offerCode || merged.offerCode,
    transportId: guest.transportId || merged.transportId,
    attribution: guest.attribution ?? merged.attribution };
  return withoutCartAddress(merged);
}

export type AccountCartAction = Exclude<CartAction, { type: 'SET_ADDRESS' }> |
  { type: 'MERGE_GUEST'; guestId: string; cart: AccountCart };

export type AccountCartDocument = {
  cart: AccountCart;
  revision: number;
  receipts: string[];
  guestImports: string[];
};

export type AccountCartOperation = { id: string; revision: number; action: AccountCartAction };

export function emptyAccountCartDocument(): AccountCartDocument {
  return { cart: emptyAccountCart(), revision: 0, receipts: [], guestImports: [] };
}

export function applyAccountCartOperation(document: AccountCartDocument, operation: AccountCartOperation): {
  status: 'applied' | 'duplicate' | 'conflict' | 'limit'; document: AccountCartDocument;
} {
  const { action } = operation;
  if (document.receipts.includes(operation.id) ||
      (action.type === 'MERGE_GUEST' && document.guestImports.includes(action.guestId)))
    return { status: 'duplicate', document };
  if (document.revision !== operation.revision) return { status: 'conflict', document };
  if (action.type === 'MERGE_GUEST' && document.guestImports.length >= 1000) return { status: 'limit', document };
  const cart = action.type === 'MERGE_GUEST'
    ? mergeGuestCart(document.cart, { ...action.cart })
    : withoutCartAddress(cartReducer(document.cart, action));
  if ([...cart.lines, ...cart.savedLines].some(line =>
    (line.qty ?? 0) > 1_000_000 || (line.requestedQty ?? 0) > 1_000_000) ||
    cart.lines.length > 100 || cart.savedLines.length > 100) return { status: 'limit', document };
  return { status: 'applied', document: {
    cart, revision: document.revision + 1,
    receipts: [...document.receipts, operation.id].slice(-256),
    guestImports: action.type === 'MERGE_GUEST' ? [...document.guestImports, action.guestId] : document.guestImports,
  } };
}
